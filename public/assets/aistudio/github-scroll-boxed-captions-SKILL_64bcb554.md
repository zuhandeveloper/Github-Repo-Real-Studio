---
name: github-scroll-boxed-captions
description: Make a 35-75s vertical promo reel for a GitHub repo in the Edge0 style - one continuous slow scroll down a dark-mode README inside a macOS-style window, fixed header on top, big boxed ALL-CAPS captions in the lower third with a yellow highlight that follows the spoken word, a two-state "Comment WORD" pill, and a comment-to-DM CTA. Works with any agent (Claude, Muse, Gemini, GPT, local) that can run Python/Node + ffmpeg + a TTS engine.
---

# github-scroll-boxed-captions (v2 - measured from the real video)

Reference file: `Ref-Video-1-Edge0.mp4` ("Edge0", the Facebook reel 1413425593771422).
Measured: **1440x2560**, 30 fps, AV1 video + AAC audio, **35.83 s** (1075 frames).
(REF) = read from that file frame by frame. (UNVERIFIED) = could not be checked
without listening (voice character, absence of music/SFX). Treat as defaults.

## 0. Agent compatibility (read first)

Tool-neutral. You need four capabilities. Use whatever your agent has:

| Need | Any of |
|---|---|
| Script, chunking, facts | the agent (LLM) |
| Voice (TTS) | Muse TTS, Gemini TTS, ElevenLabs, OpenAI TTS, Azure, Edge-TTS, Piper. One file per caption chunk |
| README page image | Playwright/Puppeteer full-page screenshot of the repo README in dark mode (preferred), or render the README markdown with a dark GitHub CSS |
| Frames + assembly | `ffmpeg` (required) + Pillow / HTML-canvas / Skia for header, captions, pill |

Rules for any agent:
- Work from one `beats.json` (section 9). Every step reads/writes it, so another agent can resume.
- Do not depend on one vendor's tool names. Describe the step, then use the tool you have.
- If a capability is missing (no TTS, no ffmpeg), say so and stop. Never fake audio.

## 1. Concept

The README page is atmosphere and proof. Its text is tiny and unreadable on purpose.
All meaning comes from the voiceover and the boxed captions. Story order:
**name -> hook -> problem -> "Meet X" -> how it fits/works -> proof -> comment CTA.**
No terminal, no live demo, no presenter face, no separate end card, no music (UNVERIFIED).

## 2. Layout (REF; coordinates at 1440x2560, also given as % of height so it scales)

| Element | Position | Look |
|---|---|---|
| Background | full frame | Dark teal radial gradient: top `~#09232F`, bottom `~#041A18`, edges `~#010D16`. Subtle |
| Header title | centre, y 3.5-4% (`~y 96`) | Repo name, white, bold, ~64 px (e.g. "Edge0") |
| Header tagline | centre, y 6% (`~y 157`) | One line, light grey-white semi-bold ~38 px (e.g. "Developer productivity tool") |
| Header badge pill | centre, y 8.5% (`~y 219`) | Rounded pill, thin teal outline. Content: `⭐ <stars> Stars · <Category> · <Topic>` (REF: "2.1K Stars · Developer Tool · Local AI & Inference"). "Stars" part warm yellow, rest teal/cyan |
| Browser window | y 11.7%-81% (`~y 300-2075`), x margin ~3.7% (`~x 54-1386`) | macOS style: dots red `#F84442`, yellow `#FDAA02`, green `#1CBF97`; centred title pill `🔒 <REPO> · OPEN SOURCE` (NOT a URL). Title bar `~#12181E`, body `~#090D13`, rounded corners ~20 px, thin border |
| Window content | inside window | The README in GitHub dark mode, scrolling (section 4) |
| Caption box | centre, y ~85.5% (`~y 2190`) | Section 3 |
| CTA pill | centre, y ~91.5% (`~y 2304-2387`), width ~61% (`~x 280-1163`) | Section 5 |

Window is clipped: content must never show outside the window frame.

## 3. Captions (REF) - the signature

**Chunking:** the narration is cut into short phrases of 2-5 words (one chunk = one caption
box). Chunk changes are hard swaps; sometimes a short gap (<=0.5 s) with no box
(e.g. 6.75 s, 34.5 s onward).

**Box:** near-black fill (`~#0A0A0A`, ~95% opaque), **2 px white border**, small radius
(~8-10 px at 1440), soft dark drop shadow. Box hugs the text with ~28 px horizontal and
~22 px vertical padding. One line normally; a long chunk may wrap to 2 lines (box then
spans ~92% of width). Box is centred horizontally on the lower third.

**Text:** ALL CAPS, heavy geometric sans (Montserrat ExtraBold / Poppins Bold / Inter Black
are the closest, UNVERIFIED), ~54 px at 1440, letter-spacing ~+0.04em, white.

**Karaoke behaviour (copy exactly):**
1. Chunk fades in (about 0.2 s, slight blur/dim). On arrival the first word is already yellow.
2. Words not yet spoken are **light grey** (`~#BDBDBD`). Spoken words are **white**.
3. The **currently spoken word is bright yellow `~#F6E811`** with a soft yellow glow.
   The yellow moves word by word as they are spoken (about every 0.25-0.5 s).
4. After its word is spoken the highlight returns to white. During the hold at the end of
   a chunk the last word stays yellow for about 0.5 s, then goes white.
5. So the highlight is NOT one fixed keyword. It is a moving word-follower.
6. Hyphens and symbols are separate tokens and highlight separately (e.g. `OPEN` then `-SOURCE`,
   `100` then `%`).

Chunk and word cue table (REF, seconds, +-0.25 s, sampled at 4 fps). `|` separates words.

```
 0.00  EDGE | 0
 1.25  AI | JUST | SOLVED | THE
 2.25  BIGGEST | HEADACHE
 3.00  WITH | RUNNING | HEAVY | AI
 4.00  MODELS | LOCALLY                          (held to 5.4)
 5.50  RUNNING | MODERN | OPEN | -SOURCE          (gap 6.75-7.0)
 7.00  LLMS | USUALLY | REQUIRES | EXPENSIVE      (2 lines, 7.0-8.6)
 8.75  ENTERPRISE | GPUS
10.00  AND | COMPLEX | DRIVERS                     (held to 11.9)
12.00  MEET | EDGE | 0
13.25  IT | CONNECTS | DIRECTLY | INTO
14.50  YOUR | DEVELOPER | WORKFLOW                 (held to 16.1)
16.25  IT | OPTIMIZES | C++ | EXECUTION
18.00  TO | RUN | CUTTING | -EDGE
19.00  MODELS | LOCALLY
19.75  WITH | MINIMAL | MEMORY                     (held to 21.1)
21.25  IT | HANDS | CONTROL | RIGHT
22.50  BACK | TO | YOU
23.00  WITH | ZERO | FRICTION                     (held to 24.4)
24.50  IT | IS | 100 | %
25.75  FREE | AND | OPEN | -SOURCE
26.75  WITH | OVER | 2,100                        (see quirk A)
28.25  STARS
28.75  COMMENT | LOCAL | BELOW                    (held to 30.6)
30.75  AND | I | WILL | DM YOU                     (see quirk B)
31.75  THE | DIRECT | REPO | LINK
32.75  AND | SET UP | GUIDE
33.50  INSTANTLY                                   (ends 34.4; 34.5-35.83 no caption)
```

**Quirks in the reference - do NOT copy:**
- A: the reel shows "WITH OVER 2 100" (comma lost). Write "2,100" or "2.1K" and match the header.
- B: the reel shows "DEMUE" (phonetic of "DM you"). Write "DM YOU".

## 4. README scroll (REF)

- **One continuous scroll, no cuts, no easing**: linear at about **83.5 px/s at 1440x2560**
  (= ~62.6 px/s at 1080x1920). Measured 83.5 px/s steady from 6 s to 28 s, ~77 px/s near 30 s.
- Total travel is about 3,000 px at 1440 wide over the whole video.
- Start: top of README with the project banner image visible (t = 0). By ~33 s the view is
  at the "Quick start / Install / Download a model" part. So the capture needs to be at least
  ~3,000 px tall (at 1440 wide) of README content from the top.
- Use the repo's REAL README (dark mode). Text must be real but is not meant to be readable.
- Keep scrolling to the last frame (35.8 s). If the page is shorter than needed, slow the
  speed so travel = page height - window height, never loop or jump.

ffmpeg crop with a time expression (readme.png is the tall screenshot, already scaled to
the window width W, window height H):

```bash
ffmpeg -loop 1 -i readme.png -t 35.83 -r 30 \
  -vf "crop=W:H:0:'min(t*83.5, ih-H)'" scroll.mp4
```

## 5. CTA pill (REF) - two states

| Time | Style | Text |
|---|---|---|
| 0 - ~29.4 s | Translucent dark teal pill, teal outline. Small pointing-down emoji `👇` | `Comment "WORD"` bold white, then `·`, then `Direct GitHub Link + Setup` in light blue/cyan |
| ~29.5 s - end | Dark pill with **glowing yellow 2 px border** (`~#F6E811`) | `💬 Comment "WORD" for Direct Repo Link + Setup`, with WORD in yellow and underlined, rest white |

The swap happens right as the spoken CTA ("Comment LOCAL below") starts. The pill stays
until the last frame. Same comment word everywhere: pill, caption, voiceover.

## 6. Master timeline (REF, 35.83 s)

| Time (s) | Section | Voice (reconstructed from captions) |
|---|---|---|
| 0.0-1.0 | Name | "Edge zero." |
| 1.25-5.4 | Hook | "AI just solved the biggest headache with running heavy AI models locally." |
| 5.5-11.9 | Problem | "Running modern open-source LLMs usually requires expensive enterprise GPUs and complex drivers." |
| 12.0-13.1 | Meet | "Meet Edge zero." |
| 13.25-24.4 | How it fits / works | "It connects directly into your developer workflow. It optimizes C++ execution to run cutting-edge models locally with minimal memory. It hands control right back to you with zero friction." |
| 24.5-28.6 | Proof | "It is 100% free and open-source with over 2,100 stars." |
| 28.75-34.4 | CTA | "Comment LOCAL below and I will DM you the direct repo link and set up guide instantly." |
| 34.5-35.83 | Tail | silence, pill only |

About 82 spoken words in ~33.5 s = ~2.4 words/s (~145 wpm). Calmer than the TwinDesk reel.

## 7. Voice and audio

- Voice (UNVERIFIED): flat, fast, male, synthetic English. Pick the nearest voice and
  speed so the track lands at 2.3-2.6 words/s. (Muse: speed 120-130 as before.)
- One TTS file per caption chunk. Measure real durations and build `beats.json` timings
  from them. Never guess seconds.
- If the engine gives word timestamps, use them for the yellow follower. Otherwise split a
  chunk's duration by syllable weight, not equal words.
- Mix (REF): peak -1.5 dBFS, mean about -17.8 dB. No music (UNVERIFIED).

## 8. Adapting to any repo

1. Fetch real facts first (GitHub API + README): name, tagline, stars (with check date),
   licence, features, platforms. **Never invent or round up stars.** Drop any README claim
   that contradicts itself (stale SDK sizes etc.).
2. Header: repo name, one-line tagline, badge pill `<stars> Stars · <Category> · <Topic>`.
3. Window title pill: `<REPO NAME> · OPEN SOURCE` (only if it is open source).
4. Script (keep this order and rough proportions of 35.8 s): name 3% | hook 12% | problem
   18% | "Meet X" 3% | how it fits/works 30% | proof 12% | CTA 16% | silent tail 4%.
   Longer repo = more "how it works" chunks (about 2.5-3.5 s each), up to ~75 s.
5. Hook: "<Result> just solved the biggest headache with <painful thing>." Problem must name
   a real cost (money, hardware, complexity). Proof: free, open-source, real star count.
6. Comment word: one short word tied to the repo (LOCAL, FORMS, QURAN). Use it identically
   in voiceover, caption, pill.
7. Never read out install commands, never show a terminal, never show a URL.

## 9. beats.json (shared plan for all agents)

```json
{
  "repo": "owner/name", "app": "Name", "comment_word": "LOCAL",
  "size": [1440, 2560], "fps": 30, "scroll_px_per_s": 83.5,
  "header": {"title": "Name", "tagline": "...", "badges": ["2.1K Stars", "Developer Tool", "Local AI"]},
  "pill_swap_t": 29.5,
  "chunks": [
    {"t0": 1.25, "t1": 2.2, "audio": "c02.wav",
     "words": [{"w": "AI", "t": 1.25}, {"w": "JUST", "t": 1.5}, {"w": "SOLVED", "t": 1.75}, {"w": "THE", "t": 2.0}]}
  ]
}
```

## 10. Assembly (ffmpeg, any agent)

Render three layers, then composite:
1. `scroll.mp4` (section 4) placed inside the window frame.
2. Static layer PNG: background, header, window chrome (dots, title pill), rounded mask.
3. Caption layer: PNG sequence with alpha (one frame per 1/30 s) or an overlay video, plus
   the two-state pill layer.

```bash
ffmpeg -i bg_chrome.png -i scroll.mp4 -framerate 30 -i captions/%05d.png -i voice.wav \
  -filter_complex "[0][1]overlay=WINDOW_X:WINDOW_Y[a];[a][2]overlay=0:0[v]" \
  -map "[v]" -map 3:a -c:v libx264 -pix_fmt yuv420p -crf 18 \
  -c:a aac -b:a 192k -shortest -movflags +faststart out.mp4
```

Native size is 1440x2560. 1080x1920 is fine for upload: scale everything by 0.75, same ratios.
(The reference is AV1; deliver h264 + AAC for compatibility.)

## 11. QC checklist (before delivery)

- [ ] Size, 30 fps, h264+AAC, duration within +-1 s of plan, last 1 s has pill only
- [ ] README scroll is linear and continuous, starts at the top, never jumps or loops
- [ ] Header, badge pill and window title match the repo's real data
- [ ] Caption box hugs text, 2 px white border, ALL CAPS, never overflows the width
- [ ] Yellow follows the spoken word; spoken words white, unspoken grey
- [ ] Pill swaps state at the CTA; word identical in voice, caption, pill
- [ ] Frames checked: 0.5 s, 6 s, 12.5 s, 25 s, 31 s, 35 s
- [ ] Stars match the header and the GitHub API (note the check date)
- [ ] No terminal, no URL, no install command, no face
- [ ] Delivery note: voice is synthetic, README is a captured screenshot, numbers verified on the check date

## 12. Leave out

Install commands read aloud, terminal runs, pricing beyond "free", rounded-up star counts,
stale README claims, a separate end card, a presenter, a visible link.

## 13. Inputs / outputs

Inputs: repo URL (owner/name); optional comment word; optional badge/tagline overrides.
Outputs: `out.mp4`, `beats.json`, and this skill file updated if the style changed.
