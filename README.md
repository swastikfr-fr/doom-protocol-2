# THE DOOM PROTOCOL

An immersive, cinematic conversation with an original interpretation of Doctor
Doom. A comic-panel intro (synced word-for-word to your audio clip) leads into
a streaming chat interface built around your supplied artwork.

This is a private/personal project built from assets you provided. It is not
for public distribution — see **A note on the artwork** at the bottom.

## What's inside

```
app/
  layout.js            fonts (self-hosted via next/font) + global <head>
  page.js              decides: intro, or straight to chat (session-based)
  globals.css          design tokens (colors, type) shared by everything
  api/chat/route.js    the only server route; wires the chat handler to Gemini
components/
  Intro.js / .module.css      the cinematic opening
  ChatApp.js                  orchestrates conversations + streaming + errors
  Sidebar.js, DoomPortrait.js, Composer.js, ChatMessage.js, AudioControls.js,
  ConfirmDialog.js, Icons.js
  Chat.module.css             chat visual language
lib/
  doom-personality.js   the system prompt — edit this file to retune Doom
  chat-handler.js        the actual request/response/streaming logic (tested)
  config.js, validate.js, rate-limit.js, stream-protocol.js, upstream-errors.js
  gemini.js               thin wrapper around the official Google Gen AI SDK (AI Studio key)
  gemini-stream.js        pure helpers: message mapping + Gemini stream -> app events
  chat-client.js          browser-side: calls /api/chat and reads the stream
  conversations.js        conversation state, reducer, sessionStorage
  audio-engine.js         synthesized ambience + interface sounds, settings
  intro-transition.js     timing of the video -> title-card transition
  embers.js               the ember particle sim + canvas renderer used by the transition
  use-decode-text.js      the "incoming transmission" text reveal
  intro-timing.js / intro-layout.js / intro-timeline.js   legacy comic-panel intro data (unused by the video intro)
  render-text.js          tiny safe markdown-lite renderer for replies
public/
  images/     your photos, processed (see below)
  audio/      your intro line (intro-hell-answers.mp3)
tests/
  server.test.js   the whole server pipeline against a fake Gemini client
  transition.test.js  the transition's timing and the ember simulation
  intro.test.js    the intro timeline and panel layout math
```

Run `npm test` any time — it exercises validation, rate limiting, every
upstream error mapping, the streaming protocol, and the intro's frame-by-frame
timeline, with no network and no API key required.

## Install & run

```bash
npm install
cp .env.example .env.local
# edit .env.local: set GEMINI_API_KEY and GEMINI_MODEL (see below)
npm run dev
```

Open http://localhost:3000.

## Configuring Gemini (Google AI Studio)

1. Go to https://aistudio.google.com/apikey, sign in with a Google account and
   click **Create API key**. No credit card is needed for the free tier.
2. Open `.env.local` and set:

```
GEMINI_API_KEY=AIza...        # the key from step 1
GEMINI_MODEL=gemini-3.8-flash # an exact model id from Google AI Studio
```

3. Restart `npm run dev` (environment variables are read at server start).

**There is no default model.** Gemini model names change often, so a hardcoded
default would eventually fail silently. Copy an id from the model list in
Google AI Studio (prefer a stable id without a `-preview` suffix); if it is
wrong, the app tells you immediately, in the chat.

Gemini "thinking" models spend part of `GEMINI_MAX_OUTPUT_TOKENS` on hidden
reasoning, which is why the default is 2048. If a reply ever comes back empty
with a "reply limit" message, raise it.

Other knobs (all optional, defaults shown in `.env.example`):

```
GEMINI_MAX_OUTPUT_TOKENS=2048
RATE_LIMIT_REQUESTS=15
RATE_LIMIT_WINDOW_SECONDS=60
MAX_MESSAGE_CHARS=4000
MAX_HISTORY_MESSAGES=30
```

**Good to know**

- The app calls Gemini's stateless `generateContentStream`; this app stores
  nothing server-side. On the **free tier**, Google states that content may be
  used to improve its products; paid tier does not. Check Google's current
  terms if that matters to you.
- Free-tier limits are per project and are shown in Google AI Studio (rate-limit
  page). When you hit them Gemini answers HTTP 429 and the app says so.
- Google lists `generateContent` as the "legacy" API but fully supported; the
  newer Interactions API stores conversations server-side by default, which
  this app deliberately avoids. All Gemini-specific code is isolated in
  `lib/gemini.js` and `lib/gemini-stream.js`, so migrating later is a one-file job.

**Troubleshooting** (the app shows these messages in the chat)

| Message mentions | Meaning |
| --- | --- |
| "rejected the server's API key" | Wrong/expired key. Note Gemini reports this as HTTP 400, not 401. |
| "denied this API key access" | 403: leaked/revoked key, restricted project or billing problem. |
| "model ... was not found" | `GEMINI_MODEL` is misspelled or not available to your key. |
| "rate-limiting" / "daily ... quota" | 429: wait a minute, or the daily free quota is used up. |
| "free tier is not available" | Enable billing for the project in Google AI Studio. |
| "safety filters stopped this reply" | Gemini blocked the reply; rephrase. Safety settings can be tuned in `lib/gemini.js`. |

**Security.** The key is read only in `lib/config.js` / `lib/gemini.js` and
`app/api/chat/route.js` (Node runtime, server-only). It is never sent to the
browser, never logged, and `.env.local` is git-ignored. If a key is ever pasted
somewhere it shouldn't be (a chat, a screenshot, a commit), delete it on the
API keys page in Google AI Studio and create a new one: don't just delete the text.

## Editing Doom's personality

Everything about how Doom speaks lives in `lib/doom-personality.js`, as a
single exported string (`DOOM_SYSTEM_PROMPT`). It is sent to the model as
`instructions` on every request. To change his tone, verbosity, or what he
will/won't do, edit that file — nothing elsewhere needs to change. The file
also documents the calibration examples (they're illustrations, not
templates the model is meant to imitate verbatim).

## Adding or replacing photographs

1. Put the image in `public/images/` as a `.jpg` (processing script below
   upscales/sharpens small sources — see `assets-src/` for the pipeline used
   on the originals you provided, which are kept untouched in
   `assets-src/originals/`).
2. Reference it as `/images/your-file.jpg` from:
   - `components/DoomPortrait.js` — the sidebar portrait,
   - `components/Chat.module.css` → `.backdrop` — the main-panel background,
   - `lib/intro-timeline.js` — the `FLURRY`, `PAGE`, `INSETS`, `BIG_HIT_1`,
     and `DOOM_IMPACT_IMG` entries, each `["filename-without-extension", focusX%, focusY%, zoom]`.
3. Keep portraits reasonably high-resolution (1000px+ on the long side) —
   the intro and portrait crop in tightly.

## Adding or replacing audio

- **Intro voice line**: replace `public/audio/intro-hell-answers.mp3` with
  your new file, then re-derive the timings in `lib/intro-timing.js`
  (`SPEECH_TIMES`, in seconds) and the hit times in `lib/intro-timeline.js`
  (`FLURRY`, `PAGE`, `INSETS`, `BIG_HIT_1.t`, `T.doom`). The dialogue boxes
  and impact frames are driven entirely by these numbers against the
  `<audio>` element's real playback clock — get the numbers right and
  everything else (the comic panels slamming in, the word-by-word reveal,
  the shake) follows automatically. `tests/intro.test.js` will flag cues
  that fall outside the clip's length or out of order.
- **Ambient music / interface sounds**: currently synthesized at runtime in
  `lib/audio-engine.js` (no files needed). To use recorded audio instead,
  drop files in `public/audio/` and swap the relevant function (e.g.
  `startAmbient()`) to play an `<audio>`/`AudioBufferSourceNode` from a
  fetched file instead of oscillators.
- There is **no spoken-reply voice** (text-to-speech) in this build, per your
  instruction — Doom's replies are read, not heard. The audio engine and
  settings panel are structured so a TTS provider could be added later as an
  additional, independent audio source without changing the chat logic.

## Deploying to Vercel

1. Push this project to a GitHub repo (`.env.local` is git-ignored — it will
   not be committed).
2. Import the repo in Vercel.
3. In the Vercel project's **Settings → Environment Variables**, add
   `GEMINI_API_KEY` and `GEMINI_MODEL` (and any of the optional variables
   you want to override). Do this for Production (and Preview, if you want
   preview deployments to work).
4. Deploy. Vercel runs `npm run build` automatically.
5. Verify on the deployed URL: the intro plays, a message streams back, and
   (recommended) try with a briefly wrong `GEMINI_MODEL` value to confirm
   the error message appears instead of a blank screen, then fix it back.

The chat route runs on Vercel's Node serverless runtime (not Edge) because it
depends on the official Google Gen AI SDK's streaming interface.

**On the rate limiter**: it keeps counts in server memory. Vercel can run
multiple instances of your function, each with its own memory, so the limit
is a best-effort guard against accidental floods from one browser, not a
hard cap under real traffic. For a public deployment, swap
`lib/rate-limit.js`'s in-memory `Map` for a shared store (Upstash Redis is
the common choice on Vercel) — the function signature (`check(key, {max,
windowSeconds})`) is designed to be swapped without touching the route.

## What was deliberately not built

- **Spoken replies / TTS** — per instruction, removed entirely.
- **A database** — conversations live in the browser's `sessionStorage`
  (see `lib/conversations.js`), cleared when the browser session ends, never
  sent to a server. To persist across browser restarts instead of just the
  session, change the one `window.sessionStorage` reference to
  `window.localStorage`.
- **Cross-session AI memory** — every request sends only the messages
  visible in the current conversation thread; the model has no memory of
  past sessions, by design.

## A note on the artwork

The character depicted is Marvel's Doctor Doom; the photographs used are
fan/promotional artwork you supplied, not assets this project has any
license to. This build is intended as a private/personal experience, not for
public redistribution.


## The cinematic intro

The opening sequence plays `public/video/doom-intro.mp4` (including its own
soundtrack). The ambient score fades in during its final seconds and continues
into the chat.

**The hand-off to the title card ("Hellfire becomes the Protocol").** The video
ends with a hard cut to ~0.7s of black, so instead of letting a card pop up, the
last shot is carried forward:

1. *Armed* (last ~2.2s): cinema bars close in, the camera pushes in, the vignette
   tightens, and embers start rising, continuing the fire in the last shot.
2. *Gather* (the cut to black): the embers are pulled into a single point of light,
   shifting from orange to Doom's green, with a rising sub-bass swell.
3. *Ignite*: the point detonates (flash, two shockwave rings, a light streak, a
   sub-boom). The title is torn open along the streak with an RGB-split lock-on,
   the eyebrow text decodes like an incoming transmission, then the line and button
   rise in. The button takes keyboard focus.
4. *Exit* ("Enter the domain"): the bars slam shut over the seam and the card
   dollies away before the chat appears.

Reduce motion (the gate checkbox, or your OS setting) swaps all of this for a
simple fade-in. The skip button leaves immediately, without the title card.

If you replace the video, re-measure when its last picture ends and edit the
three constants at the top of `lib/intro-transition.js` (the file explains how).
The visuals live in the "Transition" section at the bottom of
`components/Intro.module.css`.
