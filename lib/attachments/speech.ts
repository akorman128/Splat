export const ATTACHMENT_AUDIO_BUCKET = "attachment-audio";

export const FILE_VOICE = "af_heart";

// One passage is one speech request, so this is also how long the first play
// waits before any audio starts.
const MAX_PASSAGE_CHARS = 1000;

const HEADING_MARKER = /^#{1,6}\s+/gm;
// Footnote markers come out of some PDFs as literal <sup>1</sup>, which would
// otherwise be read out tag by tag.
const FOOTNOTE = /<sup>[^<]*<\/sup>/gi;
const TAG = /<\/?[a-z][^<>]*>/gi;

export function attachmentAudioPath(
  userId: string,
  attachmentId: string,
  index: number,
): string {
  return `${userId}/${attachmentId}/${index}.mp3`;
}

function pack(pieces: string[]): string[] {
  const passages: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && current.length + 1 + piece.length > MAX_PASSAGE_CHARS) {
      passages.push(current);
      current = "";
    }
    current = current ? `${current} ${piece}` : piece;
  }
  if (current) passages.push(current);
  return passages;
}

function fit(sentence: string): string[] {
  if (sentence.length <= MAX_PASSAGE_CHARS) return [sentence];
  return pack(
    sentence
      .split(" ")
      .flatMap((word) =>
        word.length <= MAX_PASSAGE_CHARS
          ? [word]
          : (word.match(new RegExp(`.{1,${MAX_PASSAGE_CHARS}}`, "gs")) ?? []),
      ),
  );
}

// Changing how text is split moves passages to different indexes, and audio
// already kept under the old ones would then play against the wrong text.
export function toPassages(text: string): string[] {
  return text
    .replace(HEADING_MARKER, "")
    .replace(FOOTNOTE, "")
    .replace(TAG, "")
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .flatMap((block) =>
      pack(block.split(/(?<=[.!?]["')\]]?)\s+/).flatMap(fit)),
    );
}
