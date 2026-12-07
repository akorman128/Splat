import "server-only";
import { z } from "zod";
import { INDUSTRIES } from "@/lib/meetings/industries";

export const MEETING_PROFILE_MAX_TOKENS = 2000;

const MAX_NOTES_CHARS = 20_000;

const MAX_PEOPLE = 6;

const PLACEHOLDER_NAME = /\b(?:founders?|ceo|cto|unknown|unnamed|speaker)\b/i;

export const MeetingProfileSchema = z.object({
  company: z
    .string()
    .nullable()
    .describe(
      "The outside company the note creator met, by its own short name with no domain or legal suffix (e.g. 'Inflection', not 'Inflection Space Inc.' or 'Inflection (inflection-space.com)'). Null when every attendee is from the note creator's own organisation, when the meeting covered several companies at once (a demo day, a conference, a batch of pitches), or when no outside company can be identified.",
    ),
  people: z
    .array(z.string())
    .describe(
      "Full names of the people from that company who attended: names only, with no titles, roles or email addresses, and never the note creator or their colleagues. Leave out anyone the notes don't name. Empty when company is null.",
    ),
  blurb: z
    .string()
    .describe(
      "What the company builds, in one plain sentence of at most 15 words, starting with a verb (e.g. 'Builds mass-manufactured satellite buses.'). An empty string when company is null or the notes don't say; never a remark about the notes.",
    ),
  industries: z
    .array(z.enum(INDUSTRIES))
    .describe(
      "The one to three industries the company works in, most specific first. Empty when company is null.",
    ),
});

export type MeetingProfile = z.infer<typeof MeetingProfileSchema>;

export function meetingProfilePrompt(notes: string): string {
  const clipped =
    notes.length > MAX_NOTES_CHARS
      ? `${notes.slice(0, MAX_NOTES_CHARS)}…`
      : notes;
  return [
    "You catalogue the companies a person has met, from their Granola meeting",
    "notes. The note creator is that person; their own organisation is the one",
    "listed beside '(note creator)'. Identify the outside company they met, who",
    "from it attended, what it builds, and the industries it is in. Use only",
    "what the notes say. The blurb is a table cell: one short sentence of at",
    "most 15 words, never a paragraph.",
    "",
    "<meeting>",
    clipped,
    "</meeting>",
  ].join("\n");
}

function firstSentence(text: string): string {
  return text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

export function cleanProfile(parsed: MeetingProfile | null): MeetingProfile {
  if (!parsed) {
    throw new Error("The model returned no structured meeting profile");
  }
  const company =
    parsed.company?.replace(/\s*\([^)]*\)\s*$/, "").trim() || null;
  if (!company || !/[\p{L}\p{N}]/u.test(company)) {
    return { company: null, people: [], blurb: "", industries: [] };
  }
  const blurb = firstSentence(parsed.blurb.trim());
  return {
    company,
    people: parsed.people
      .map((name) =>
        name
          .replace(/\s*\(?[^\s()]+@[^\s()]+\)?/g, "")
          .replace(/\s*(?:\s[—–-]\s|,|\().*$/, "")
          .trim(),
      )
      .filter((name) => /\p{Lu}/u.test(name) && !PLACEHOLDER_NAME.test(name))
      .slice(0, MAX_PEOPLE),
    blurb: /\p{L}/u.test(blurb) ? blurb : "",
    industries: [...new Set(parsed.industries)].slice(0, 3),
  };
}
