import { createCanvas } from "@napi-rs/canvas";
import { Type } from "@google/genai";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { ai, ttsAi } from "./gemini.ts";
import { resolveMusicTrack } from "./musicLibrary.ts";
import { ensureFontsRegistered, renderReadmePng } from "./readmeRenderer.ts";
import type {
  AppliedMusicConfig,
  BeatChunk,
  BeatWord,
  BeatsJson,
  GenerateReelInput,
  RepoFacts,
} from "./types.ts";

const execFileAsync = promisify(execFile);

const VIDEO_W = 1440;
const VIDEO_H = 2560;
const FPS = 30;

// Browser window geometry from github-scroll-boxed-captions spec (1440x2560)
const WIN_X = 54;
const WIN_Y = 300;
const WIN_W = 1332;
const WIN_H = 1776;
const TITLEBAR_H = 66;
const CONTENT_Y = WIN_Y + TITLEBAR_H;
const CONTENT_H = WIN_H - TITLEBAR_H;
const OVERLAY_Y = 2080;
const OVERLAY_H = VIDEO_H - OVERLAY_Y; // 480

const SANS_BOLD = "NotoSansBold, DejaVuSansBold, sans-serif";
const SANS_BODY = "NotoSans, DejaVuSans, sans-serif";
const MONO_BOLD = "JetBrainsMonoBold, DejaVuSansMono, monospace";
const EMOJI_FONT = "NotoColorEmoji, NotoSans, sans-serif";

export function parseRepoSlug(input: string): { owner: string; name: string } {
  const cleaned = input.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").replace(/\/+$/, "");
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error("Please enter a valid GitHub repository URL or owner/name slug.");
  }
  return { owner: parts[0], name: parts[1] };
}

export async function fetchGitHubRepoFacts(repoUrl: string): Promise<{ facts: RepoFacts; readme: string }> {
  const { owner, name } = parseRepoSlug(repoUrl);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "SendCMS-Reel-Studio",
  };
  const repoResp = await fetch(`https://api.github.com/repos/${owner}/${name}`, { headers });
  if (!repoResp.ok) {
    throw new Error(`GitHub repository ${owner}/${name} could not be fetched (${repoResp.status}).`);
  }
  const repo = (await repoResp.json()) as any;
  const branch = repo.default_branch || "main";
  const readmeUrl = `https://raw.githubusercontent.com/${owner}/${name}/${branch}/README.md`;
  const readmeResp = await fetch(readmeUrl, { headers });
  const readme = readmeResp.ok ? await readmeResp.text() : `# ${repo.name}\n\n${repo.description || ""}`;

  const stars = Number(repo.stargazers_count ?? 0);
  const starsFormatted = stars >= 1000 ? `${(stars / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(stars);

  return {
    facts: {
      owner,
      name: repo.name || name,
      fullName: repo.full_name || `${owner}/${name}`,
      description: repo.description || `${repo.name} open-source repository`,
      stars,
      starsFormatted,
      forks: Number(repo.forks_count ?? 0),
      license: repo.license?.spdx_id || repo.license?.name || null,
      language: repo.language || null,
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      checkedAt: new Date().toISOString().slice(0, 10),
      readmeUrl,
      htmlUrl: repo.html_url || `https://github.com/${owner}/${name}`,
    },
    readme,
  };
}

interface ScriptBeatInput {
  section: string;
  captionTokens: string[];
  spokenText: string;
  gapAfter?: number;
}

function getCuratedSendCmsScript(commentWord: string): ScriptBeatInput[] {
  // Follows exact narrative order:
  // name -> hook -> problem -> "Meet X" -> how it fits / key features + technical setup -> proof -> comment CTA
  return [
    { section: "Name", captionTokens: ["SENDCMS"], spokenText: "SendCMS.", gapAfter: 0.25 },
    { section: "Hook", captionTokens: ["ONE", "SCRIPT", "TAG", "JUST"], spokenText: "One script tag just", gapAfter: 0.04 },
    { section: "Hook", captionTokens: ["SOLVED", "THE", "BIGGEST", "HEADACHE"], spokenText: "solved the biggest headache", gapAfter: 0.04 },
    { section: "Hook", captionTokens: ["WITH", "WEBSITE", "CONTACT", "FORMS"], spokenText: "with website contact forms.", gapAfter: 0.28 },

    { section: "Problem", captionTokens: ["MODERN", "STATIC", "WEBSITES"], spokenText: "Modern static websites", gapAfter: 0.04 },
    { section: "Problem", captionTokens: ["USUALLY", "NEED", "CUSTOM", "SERVERS"], spokenText: "usually need custom servers,", gapAfter: 0.04 },
    { section: "Problem", captionTokens: ["SPAM", "FILTERS", "AND", "QUEUES"], spokenText: "spam filters, and queues.", gapAfter: 0.30 },

    { section: "Meet", captionTokens: ["MEET", "SENDCMS"], spokenText: "Meet SendCMS.", gapAfter: 0.25 },

    { section: "Key Features", captionTokens: ["VERIFY", "YOUR", "DOMAIN", "ONCE"], spokenText: "Verify your domain once,", gapAfter: 0.04 },
    { section: "Key Features", captionTokens: ["BUILD", "CONFIGURABLE", "FORMS"], spokenText: "build configurable forms,", gapAfter: 0.04 },
    { section: "Key Features", captionTokens: ["AND", "EMBED", "A", "SEVEN", "KB", "SDK"], spokenText: "and embed a seven kilobyte SDK.", gapAfter: 0.22 },

    { section: "Key Features", captionTokens: ["SUBMISSIONS", "LAND", "IN", "YOUR", "INBOX"], spokenText: "Submissions land in your inbox", gapAfter: 0.04 },
    { section: "Key Features", captionTokens: ["WITH", "TURNSTILE,", "HONEYPOTS,"], spokenText: "with Turnstile, honeypots,", gapAfter: 0.04 },
    { section: "Key Features", captionTokens: ["AND", "RATE", "-LIMIT", "PROTECTION"], spokenText: "and rate-limit protection.", gapAfter: 0.22 },

    { section: "Key Features", captionTokens: ["OUTBOX", "RETRIES", "SEND", "ALERTS"], spokenText: "Outbox retries send alerts", gapAfter: 0.04 },
    { section: "Key Features", captionTokens: ["THROUGH", "RESEND", "OR", "SMTP"], spokenText: "through Resend or SMTP.", gapAfter: 0.28 },

    { section: "Tech Setup", captionTokens: ["BUILT", "WITH", "NEXT.JS", "SIXTEEN,"], spokenText: "Built with Next.js sixteen,", gapAfter: 0.04 },
    { section: "Tech Setup", captionTokens: ["POSTGRESQL,", "AND", "PRISMA", "SEVEN"], spokenText: "PostgreSQL, and Prisma seven.", gapAfter: 0.22 },

    { section: "Tech Setup", captionTokens: ["CONFIGURE", "BETTER", "AUTH,"], spokenText: "Configure Better Auth,", gapAfter: 0.04 },
    { section: "Tech Setup", captionTokens: ["RUN", "YOUR", "MIGRATIONS,"], spokenText: "run your migrations,", gapAfter: 0.04 },
    { section: "Tech Setup", captionTokens: ["AND", "DEPLOY", "ANYWHERE"], spokenText: "and deploy anywhere.", gapAfter: 0.28 },

    { section: "Proof", captionTokens: ["IT", "IS", "100", "%", "FREE"], spokenText: "It is 100% free", gapAfter: 0.04 },
    { section: "Proof", captionTokens: ["AND", "MIT", "OPEN", "-SOURCE"], spokenText: "and MIT open-source", gapAfter: 0.04 },
    { section: "Proof", captionTokens: ["WITH", "7", "GITHUB", "STARS"], spokenText: "with 7 GitHub stars.", gapAfter: 0.26 },

    { section: "CTA", captionTokens: ["COMMENT", commentWord, "BELOW"], spokenText: `Comment ${commentWord} below`, gapAfter: 0.14 },
    { section: "CTA", captionTokens: ["AND", "I", "WILL", "DM", "YOU"], spokenText: "and I will DM you", gapAfter: 0.04 },
    { section: "CTA", captionTokens: ["THE", "DIRECT", "REPO", "LINK"], spokenText: "the direct repo link", gapAfter: 0.04 },
    { section: "CTA", captionTokens: ["AND", "SETUP", "GUIDE", "INSTANTLY"], spokenText: "and setup guide instantly.", gapAfter: 0.0 },
  ];
}

async function generateScriptWithGemini(facts: RepoFacts, readme: string, commentWord: string): Promise<ScriptBeatInput[]> {
  const prompt = `Create a short vertical promo reel voiceover script (35 to 55 seconds) for the GitHub repository "${facts.fullName}".
Facts:
- Name: ${facts.name}
- Description: ${facts.description}
- Exact Stars: ${facts.stars}
- License: ${facts.license || "Open Source"}
- Language: ${facts.language || "TypeScript"}
- Comment keyword: ${commentWord}

README excerpt:
${readme.slice(0, 3500)}

Rules from the github-scroll-boxed-captions format:
1. Follow exact narrative order: Name -> Hook -> Problem -> "Meet ${facts.name}" -> Key Features & Technical Setup -> Proof (free, license, exact ${facts.stars} stars) -> Comment CTA ("Comment ${commentWord} below and I will DM you the direct repo link and setup guide instantly.").
2. Break the script into short chunks of 2 to 5 words each (max 6 short tokens).
3. NEVER read out CLI install commands, URLs, or terminal flags. Mention technical architecture cleanly (frameworks, database, auth, deployment).
4. Split hyphenated words or % into separate captionTokens like ["OPEN", "-SOURCE"] or ["100", "%"].
5. Return strict JSON array of objects: { "section": string, "captionTokens": string[], "spokenText": string, "gapAfter": number }.`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
    },
  });
  const parsed = JSON.parse((response.text || "[]").trim());
  if (!Array.isArray(parsed) || parsed.length < 6) {
    throw new Error("Gemini returned an invalid script structure.");
  }
  return parsed.map((item: any) => ({
    section: String(item.section || "Feature"),
    captionTokens: Array.isArray(item.captionTokens)
      ? item.captionTokens.map((t: any) => String(t).toUpperCase())
      : String(item.spokenText || "").toUpperCase().split(/\s+/),
    spokenText: String(item.spokenText || ""),
    gapAfter: typeof item.gapAfter === "number" ? item.gapAfter : 0.06,
  }));
}

function estimateSyllables(token: string): number {
  const clean = token.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!clean) return 1;
  if (/^\d+$/.test(clean)) return Math.max(1, clean.length);
  const groups = clean.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

async function alignChunksWithGemini(
  wavPath: string,
  scriptBeats: ScriptBeatInput[],
  activeDurationSec: number
): Promise<Array<{ t0: number; t1: number }> | null> {
  try {
    const wavBytes = fs.readFileSync(wavPath);
    const base64Wav = wavBytes.toString("base64");
    const chunkList = scriptBeats.map((b, i) => ({
      index: i,
      spokenText: b.spokenText,
    }));

    const prompt = `Listen carefully to this voiceover audio (total duration ${activeDurationSec.toFixed(2)} seconds).
Below is the exact ordered list of ${chunkList.length} spoken phrases in the audio.
For EVERY phrase (index 0 to ${chunkList.length - 1}), return the exact start timestamp t0 and end timestamp t1 (in seconds) when that phrase is spoken in the audio.
Rules:
- Every item must have t0 < t1, strictly increasing across index 0..${chunkList.length - 1}.
- Do not leave any item out; return exactly ${chunkList.length} items.
- The final phrase ends around ${(activeDurationSec - 1.4).toFixed(2)}s (followed by ~1.4s of trailing silence).

Phrases:
${chunkList.map((c) => `${c.index}: "${c.spokenText}"`).join("\n")}`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "audio/wav",
              data: base64Wav,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              index: { type: Type.INTEGER },
              t0: { type: Type.NUMBER },
              t1: { type: Type.NUMBER },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text || "[]").trim());
    if (!Array.isArray(parsed) || parsed.length !== scriptBeats.length) {
      return null;
    }

    const sorted = [...parsed].sort((a, b) => Number(a.index) - Number(b.index));
    const result: Array<{ t0: number; t1: number }> = [];
    let prevEnd = 0;
    for (let i = 0; i < sorted.length; i++) {
      let t0 = Math.max(prevEnd + 0.01, Number(sorted[i].t0));
      let t1 = Math.max(t0 + 0.25, Number(sorted[i].t1));
      if (t1 > activeDurationSec - 0.5) {
        t1 = Math.max(t0 + 0.22, activeDurationSec - 0.5);
      }
      result.push({ t0: Number(t0.toFixed(3)), t1: Number(t1.toFixed(3)) });
      prevEnd = t1;
    }
    return result;
  } catch (err) {
    console.warn("Gemini audio alignment fallback triggered:", err);
    return null;
  }
}

function findSpeechSegments(
  pcm: Buffer,
  sampleRate = 24000,
  expectedSentences: number
): Array<{ startSec: number; endSec: number }> {
  const totalSamples = Math.floor(pcm.length / 2);
  const frameMs = 10;
  const frameSamples = Math.floor((sampleRate * frameMs) / 1000);
  const numFrames = Math.floor(totalSamples / frameSamples);

  const rmsList: number[] = new Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    let sumSq = 0;
    const base = f * frameSamples;
    for (let j = 0; j < frameSamples; j++) {
      const s = pcm.readInt16LE((base + j) * 2);
      sumSq += s * s;
    }
    rmsList[f] = Math.sqrt(sumSq / frameSamples);
  }

  const threshold = 220;
  // Find contiguous silent runs >= 160ms (16 frames)
  const silentRuns: Array<{ startF: number; endF: number; len: number }> = [];
  let runStart = -1;
  for (let f = 0; f < numFrames; f++) {
    if (rmsList[f] < threshold) {
      if (runStart === -1) runStart = f;
    } else {
      if (runStart !== -1) {
        const len = f - runStart;
        if (len >= 14) {
          silentRuns.push({ startF: runStart, endF: f, len });
        }
        runStart = -1;
      }
    }
  }
  if (runStart !== -1 && numFrames - runStart >= 14) {
    silentRuns.push({ startF: runStart, endF: numFrames, len: numFrames - runStart });
  }

  // Trim leading and trailing global silence
  let speechFirstF = 0;
  for (let f = 0; f < numFrames; f++) {
    if (rmsList[f] >= threshold) {
      speechFirstF = Math.max(0, f - 2);
      break;
    }
  }
  let speechLastF = numFrames;
  for (let f = numFrames - 1; f >= 0; f--) {
    if (rmsList[f] >= threshold) {
      speechLastF = Math.min(numFrames, f + 4);
      break;
    }
  }

  // Internal silence splits (excluding leading/trailing)
  const internalGaps = silentRuns
    .filter((r) => r.startF > speechFirstF + 10 && r.endF < speechLastF - 10)
    .sort((a, b) => b.len - a.len)
    .slice(0, Math.max(0, expectedSentences - 1))
    .sort((a, b) => a.startF - b.startF);

  const segments: Array<{ startSec: number; endSec: number }> = [];
  let curStartF = speechFirstF;
  for (const gap of internalGaps) {
    const segEndF = Math.min(gap.startF + 3, gap.endF);
    segments.push({
      startSec: (curStartF * frameMs) / 1000,
      endSec: (segEndF * frameMs) / 1000,
    });
    curStartF = Math.max(gap.endF - 2, gap.startF);
  }
  segments.push({
    startSec: (curStartF * frameMs) / 1000,
    endSec: (speechLastF * frameMs) / 1000,
  });

  return segments;
}

async function synthesizeTtsClip(text: string, voiceName: string): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                speechMetadata: {
                  style: "Fast, crisp, articulate male tech narrator, steady brisk pace, brief natural pauses between sentences",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error("No audio returned from Gemini TTS.");
      }
      return Buffer.from(base64Audio, "base64");
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err);
      const retryMatch = /retry in (\d+(?:\.\d+)?)s/i.exec(msg);
      const waitMs = retryMatch ? Math.ceil(Number(retryMatch[1]) * 1000) + 1500 : 2500 * (attempt + 1);
      if (attempt < 3 && (err?.status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED"))) {
        console.log(`TTS rate limit hit, waiting ${Math.round(waitMs / 1000)}s before retry...`);
        await new Promise((r) => setTimeout(r, Math.min(waitMs, 65000)));
        continue;
      }
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  throw lastError;
}

function buildWavFromPcm(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function drawHeaderAndChromeMask(facts: RepoFacts, header: BeatsJson["header"], outPath: string) {
  ensureFontsRegistered();
  const canvas = createCanvas(VIDEO_W, VIDEO_H);
  const ctx = canvas.getContext("2d");

  // 1. Background radial dark teal gradient (exact REF palette)
  const bgGrad = ctx.createRadialGradient(VIDEO_W / 2, 380, 80, VIDEO_W / 2, VIDEO_H / 2, 1650);
  bgGrad.addColorStop(0, "#09232F");
  bgGrad.addColorStop(0.55, "#041A18");
  bgGrad.addColorStop(1, "#010D16");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

  // Subtle top highlight glow
  const topGlow = ctx.createRadialGradient(VIDEO_W / 2, 140, 20, VIDEO_W / 2, 140, 560);
  topGlow.addColorStop(0, "rgba(20, 184, 166, 0.14)");
  topGlow.addColorStop(1, "rgba(20, 184, 166, 0)");
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, VIDEO_W, 500);

  // 2. Header title, tagline, badge pill
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 66px ${SANS_BOLD}`;
  ctx.fillText(header.title, VIDEO_W / 2, 102);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = `600 36px ${SANS_BOLD}`;
  ctx.fillText(header.tagline, VIDEO_W / 2, 158);

  // Badge pill at y ~ 219
  const starText = `⭐ ${header.badges[0]}`;
  const restText = `  ·  ${header.badges.slice(1).join("  ·  ")}`;
  ctx.font = `700 24px ${SANS_BOLD}`;
  const starW = ctx.measureText(starText).width;
  const restW = ctx.measureText(restText).width;
  const pillW = starW + restW + 58;
  const pillH = 52;
  const pillX = (VIDEO_W - pillW) / 2;
  const pillY = 192;

  ctx.fillStyle = "rgba(8, 36, 44, 0.88)";
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 26);
  ctx.fill();
  ctx.strokeStyle = "rgba(45, 212, 191, 0.42)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#FACC15";
  ctx.fillText(starText, pillX + 28, pillY + 34);
  ctx.fillStyle = "#5EEAD4";
  ctx.fillText(restText, pillX + 28 + starW, pillY + 34);

  // 3. Carve transparent rounded window interior (x: 54..1386, y: 366..2075)
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.roundRect(WIN_X, CONTENT_Y, WIN_W, CONTENT_H, [0, 0, 22, 22]);
  ctx.fill();
  ctx.restore();

  // 4. Draw macOS title bar on top of window
  ctx.save();
  ctx.fillStyle = "#12181E";
  ctx.beginPath();
  ctx.roundRect(WIN_X, WIN_Y, WIN_W, TITLEBAR_H + 2, [22, 22, 0, 0]);
  ctx.fill();

  // Bottom border of title bar
  ctx.strokeStyle = "#1E293B";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(WIN_X, CONTENT_Y);
  ctx.lineTo(WIN_X + WIN_W, CONTENT_Y);
  ctx.stroke();

  // Traffic light dots
  const dotY = WIN_Y + TITLEBAR_H / 2;
  const dots = [
    { x: WIN_X + 34, color: "#F84442" },
    { x: WIN_X + 64, color: "#FDAA02" },
    { x: WIN_X + 94, color: "#1CBF97" },
  ];
  for (const d of dots) {
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, dotY, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Centered window title pill: 🔒 SENDCMS · OPEN SOURCE
  const titleLabel = `🔒  ${facts.name.toUpperCase()} · ${facts.license ? "OPEN SOURCE" : "GITHUB REPO"}`;
  ctx.font = `700 20px ${MONO_BOLD}`;
  const tW = ctx.measureText(titleLabel).width + 44;
  const tX = (VIDEO_W - tW) / 2;
  const tY = WIN_Y + 14;
  ctx.fillStyle = "#0B1015";
  ctx.beginPath();
  ctx.roundRect(tX, tY, tW, 38, 19);
  ctx.fill();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#CBD5E1";
  ctx.textAlign = "center";
  ctx.fillText(titleLabel, VIDEO_W / 2, tY + 26);

  // Outer crisp window border
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(WIN_X, WIN_Y, WIN_W, WIN_H, 22);
  ctx.stroke();
  ctx.restore();

  fs.writeFileSync(outPath, canvas.toBuffer("image/png"));
}

function drawOverlayStatePng(
  outPath: string,
  commentWord: string,
  pillActive: boolean,
  chunk: BeatChunk | null,
  activeWordIdx: number,
  captionAlpha: number,
  allSpokenWhite: boolean
) {
  ensureFontsRegistered();
  const canvas = createCanvas(VIDEO_W, OVERLAY_H);
  const ctx = canvas.getContext("2d");

  // 1. Draw Caption Box (centered around y=110 in overlay => y=2190 in full frame)
  if (chunk && captionAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = captionAlpha;

    const fontSize = 52;
    const font = `800 ${fontSize}px ${SANS_BOLD}`;
    ctx.font = font;

    const maxBoxTextW = Math.round(VIDEO_W * 0.86);
    const words = chunk.words.map((w) => w.w.toUpperCase());

    // Measure and layout 1 or 2 lines
    const lines: Array<Array<{ w: string; idx: number; width: number }>> = [[]];
    const spaceW = 16;
    let curW = 0;

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const wWidth = ctx.measureText(w).width + w.length * 1.6;
      const needed = lines[lines.length - 1].length === 0 ? wWidth : wWidth + spaceW;
      if (curW + needed > maxBoxTextW && lines[lines.length - 1].length > 0) {
        lines.push([{ w, idx: i, width: wWidth }]);
        curW = wWidth;
      } else {
        lines[lines.length - 1].push({ w, idx: i, width: wWidth });
        curW += needed;
      }
    }

    const lineWidths = lines.map(
      (ln) => ln.reduce((s, item) => s + item.width, 0) + Math.max(0, ln.length - 1) * spaceW
    );
    const maxLineW = Math.max(...lineWidths);
    const padH = 30;
    const padV = 22;
    const lineH = 66;
    const boxW = Math.min(Math.round(VIDEO_W * 0.92), maxLineW + padH * 2);
    const boxH = lines.length * lineH + padV * 2 - 8;
    const boxX = (VIDEO_W - boxW) / 2;
    const boxY = Math.round(108 - boxH / 2);

    // Drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "rgba(10, 10, 10, 0.95)";
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 10);
    ctx.fill();
    ctx.restore();

    // Crisp 2px white border
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 10);
    ctx.stroke();

    // Draw words with karaoke color + yellow glow
    ctx.textAlign = "left";
    for (let li = 0; li < lines.length; li++) {
      const ln = lines[li];
      const lw = lineWidths[li];
      let wx = (VIDEO_W - lw) / 2;
      const wy = boxY + padV + fontSize - 4 + li * lineH;

      for (const item of ln) {
        let color = "#BDBDBD"; // unspoken
        let isYellow = false;

        if (allSpokenWhite) {
          color = "#FFFFFF";
        } else if (item.idx < activeWordIdx) {
          color = "#FFFFFF";
        } else if (item.idx === activeWordIdx) {
          color = "#F6E811";
          isYellow = true;
        }

        ctx.save();
        if (isYellow) {
          ctx.shadowColor = "rgba(246, 232, 17, 0.72)";
          ctx.shadowBlur = 18;
        }
        ctx.fillStyle = color;
        ctx.font = font;
        ctx.fillText(item.w, wx, wy);
        ctx.restore();

        wx += item.width + spaceW;
      }
    }

    ctx.restore();
  }

  // 2. Draw Two-State CTA Pill (centered at y = 224..307 in overlay => 2304..2387 in full frame)
  const pillY = 224;
  const pillH = 84;
  const pillR = 42;

  if (!pillActive) {
    const part1 = `👇  Comment "${commentWord}"`;
    const part2 = `  ·  `;
    const part3 = `Direct GitHub Link + Setup`;

    ctx.font = `700 28px ${SANS_BOLD}`;
    const w1 = ctx.measureText(part1).width;
    ctx.font = `600 26px ${SANS_BODY}`;
    const w2 = ctx.measureText(part2).width;
    const w3 = ctx.measureText(part3).width;
    const pillW = Math.max(880, w1 + w2 + w3 + 84);
    const pillX = (VIDEO_W - pillW) / 2;

    ctx.fillStyle = "rgba(10, 32, 40, 0.88)";
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
    ctx.fill();
    ctx.strokeStyle = "rgba(45, 212, 191, 0.38)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const startX = (VIDEO_W - (w1 + w2 + w3)) / 2;
    const ty = pillY + 51;
    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 28px ${SANS_BOLD}`;
    ctx.fillText(part1, startX, ty);

    ctx.fillStyle = "#64748B";
    ctx.font = `600 26px ${SANS_BODY}`;
    ctx.fillText(part2, startX + w1, ty);

    ctx.fillStyle = "#67E8F9";
    ctx.fillText(part3, startX + w1 + w2, ty);
  } else {
    const p1 = `💬  Comment "`;
    const p2 = commentWord;
    const p3 = `" for Direct Repo Link + Setup`;

    ctx.font = `700 28px ${SANS_BOLD}`;
    const w1 = ctx.measureText(p1).width;
    ctx.font = `800 28px ${SANS_BOLD}`;
    const w2 = ctx.measureText(p2).width;
    ctx.font = `700 28px ${SANS_BOLD}`;
    const w3 = ctx.measureText(p3).width;

    const pillW = Math.max(920, w1 + w2 + w3 + 88);
    const pillX = (VIDEO_W - pillW) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(246, 232, 17, 0.45)";
    ctx.shadowBlur = 22;
    ctx.fillStyle = "rgba(8, 14, 18, 0.96)";
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "#F6E811";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
    ctx.stroke();

    const startX = (VIDEO_W - (w1 + w2 + w3)) / 2;
    const ty = pillY + 51;
    ctx.textAlign = "left";

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 28px ${SANS_BOLD}`;
    ctx.fillText(p1, startX, ty);

    ctx.fillStyle = "#F6E811";
    ctx.font = `800 28px ${SANS_BOLD}`;
    ctx.fillText(p2, startX + w1, ty);

    ctx.strokeStyle = "#F6E811";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(startX + w1, ty + 6);
    ctx.lineTo(startX + w1 + w2, ty + 6);
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 28px ${SANS_BOLD}`;
    ctx.fillText(p3, startX + w1 + w2, ty);
  }

  fs.writeFileSync(outPath, canvas.toBuffer("image/png"));
}

interface OverlaySegment {
  duration: number;
  file: string;
}

function renderAllOverlayStates(beats: BeatsJson, overlayDir: string): OverlaySegment[] {
  fs.mkdirSync(overlayDir, { recursive: true });
  const segments: OverlaySegment[] = [];

  type EventItem = {
    t: number;
    chunk: BeatChunk | null;
    wordIdx: number;
    alpha: number;
    allWhite: boolean;
  };

  const events: EventItem[] = [];

  for (const chunk of beats.chunks) {
    const dur = chunk.t1 - chunk.t0;
    const fadeSteps = [0.35, 0.65, 0.88, 1.0];
    const fadeDur = Math.min(0.16, dur * 0.35);
    const stepDt = fadeDur / fadeSteps.length;
    for (let f = 0; f < fadeSteps.length - 1; f++) {
      events.push({
        t: chunk.t0 + f * stepDt,
        chunk,
        wordIdx: 0,
        alpha: fadeSteps[f],
        allWhite: false,
      });
    }
    events.push({
      t: chunk.t0 + (fadeSteps.length - 1) * stepDt,
      chunk,
      wordIdx: 0,
      alpha: 1,
      allWhite: false,
    });

    for (let wi = 1; wi < chunk.words.length; wi++) {
      const wt = Math.max(chunk.words[wi].t, chunk.t0 + fadeDur + 0.02);
      if (wt < chunk.t1 - 0.05) {
        events.push({
          t: wt,
          chunk,
          wordIdx: wi,
          alpha: 1,
          allWhite: false,
        });
      }
    }

    const lastWordT = chunk.words[chunk.words.length - 1]?.t ?? chunk.t0;
    if (chunk.t1 - lastWordT > 0.6) {
      events.push({
        t: Math.min(chunk.t1 - 0.12, lastWordT + 0.45),
        chunk,
        wordIdx: chunk.words.length - 1,
        alpha: 1,
        allWhite: true,
      });
    }

    events.push({
      t: chunk.t1,
      chunk: null,
      wordIdx: 0,
      alpha: 0,
      allWhite: false,
    });
  }

  events.push({ t: 0, chunk: null, wordIdx: 0, alpha: 0, allWhite: false });
  events.sort((a, b) => a.t - b.t);

  const timeline: Array<{ t: number; pillActive: boolean; ev: EventItem }> = [];
  for (const ev of events) {
    const prev = timeline[timeline.length - 1];
    if (prev && Math.abs(ev.t - prev.t) < 0.015) {
      prev.ev = ev;
      prev.pillActive = ev.t >= beats.pill_swap_t - 0.02;
    } else {
      timeline.push({
        t: ev.t,
        pillActive: ev.t >= beats.pill_swap_t - 0.02,
        ev,
      });
    }
  }

  const swapIdx = timeline.findIndex((item) => item.t >= beats.pill_swap_t);
  if (swapIdx > 0 && timeline[swapIdx].t > beats.pill_swap_t + 0.03) {
    timeline.splice(swapIdx, 0, {
      t: beats.pill_swap_t,
      pillActive: true,
      ev: timeline[swapIdx - 1].ev,
    });
  }

  for (let i = 0; i < timeline.length; i++) {
    const cur = timeline[i];
    const nextT = i + 1 < timeline.length ? timeline[i + 1].t : beats.duration + 0.5;
    const duration = Math.max(1 / FPS, nextT - cur.t);
    const filename = `ov_${String(i).padStart(4, "0")}.png`;
    const filePath = path.join(overlayDir, filename);
    drawOverlayStatePng(
      filePath,
      beats.comment_word,
      cur.pillActive,
      cur.ev.chunk,
      cur.ev.wordIdx,
      cur.ev.alpha,
      cur.ev.allWhite
    );
    segments.push({ duration, file: filename });
  }

  return segments;
}

export async function generatePromoReel(
  input: GenerateReelInput,
  outputDir: string,
  onProgress?: (stage: string, pct: number) => void
): Promise<BeatsJson> {
  const { owner, name } = parseRepoSlug(input.repoUrl);
  const isSendCms = owner.toLowerCase() === "dashingmza" && name.toLowerCase() === "sendcms";

  onProgress?.("Fetching GitHub repository & README", 8);
  const { facts, readme } = await fetchGitHubRepoFacts(input.repoUrl);

  const commentWord =
    (input.commentWord || (isSendCms ? "FORMS" : facts.name.toUpperCase().slice(0, 8)))
      .replace(/[^A-Z0-9]/gi, "")
      .toUpperCase() || "REPO";
  const voiceName = input.voiceName || "Charon";

  const tagline =
    input.taglineOverride?.trim() ||
    (isSendCms ? "Contact-form backend for any website" : facts.description.slice(0, 62));

  const category = input.categoryOverride?.trim() || (isSendCms ? "Form Backend" : "Developer Tool");
  const topic = input.topicOverride?.trim() || (isSendCms ? "Next.js & Prisma" : facts.language || "Open Source");

  onProgress?.("Planning narration script & caption chunks", 16);
  const scriptBeats = isSendCms
    ? getCuratedSendCmsScript(commentWord)
    : await generateScriptWithGemini(facts, readme, commentWord);

  fs.mkdirSync(outputDir, { recursive: true });
  const workDir = path.join(outputDir, "_build");
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(workDir, "audio"), { recursive: true });
  fs.mkdirSync(path.join(workDir, "overlays"), { recursive: true });

  // Group chunks into sentences (ending with `.` / `!` / `?`) and synthesize in 1 single TTS call
  // so we never hit the 3 RPM TTS limit and get continuous natural narration!
  const sentences: Array<{ beats: ScriptBeatInput[]; text: string }> = [];
  let curGroup: ScriptBeatInput[] = [];
  for (const sb of scriptBeats) {
    curGroup.push(sb);
    if (/[.!?]$/.test(sb.spokenText.trim())) {
      sentences.push({
        beats: curGroup,
        text: curGroup.map((b) => b.spokenText.trim()).join(" "),
      });
      curGroup = [];
    }
  }
  if (curGroup.length > 0) {
    sentences.push({
      beats: curGroup,
      text: curGroup.map((b) => b.spokenText.trim()).join(" "),
    });
  }

  const fullNarration = sentences.map((s) => s.text).join("  ");
  onProgress?.("Synthesizing full narration with Gemini TTS", 32);

  const wavBuf = await synthesizeTtsClip(fullNarration, voiceName);
  const sampleRate = 24000;
  const rawPcm = wavBuf.subarray(44);
  const totalPcmSec = rawPcm.length / 2 / sampleRate;

  // Detect sentence pauses in the single continuous PCM stream
  const detectedSegments = findSpeechSegments(rawPcm, sampleRate, sentences.length);
  const leadPadSec = 0.18;

  // Map each sentence to a time span (either 1:1 with detected silence segments, or syllable-proportioned fallback)
  let sentenceSpans: Array<{ startSec: number; endSec: number }> = [];
  if (detectedSegments.length === sentences.length) {
    sentenceSpans = detectedSegments;
  } else {
    // Anchor start & end to overall speech bounds and distribute by syllable count + punctuation pause
    const speechStart = detectedSegments[0]?.startSec ?? 0;
    const speechEnd = detectedSegments[detectedSegments.length - 1]?.endSec ?? totalPcmSec;
    const sentWeights = sentences.map(
      (s) => s.beats.reduce((acc, b) => acc + b.captionTokens.reduce((a, t) => a + estimateSyllables(t), 0), 0) + 2.5
    );
    const sumW = sentWeights.reduce((a, b) => a + b, 0) || 1;
    let cur = speechStart;
    for (let i = 0; i < sentences.length; i++) {
      const span = ((sentWeights[i] / sumW) * (speechEnd - speechStart));
      sentenceSpans.push({ startSec: cur, endSec: cur + span - 0.12 });
      cur += span;
    }
  }

  // Trim rawPcm to active speech window and prepend 0.18s clean lead pad + 1.4s silent tail
  const firstSpeechSec = Math.max(0, (sentenceSpans[0]?.startSec ?? 0) - 0.03);
  const lastSpeechSec = Math.min(totalPcmSec, (sentenceSpans[sentenceSpans.length - 1]?.endSec ?? totalPcmSec) + 0.05);
  const activePcm = rawPcm.subarray(
    Math.floor(firstSpeechSec * sampleRate) * 2,
    Math.floor(lastSpeechSec * sampleRate) * 2
  );
  const activeDur = activePcm.length / 2 / sampleRate;
  const tailSec = 1.4;

  const chunks: BeatChunk[] = [];
  let chunkCounter = 0;

  for (let si = 0; si < sentences.length; si++) {
    const sent = sentences[si];
    const span = sentenceSpans[si];
    const sStart = Math.max(0, span.startSec - firstSpeechSec) + leadPadSec;
    const sEnd = Math.max(sStart + 0.25, span.endSec - firstSpeechSec + leadPadSec);
    const sDur = sEnd - sStart;

    const beatWeights = sent.beats.map((b) =>
      b.captionTokens.reduce((sum, tok) => sum + estimateSyllables(tok), 0)
    );
    const totalBeatWeight = beatWeights.reduce((a, b) => a + b, 0) || 1;

    let bCursor = sStart;
    for (let bi = 0; bi < sent.beats.length; bi++) {
      const sb = sent.beats[bi];
      const bDur = (beatWeights[bi] / totalBeatWeight) * sDur;
      const t0 = Number(bCursor.toFixed(3));
      const t1 = Number((bCursor + bDur - (bi < sent.beats.length - 1 ? 0.03 : 0)).toFixed(3));

      const wWeights = sb.captionTokens.map((tok) => estimateSyllables(tok));
      const wTotal = wWeights.reduce((a, b) => a + b, 0) || 1;
      const activeWordSpan = Math.max(0.14, t1 - t0 - 0.05);
      let wCursor = t0;
      const words: BeatWord[] = sb.captionTokens.map((w, wi) => {
        const wt = Number(wCursor.toFixed(3));
        wCursor += (wWeights[wi] / wTotal) * activeWordSpan;
        return { w, t: wt };
      });

      chunkCounter++;
      chunks.push({
        id: `c${String(chunkCounter).padStart(2, "0")}`,
        section: sb.section,
        t0,
        t1,
        spokenText: sb.spokenText,
        audio: "voice.wav",
        words,
      });

      bCursor += bDur;
    }
  }

  const totalDuration = Number((leadPadSec + activeDur + tailSec).toFixed(2));
  const fullPcm = Buffer.concat([
    Buffer.alloc(Math.round(leadPadSec * sampleRate) * 2),
    activePcm,
    Buffer.alloc(Math.round(tailSec * sampleRate) * 2),
  ]);

  const voiceRawPath = path.join(workDir, "voice_raw.wav");
  const voiceNormPath = path.join(workDir, "voice.wav");
  fs.writeFileSync(voiceRawPath, buildWavFromPcm(fullPcm, sampleRate));

  onProgress?.("Normalizing voice track to -1.5 dBFS", 56);
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    voiceRawPath,
    "-af",
    "loudnorm=I=-17.5:TP=-1.5:LRA=9",
    "-ar",
    "44100",
    "-ac",
    "1",
    voiceNormPath,
  ]);

  onProgress?.("Aligning caption timestamps to voice audio", 62);
  const alignedSpans = await alignChunksWithGemini(voiceNormPath, scriptBeats, totalDuration);
  if (alignedSpans && alignedSpans.length === chunks.length) {
    for (let i = 0; i < chunks.length; i++) {
      const { t0, t1 } = alignedSpans[i];
      chunks[i].t0 = t0;
      chunks[i].t1 = t1;
      const tokens = chunks[i].words.map((w) => w.w);
      const wWeights = tokens.map((tok) => estimateSyllables(tok));
      const wTotal = wWeights.reduce((a, b) => a + b, 0) || 1;
      const activeWordSpan = Math.max(0.14, t1 - t0 - 0.05);
      let wCursor = t0;
      chunks[i].words = tokens.map((w, wi) => {
        const wt = Number(wCursor.toFixed(3));
        wCursor += (wWeights[wi] / wTotal) * activeWordSpan;
        return { w, t: wt };
      });
    }
  }

  const preservedVoicePath = path.join(outputDir, "voice.wav");
  fs.copyFileSync(voiceNormPath, preservedVoicePath);

  let finalAudioPath = voiceNormPath;
  let appliedMusic: AppliedMusicConfig | null = null;
  if (input.musicTrackId && input.musicTrackId !== "none") {
    const resolved = await resolveMusicTrack(input.musicTrackId);
    if (resolved) {
      const vol = Math.max(0.02, Math.min(0.6, input.musicVolume ?? 0.18));
      const ducking = input.musicDucking !== false;
      const mixedPath = path.join(workDir, "mixed_audio.wav");
      onProgress?.(`Mixing background track: ${resolved.track.title}`, 64);
      await mixVoiceAndMusic(voiceNormPath, resolved.filePath, mixedPath, totalDuration, vol, ducking);
      finalAudioPath = mixedPath;
      appliedMusic = {
        id: resolved.track.id,
        title: resolved.track.title,
        source: resolved.track.source,
        volume: vol,
        ducking,
      };
    }
  }

  onProgress?.("Rendering dark-mode README screenshot & window chrome", 68);
  const readmePngPath = path.join(outputDir, "readme.png");
  const readmeInfo = await renderReadmePng(readme, facts, readmePngPath, WIN_W);

  // Linear continuous scroll speed: ~83.5 px/s capped so scroll never exceeds readme height
  const maxTravel = Math.max(0, readmeInfo.height - CONTENT_H);
  const scrollSpeed = Number(Math.min(83.5, maxTravel / totalDuration).toFixed(2));

  const ctaChunk = chunks.find((c) => c.section.toLowerCase() === "cta") || chunks[chunks.length - 1];
  const pillSwapT = Number(Math.max(0, ctaChunk.t0).toFixed(2));

  const displayTitle = isSendCms ? "SendCMS" : facts.name;
  const beats: BeatsJson = {
    repo: facts.fullName,
    app: displayTitle,
    comment_word: commentWord,
    size: [VIDEO_W, VIDEO_H],
    fps: FPS,
    duration: totalDuration,
    scroll_px_per_s: scrollSpeed,
    readme_height: readmeInfo.height,
    checked_at: facts.checkedAt,
    voice: voiceName,
    header: {
      title: displayTitle,
      tagline,
      badges: [`${facts.starsFormatted} Stars`, category, topic],
    },
    pill_swap_t: pillSwapT,
    music: appliedMusic,
    facts,
    chunks,
  };

  fs.writeFileSync(path.join(outputDir, "beats.json"), JSON.stringify(beats, null, 2));

  const chromeMaskPath = path.join(workDir, "chrome_mask.png");
  drawHeaderAndChromeMask(facts, beats.header, chromeMaskPath);

  onProgress?.("Rendering karaoke captions & CTA pill frames", 76);
  const overlayDir = path.join(workDir, "overlays");
  const overlaySegments = renderAllOverlayStates(beats, overlayDir);
  const ffconcatLines = ["ffconcat version 1.0"];
  for (const seg of overlaySegments) {
    ffconcatLines.push(`file '${seg.file}'`);
    ffconcatLines.push(`duration ${seg.duration.toFixed(4)}`);
  }
  ffconcatLines.push(`file '${overlaySegments[overlaySegments.length - 1].file}'`);
  const ffconcatPath = path.join(overlayDir, "overlay.ffconcat");
  fs.writeFileSync(ffconcatPath, ffconcatLines.join("\n"));

  onProgress?.("Encoding 1440x2560 H.264 promo reel with ffmpeg", 86);
  const scrollMp4Path = path.join(workDir, "scroll.mp4");
  await execFileAsync("ffmpeg", [
    "-y",
    "-loop",
    "1",
    "-i",
    readmePngPath,
    "-t",
    String(totalDuration),
    "-r",
    String(FPS),
    "-vf",
    `crop=${WIN_W}:${CONTENT_H}:0:'min(t*${scrollSpeed},ih-${CONTENT_H})'`,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "15",
    "-preset",
    "veryfast",
    scrollMp4Path,
  ]);

  const outMp4Path = path.join(outputDir, "out.mp4");
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    scrollMp4Path,
    "-i",
    chromeMaskPath,
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    ffconcatPath,
    "-i",
    finalAudioPath,
    "-filter_complex",
    `[0:v]pad=${VIDEO_W}:${VIDEO_H}:${WIN_X}:${CONTENT_Y}:#090D13[base];[base][1:v]overlay=0:0[chrome];[2:v]fps=${FPS},format=rgba[ov];[chrome][ov]overlay=0:${OVERLAY_Y}:shortest=0[v]`,
    "-map",
    "[v]",
    "-map",
    "3:a",
    "-t",
    String(totalDuration),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-preset",
    "medium",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    outMp4Path,
  ]);

  onProgress?.("Reel complete", 100);
  return beats;
}

export async function mixVoiceAndMusic(
  voiceWavPath: string,
  musicFilePath: string,
  outAudioPath: string,
  durationSec: number,
  volume = 0.18,
  ducking = true
): Promise<void> {
  const safeVol = Math.max(0.02, Math.min(0.65, volume));
  const fadeOutStart = Math.max(0, durationSec - 1.8).toFixed(2);
  const trimDur = durationSec.toFixed(2);

  const filterComplex = ducking
    ? `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=2[v][sc];[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${trimDur},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.8,volume=${safeVol.toFixed(3)}[m];[m][sc]sidechaincompress=threshold=0.025:ratio=4.5:attack=35:release=320[mduck];[v][mduck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[out]`
    : `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[v];[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${trimDur},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.8,volume=${safeVol.toFixed(3)}[m];[v][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[out]`;

  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    voiceWavPath,
    "-stream_loop",
    "-1",
    "-i",
    musicFilePath,
    "-filter_complex",
    filterComplex,
    "-map",
    "[out]",
    "-t",
    trimDur,
    "-ar",
    "44100",
    "-ac",
    "2",
    outAudioPath,
  ]);
}

export async function remixReelWithMusic(
  reelDir: string,
  musicTrackId: string | null,
  volume = 0.18,
  ducking = true
): Promise<BeatsJson> {
  const beatsPath = path.join(reelDir, "beats.json");
  const outMp4Path = path.join(reelDir, "out.mp4");
  const voicePath = path.join(reelDir, "voice.wav");

  if (!fs.existsSync(beatsPath) || !fs.existsSync(outMp4Path)) {
    throw new Error("Target reel files not found.");
  }

  // Ensure clean voice-only track exists
  if (!fs.existsSync(voicePath)) {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      outMp4Path,
      "-vn",
      "-acodec",
      "pcm_s16le",
      "-ar",
      "44100",
      "-ac",
      "1",
      voicePath,
    ]);
  }

  const beats = JSON.parse(fs.readFileSync(beatsPath, "utf-8")) as BeatsJson;
  const tmpMp4Path = path.join(reelDir, `out_remix_${Date.now()}.mp4`);
  let audioSource = voicePath;
  let tmpMixedAudio: string | null = null;
  let appliedMusic: AppliedMusicConfig | null = null;

  if (musicTrackId && musicTrackId !== "none") {
    const resolved = await resolveMusicTrack(musicTrackId);
    if (!resolved) {
      throw new Error(`Music track "${musicTrackId}" was not found.`);
    }
    const safeVol = Math.max(0.02, Math.min(0.65, volume));
    tmpMixedAudio = path.join(reelDir, `mixed_${Date.now()}.wav`);
    await mixVoiceAndMusic(voicePath, resolved.filePath, tmpMixedAudio, beats.duration, safeVol, ducking);
    audioSource = tmpMixedAudio;
    appliedMusic = {
      id: resolved.track.id,
      title: resolved.track.title,
      source: resolved.track.source,
      volume: safeVol,
      ducking,
    };
  }

  try {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      outMp4Path,
      "-i",
      audioSource,
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest",
      "-movflags",
      "+faststart",
      tmpMp4Path,
    ]);
    fs.renameSync(tmpMp4Path, outMp4Path);
    beats.music = appliedMusic;
    fs.writeFileSync(beatsPath, JSON.stringify(beats, null, 2));
    return beats;
  } finally {
    if (tmpMixedAudio) fs.rmSync(tmpMixedAudio, { force: true });
    if (fs.existsSync(tmpMp4Path)) fs.rmSync(tmpMp4Path, { force: true });
  }
}
