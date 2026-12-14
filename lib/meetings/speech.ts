// Alternating American and British, female and male, so the speakers who
// talk most are the easiest to tell apart.
const VOICES = [
  "af_heart",
  "am_michael",
  "bf_emma",
  "bm_george",
  "af_bella",
  "am_fenrir",
  "bf_isabella",
  "bm_fable",
  "af_nicole",
  "am_puck",
];

export const MEETING_AUDIO_BUCKET = "meeting-audio";

export function meetingAudioPath(
  userId: string,
  meetingId: string,
  index: number,
): string {
  return `${userId}/${meetingId}/${index}.mp3`;
}

export function voiceFor(speaker: string, speakers: string[]): string {
  const position = Math.max(0, speakers.indexOf(speaker));
  return VOICES[position % VOICES.length];
}
