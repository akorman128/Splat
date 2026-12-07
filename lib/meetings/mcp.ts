import "server-only";
import { randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  UnauthorizedError,
  auth,
  type OAuthClientProvider,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";

export type McpSession = {
  client: OAuthClientInformationMixed;
  tokens: OAuthTokens;
  redirectUrl: string;
};

export type PendingSignIn = {
  client: OAuthClientInformationMixed;
  verifier: string;
  state: string;
  redirectUrl: string;
  returnTo: string;
};

export type OnRefresh = (session: McpSession) => Promise<void>;

export class SourceError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SourceError";
    this.status = status;
  }
}

export type McpServer = ReturnType<typeof mcpServer>;

export function mcpServer({
  name,
  url,
  scope,
}: {
  name: string;
  url: string;
  scope: string;
}) {
  const signedOut = () =>
    new SourceError(`${name} signed Splat out. Reconnect it in Settings.`, 401);

  const clientMetadata = (redirectUrl: string): OAuthClientMetadata => ({
    client_name: "Splat",
    redirect_uris: [redirectUrl],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope,
  });

  // The client is registered afresh on every sign-in rather than once per
  // deployment: the registration names the callback URL, and a preview
  // deployment or localhost has a different one.
  async function beginSignIn(
    redirectUrl: string,
    returnTo: string,
  ): Promise<{ url: URL; pending: PendingSignIn }> {
    const state = randomBytes(24).toString("base64url");
    let client: OAuthClientInformationMixed | undefined;
    let verifier: string | undefined;
    let authorizationUrl: URL | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl,
      clientMetadata: clientMetadata(redirectUrl),
      state: () => state,
      clientInformation: () => client,
      saveClientInformation: (info) => {
        client = info;
      },
      tokens: () => undefined,
      saveTokens: () => {},
      saveCodeVerifier: (value) => {
        verifier = value;
      },
      codeVerifier: () => verifier ?? "",
      redirectToAuthorization: (value) => {
        authorizationUrl = value;
      },
    };

    await auth(provider, { serverUrl: url, scope });
    if (!authorizationUrl || !client || !verifier) {
      throw new SourceError(`${name} did not start a sign-in.`, 502);
    }
    return {
      url: authorizationUrl,
      pending: { client, verifier, state, redirectUrl, returnTo },
    };
  }

  async function finishSignIn(
    pending: PendingSignIn,
    code: string,
  ): Promise<McpSession> {
    let tokens: OAuthTokens | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl: pending.redirectUrl,
      clientMetadata: clientMetadata(pending.redirectUrl),
      clientInformation: () => pending.client,
      tokens: () => undefined,
      saveTokens: (value) => {
        tokens = value;
      },
      saveCodeVerifier: () => {},
      codeVerifier: () => pending.verifier,
      redirectToAuthorization: () => {
        throw signedOut();
      },
    };

    await auth(provider, { serverUrl: url, authorizationCode: code, scope });
    if (!tokens) throw new SourceError(`${name} did not sign you in.`, 502);
    return { client: pending.client, tokens, redirectUrl: pending.redirectUrl };
  }

  // onRefresh is how a rotated token reaches storage: the transport refreshes
  // an expired access token by itself, and the old refresh token may stop
  // working the moment it does.
  async function connect<T>(
    session: McpSession,
    onRefresh: OnRefresh,
    run: (client: Client) => Promise<T>,
  ): Promise<T> {
    const provider: OAuthClientProvider = {
      redirectUrl: session.redirectUrl,
      clientMetadata: clientMetadata(session.redirectUrl),
      clientInformation: () => session.client,
      saveClientInformation: (info) => {
        session.client = info;
      },
      tokens: () => session.tokens,
      saveTokens: async (tokens) => {
        session.tokens = tokens;
        await onRefresh(session);
      },
      saveCodeVerifier: () => {},
      codeVerifier: () => "",
      redirectToAuthorization: () => {
        throw signedOut();
      },
    };

    const client = new Client({ name: "splat", version: "0.1.0" });
    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL(url), {
          authProvider: provider,
        }),
      );
      return await run(client);
    } catch (err) {
      if (err instanceof SourceError) throw err;
      if (err instanceof UnauthorizedError) throw signedOut();
      throw new SourceError(
        `Could not reach ${name}: ${err instanceof Error ? err.message : "unknown error"}`,
        502,
      );
    } finally {
      await client.close().catch(() => {});
    }
  }

  async function callTool(
    client: Client,
    tool: string,
    args: Record<string, unknown> = {},
    timeout?: number,
  ): Promise<string> {
    const result = await client.callTool(
      { name: tool, arguments: args },
      undefined,
      timeout ? { timeout } : undefined,
    );
    const parts = Array.isArray(result.content) ? result.content : [];
    const text = parts
      .flatMap((part: { type?: string; text?: string }) =>
        part.type === "text" && part.text ? [part.text] : [],
      )
      .join("\n");
    if (result.isError) {
      throw new SourceError(text || `${name}'s ${tool} tool failed.`, 502);
    }
    return text;
  }

  // The tools answer in text written for a model to read rather than a
  // versioned schema, so anything unexpected is reported as unreadable instead
  // of being imported half-parsed.
  function unreadable(what: string): SourceError {
    return new SourceError(
      `${name} sent ${what} Splat couldn't read. Its format may have changed.`,
      502,
    );
  }

  return {
    name,
    beginSignIn,
    finishSignIn,
    connect,
    callTool,
    unreadable,
  };
}
