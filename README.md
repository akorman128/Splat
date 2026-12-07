# 🫟 Splat

Chat with an LLM on an infinite canvas instead of in a scrolling transcript.

Every prompt/response pair is a **card**, and cards link into a directed graph.
When you write a new prompt you pick — with checkboxes — exactly which ancestor
cards get sent as context. A linear thread makes you choose between polluting
your context with a tangent and losing the tangent entirely; on a graph you just
branch, and pull context from whichever branches turned out to be relevant.

<img width="1512" height="861" alt="Screenshot 2026-08-03 at 12 12 13 PM" src="https://github.com/user-attachments/assets/ac4bfe38-d9e7-4177-a821-e526a040b25e" />


**BYOK** — bring your own OpenAI, Anthropic, or OpenRouter key. There's no hosted
tier. Keys are encrypted at rest and only ever decrypted inside a route handler.

## Run it locally

You'll need Node 20+, a free [Supabase](https://supabase.com) project, and an API
key from at least one provider.

```sh
git clone https://github.com/akorman128/Splat.git
cd Splat
npm install
cp .env.example .env.local
```

Fill in four values in `.env.local`:

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase dashboard → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page — the publishable (anon) key |
| `APP_ENCRYPTION_KEY` | Generate one: `openssl rand -base64 32` |
| `SUPABASE_PROJECT_ID` | The project ref — the subdomain of the URL above |

Push the schema, then start:

```sh
supabase link --project-ref <project-ref>
supabase db push
npm run dev          # → http://localhost:3000
```

Sign up with email + password, paste a provider key on the onboarding screen, and
you're in.

## How to use it

- **Write a prompt** in the composer, pick a provider, and send. You get a card.
- **Branch** by clicking a suggestion chip on a card, or by starting a new prompt
  and checking the ancestors you want as context. Unchecked ancestors aren't sent.
- **Search the web** by turning it on in the model picker. OpenAI, Anthropic and
  OpenRouter each run the search themselves — no extra key, billed to the one
  you already gave them — and the sources the answer cited are listed under it.
  The toggle only appears on models that can search.
- **Attach files** by dropping them on the canvas, pasting, or using the
  paperclip. They appear in the context picker, nested under the card that owns
  them.
- **Use a skill** — a reusable block of instructions — by typing `/` in the
  prompt box, or from the sparkles menu beside it, where skills are also
  written and edited. It's sent as system instructions, not as part of your
  prompt.
- **File canvases into folders** from the sidebar: make one with the folder
  button next to *Canvases*, then pick *Move to* from a canvas's ⋯ menu.
- **Read or listen back to a meeting** from *Meetings* in the sidebar. Sign in
  with Granola or Circleback (or both) and open any company's row: it opens on
  that meeting's notes. The *Transcript* tab imports the transcript the first time, and it's read aloud
  through your OpenRouter key with a different voice per speaker. Click any
  passage to play from there; on that tab Space pauses, ← and → step back and
  forward a section.
- **Find a company or meeting** from anywhere with ⌘K, or *Search* in the
  sidebar. Pick a result to open its notes.
- **Start a canvas from a meeting** by picking *Attach a meeting transcript*
  from the paperclip on a new canvas. The transcript goes in as a file, ready
  to ask about.
- **Share** a conversation from its ⋯ menu. The link is read-only, and *Stop
  sharing* revokes it.

## Contributing

Issues and PRs are welcome — including "this confused me" reports. Claim
something by opening an issue first.

There's no CI yet, so run these locally before sending a PR:

```sh
npx tsc --noEmit
npm run lint
```

House style: no comments unless the code genuinely can't explain itself. Match
what's around you.

## License

[MIT](LICENSE)
