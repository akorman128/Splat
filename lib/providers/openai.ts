import "server-only";
import OpenAI from "openai";
import { LengthFinishReasonError } from "openai/error";
import { zodTextFormat } from "openai/helpers/zod";
import { MODELS } from "./models";
import { catalogEntry } from "./catalog";
import { FollowupsSchema, followupsPrompt, toStructured } from "./followups";
import { ANNOTATION_MAX_TOKENS, cleanAnswer } from "./annotate";
import {
  MEETING_PROFILE_MAX_TOKENS,
  MeetingProfileSchema,
  cleanProfile,
} from "./meeting-profile";
import {
  OPENAI_WEB_SEARCH,
  datedWebSearchTool,
  type Citation,
} from "./web-search";
import type { ThinkingLevel } from "./thinking";
import type { ChatMessage, ProviderAdapter, StreamEvent } from "./types";

function client(apiKey: string): OpenAI {
  return new OpenAI({ apiKey });
}

function reasoningParams(
  level: ThinkingLevel | null,
): { reasoning?: OpenAI.Reasoning } {
  if (!level) return {};
  return { reasoning: { effort: level === "off" ? "none" : level } };
}

// The preview type is what the models released before it take, and the picker
// lists those too.
async function webSearchTools(
  apiKey: string,
  model: string,
): Promise<OpenAI.Responses.Tool[]> {
  const entry = await catalogEntry("openai", model, apiKey);
  return [{ type: datedWebSearchTool(OPENAI_WEB_SEARCH, entry) }];
}

function urlCitations(response: OpenAI.Responses.Response): Citation[] {
  const citations: Citation[] = [];
  for (const item of response.output) {
    if (item.type !== "message") continue;
    for (const part of item.content) {
      if (part.type !== "output_text") continue;
      for (const annotation of part.annotations) {
        if (annotation.type !== "url_citation") continue;
        citations.push({ title: annotation.title, url: annotation.url });
      }
    }
  }
  return citations;
}

function toResponsesInput(
  messages: ChatMessage[],
): OpenAI.Responses.ResponseInput {
  return messages.map((message) => {
    if (message.role === "assistant") {
      return { role: "assistant" as const, content: message.content };
    }
    if (typeof message.content === "string") {
      return { role: "user" as const, content: message.content };
    }
    return {
      role: "user" as const,
      content: message.content.map((part) => {
        if (part.type === "text") {
          return { type: "input_text" as const, text: part.text };
        }
        if (part.type === "document") {
          return {
            type: "input_file" as const,
            filename: part.filename,
            file_data: `data:application/pdf;base64,${part.data}`,
          };
        }
        return {
          type: "input_image" as const,
          image_url: `data:${part.mediaType};base64,${part.data}`,
          detail: "auto" as const,
        };
      }),
    };
  });
}

async function* runChat(
  apiKey: string,
  params: OpenAI.Responses.ResponseCreateParamsStreaming,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const stream = await client(apiKey).responses.create(
    params,
    signal ? { signal } : undefined,
  );

  let usage: { promptTokens: number | null; completionTokens: number | null } = {
    promptTokens: null,
    completionTokens: null,
  };
  let citations: StreamEvent[] = [];

  for await (const event of stream) {
    if (event.type === "response.output_text.delta") {
      yield { type: "delta", text: event.delta };
    } else if (event.type === "response.completed") {
      // Read off the finished response rather than the annotation events,
      // which type their payload as unknown.
      citations = urlCitations(event.response).map((citation) => ({
        type: "citation" as const,
        ...citation,
      }));
      usage = {
        promptTokens: event.response.usage?.input_tokens ?? null,
        completionTokens: event.response.usage?.output_tokens ?? null,
      };
    } else if (event.type === "response.failed") {
      throw new Error(
        event.response.error?.message ?? "OpenAI reported a failed response",
      );
    } else if (event.type === "response.incomplete") {
      throw new Error(
        `OpenAI response incomplete: ${event.response.incomplete_details?.reason ?? "unknown reason"}`,
      );
    }
  }

  yield* citations;
  yield { type: "usage", ...usage };
}

export const openaiAdapter: ProviderAdapter = {
  async verifyKey(apiKey) {
    try {
      await client(apiKey).models.list();
      return { ok: true };
    } catch (err) {
      if (err instanceof OpenAI.AuthenticationError) {
        return { ok: false, message: "OpenAI rejected this API key." };
      }
      return {
        ok: false,
        message: `Could not verify key with OpenAI: ${err instanceof Error ? err.message : "unknown error"}`,
      };
    }
  },

  async *streamChat({
    apiKey,
    model,
    messages,
    system,
    thinking,
    webSearch,
    signal,
  }): AsyncGenerator<StreamEvent> {
    // No max_output_tokens: OpenAI's model list publishes no per-model ceiling,
    // and a fixed one is a 400 on every model whose own ceiling is lower than
    // ours. Left unset, each model stops at its own limit.
    const params = {
      model,
      input: toResponsesInput(messages),
      stream: true as const,
      ...(system ? { instructions: system } : {}),
      ...reasoningParams(thinking ?? null),
    };

    yield* runChat(
      apiKey,
      webSearch
        ? { ...params, tools: await webSearchTools(apiKey, model) }
        : params,
      signal,
    );
  },

  async generateFollowups({ apiKey, prompt, response, model }) {
    const call = async (target: string) => {
      const res = await client(apiKey).responses.parse({
        model: target,
        input: [{ role: "user", content: followupsPrompt(prompt, response) }],
        text: { format: zodTextFormat(FollowupsSchema, "followups") },
        max_output_tokens: 2000,
      });
      return toStructured(res.output_parsed);
    };

    try {
      return await call(MODELS.openai.utility);
    } catch (err) {
      const fallback =
        model && model !== MODELS.openai.utility
          ? model
          : MODELS.openai.conversation;
      if (err instanceof OpenAI.NotFoundError) {
        console.warn(
          `[providers/openai] utility model ${MODELS.openai.utility} unavailable; falling back to ${fallback}`,
        );
        return await call(fallback);
      }
      throw err;
    }
  },

  async answerHighlight({ apiKey, system, prompt, model }) {
    const call = async (target: string) => {
      const res = await client(apiKey).responses.create({
        model: target,
        instructions: system,
        input: [{ role: "user", content: prompt }],
        tools: await webSearchTools(apiKey, target),
        max_output_tokens: ANNOTATION_MAX_TOKENS,
      });
      return {
        answer: cleanAnswer(res.output_text),
        model: target,
        citations: urlCitations(res),
      };
    };

    try {
      return await call(MODELS.openai.utility);
    } catch (err) {
      const fallback =
        model && model !== MODELS.openai.utility
          ? model
          : MODELS.openai.conversation;
      if (err instanceof OpenAI.NotFoundError) {
        console.warn(
          `[providers/openai] utility model ${MODELS.openai.utility} unavailable; falling back to ${fallback}`,
        );
        return await call(fallback);
      }
      throw err;
    }
  },

  async profileMeeting({ apiKey, prompt }) {
    const call = async (target: string) => {
      const res = await client(apiKey).responses.parse({
        model: target,
        input: [{ role: "user", content: prompt }],
        text: {
          format: zodTextFormat(MeetingProfileSchema, "meeting_profile"),
        },
        max_output_tokens: MEETING_PROFILE_MAX_TOKENS,
      });
      return cleanProfile(res.output_parsed);
    };

    // A structured answer that runs out of tokens is unreadable, and on the
    // same notes a second try usually fits.
    const attempt = async (target: string) => {
      try {
        return await call(target);
      } catch (err) {
        if (err instanceof LengthFinishReasonError) return await call(target);
        throw err;
      }
    };

    try {
      return await attempt(MODELS.openai.utility);
    } catch (err) {
      if (err instanceof OpenAI.NotFoundError) {
        return await attempt(MODELS.openai.conversation);
      }
      throw err;
    }
  },
};
