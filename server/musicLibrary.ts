import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import type { MusicTrack } from "./types.ts";

const execFileAsync = promisify(execFile);

const MUSIC_ROOT = path.resolve(process.cwd(), "public/music");
const UPLOADS_DIR = path.join(MUSIC_ROOT, "uploads");
const MANIFEST_PATH = path.join(MUSIC_ROOT, "library.json");

interface BuiltinRecipe {
  id: string;
  title: string;
  artist: string;
  mood: string;
  bpm: number;
  chords: number[][]; // 4-bar chord progression in MIDI note numbers
  bassNotes: number[];
  drumSwing: number;
  hasRain: boolean;
  lowpassHz: number;
}

const BUILTIN_RECIPES: BuiltinRecipe[] = [
  {
    id: "midnight-tape",
    title: "Midnight Tape",
    artist: "Royalty-Free Lo-Fi",
    mood: "Warm Rhodes · Dusty Vinyl",
    bpm: 74,
    // Fmaj9 - Em7 - Dm9 - Cmaj9
    chords: [
      [53, 57, 60, 64, 67],
      [52, 55, 59, 62, 67],
      [50, 53, 57, 60, 64],
      [48, 52, 55, 59, 62],
    ],
    bassNotes: [41, 40, 38, 36],
    drumSwing: 0.04,
    hasRain: false,
    lowpassHz: 1950,
  },
  {
    id: "rainy-commit",
    title: "Rainy Commit",
    artist: "Royalty-Free Lo-Fi",
    mood: "Mellow Keys · Soft Rain",
    bpm: 80,
    // Am9 - Fmaj9 - Cmaj7 - G6
    chords: [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 67],
      [48, 52, 55, 59, 64],
      [55, 59, 62, 64, 69],
    ],
    bassNotes: [45, 41, 36, 43],
    drumSwing: 0.03,
    hasRain: true,
    lowpassHz: 2100,
  },
  {
    id: "terminal-drift",
    title: "Terminal Drift",
    artist: "Royalty-Free Lo-Fi",
    mood: "Ambient Felt Pad · Deep Chill",
    bpm: 68,
    // Dmaj9 - Bm7 - Gmaj7 - A6
    chords: [
      [50, 54, 57, 61, 64],
      [47, 50, 54, 57, 61],
      [55, 59, 62, 66, 69],
      [57, 61, 64, 66, 69],
    ],
    bassNotes: [38, 35, 43, 45],
    drumSwing: 0.02,
    hasRain: false,
    lowpassHz: 1750,
  },
  {
    id: "coffee-deploy",
    title: "Coffee & Deploy",
    artist: "Royalty-Free Lo-Fi",
    mood: "Chillhop Groove · Tape Warmth",
    bpm: 86,
    // Ebmaj9 - Cm9 - Abmaj7 - Bb13
    chords: [
      [51, 55, 58, 62, 65],
      [48, 51, 55, 58, 62],
      [56, 60, 63, 67, 70],
      [46, 50, 53, 56, 60],
    ],
    bassNotes: [39, 36, 44, 34],
    drumSwing: 0.055,
    hasRain: false,
    lowpassHz: 2250,
  },
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function writeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number, outPath: string) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 4, 40);

  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(outPath, buf);
}

async function synthesizeLofiTrack(recipe: BuiltinRecipe, mp3OutPath: string): Promise<number> {
  const sampleRate = 44100;
  const barSec = (60 / recipe.bpm) * 4;
  // Repeat 4-bar progression seamlessly 4 times -> ~45-56s loop
  const bars = 16;
  const totalSec = Number((bars * barSec).toFixed(2));
  const totalSamples = Math.floor(totalSec * sampleRate);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  // Deterministic PRNG for warm vinyl dust & brushed snare
  let seed = recipe.id.split("").reduce((a, c) => a + c.charCodeAt(0) * 31, 1337);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Warm Rhodes-style electric piano chords + subtle stereo detune & gentle arpeggio
  for (let bar = 0; bar < bars; bar++) {
    const chord = recipe.chords[bar % recipe.chords.length];
    const barStartSec = bar * barSec;
    const bassFreq = midiToHz(recipe.bassNotes[bar % recipe.bassNotes.length]);

    // Chord hit at beat 1 (and soft re-strike at beat 3.5 for chillhop bounce on higher BPM)
    const chordHits = recipe.bpm >= 78 ? [0, barSec * 0.625] : [0];
    for (const offset of chordHits) {
      const hitStart = Math.floor((barStartSec + offset) * sampleRate);
      const hitDur = offset === 0 ? barSec * 0.96 : barSec * 0.36;
      const hitSamples = Math.min(totalSamples - hitStart, Math.floor(hitDur * sampleRate));
      const gain = offset === 0 ? 0.13 : 0.08;

      for (let noteIdx = 0; noteIdx < chord.length; noteIdx++) {
        const freq = midiToHz(chord[noteIdx]);
        const strumSamples = Math.floor(noteIdx * 0.016 * sampleRate);
        const pan = 0.38 + (noteIdx / Math.max(1, chord.length - 1)) * 0.24; // gentle stereo spread
        const gL = gain * Math.sqrt(1 - pan);
        const gR = gain * Math.sqrt(pan);

        for (let i = strumSamples; i < hitSamples; i++) {
          const idx = hitStart + i;
          if (idx >= totalSamples) break;
          const t = (i - strumSamples) / sampleRate;
          const attack = Math.min(1, t / 0.018);
          const decay = Math.exp(-t * 1.15);
          const release = Math.min(1, (hitSamples - i) / (0.08 * sampleRate));
          const env = attack * decay * release;

          // Warm electric piano voice: fundamental + soft 2nd + faint bell tine transient
          const tine = Math.exp(-t * 18) * 0.16 * Math.sin(2 * Math.PI * freq * 3 * t);
          const tone =
            Math.sin(2 * Math.PI * freq * t) +
            0.22 * Math.sin(2 * Math.PI * freq * 2 * t) +
            tine;
          left[idx] += tone * env * gL;
          right[idx] += tone * env * gR;
        }
      }
    }

    // Sub bass note per bar (with warm octave pulse at beat 3)
    const bassSamples = Math.min(totalSamples - Math.floor(barStartSec * sampleRate), Math.floor(barSec * 0.95 * sampleRate));
    const bassStart = Math.floor(barStartSec * sampleRate);
    for (let i = 0; i < bassSamples; i++) {
      const idx = bassStart + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.025) * Math.exp(-t * 0.7) * Math.min(1, (bassSamples - i) / (0.06 * sampleRate));
      const sub = Math.sin(2 * Math.PI * bassFreq * t) + 0.18 * Math.sin(2 * Math.PI * bassFreq * 2 * t);
      left[idx] += sub * env * 0.19;
      right[idx] += sub * env * 0.19;
    }

    // Lo-fi drums: 8 eighth-note slots per bar
    const beatSec = barSec / 4;
    for (let step = 0; step < 8; step++) {
      const isOffbeat = step % 2 === 1;
      const stepSec = barStartSec + step * (beatSec / 2) + (isOffbeat ? recipe.drumSwing * beatSec : 0);
      const stepStart = Math.floor(stepSec * sampleRate);

      // Soft Kick on beats 0, 3 (syncopated), 5
      if (step === 0 || step === 3 || (step === 5 && bar % 2 === 1)) {
        const kickLen = Math.floor(0.22 * sampleRate);
        for (let i = 0; i < kickLen; i++) {
          const idx = stepStart + i;
          if (idx >= totalSamples) break;
          const t = i / sampleRate;
          const f = 46 + 75 * Math.exp(-t * 32);
          const env = Math.min(1, t / 0.004) * Math.exp(-t * 14);
          const sig = Math.sin(2 * Math.PI * f * t) * env * 0.28;
          left[idx] += sig;
          right[idx] += sig;
        }
      }

      // Soft brushed snare on beats 2 and 6 (backbeat)
      if (step === 2 || step === 6) {
        const snLen = Math.floor(0.14 * sampleRate);
        let lp = 0;
        for (let i = 0; i < snLen; i++) {
          const idx = stepStart + i;
          if (idx >= totalSamples) break;
          const t = i / sampleRate;
          const env = Math.min(1, t / 0.003) * Math.exp(-t * 24);
          const white = rand() * 2 - 1;
          lp = lp * 0.72 + white * 0.28;
          const body = Math.sin(2 * Math.PI * 175 * t) * Math.exp(-t * 30) * 0.35;
          const sig = (lp * 0.45 + body) * env * 0.18;
          left[idx] += sig * 0.95;
          right[idx] += sig * 1.05;
        }
      }

      // Soft lo-fi closed hat on every eighth note
      const hatLen = Math.floor(0.055 * sampleRate);
      let hpPrev = 0;
      let prevIn = 0;
      const hatVel = isOffbeat ? 0.04 : 0.065;
      for (let i = 0; i < hatLen; i++) {
        const idx = stepStart + i;
        if (idx >= totalSamples) break;
        const t = i / sampleRate;
        const n = rand() * 2 - 1;
        const hp = 0.85 * (hpPrev + n - prevIn);
        hpPrev = hp;
        prevIn = n;
        const env = Math.exp(-t * 55);
        left[idx] += hp * env * hatVel * 0.9;
        right[idx] += hp * env * hatVel * 1.1;
      }
    }
  }

  // 2. Subtle vinyl / rain ambience + tiny crackle pops
  let brownL = 0;
  let brownR = 0;
  const noiseLevel = recipe.hasRain ? 0.032 : 0.014;
  for (let i = 0; i < totalSamples; i++) {
    const wL = rand() * 2 - 1;
    const wR = rand() * 2 - 1;
    brownL = brownL * 0.96 + wL * 0.04;
    brownR = brownR * 0.96 + wR * 0.04;
    const crackle = rand() > 0.9994 ? (rand() * 2 - 1) * 0.055 : 0;
    left[i] += brownL * noiseLevel * 4 + crackle;
    right[i] += brownR * noiseLevel * 4 + crackle * 0.7;

    // Gentle tape soft-clip saturation
    left[i] = Math.tanh(left[i] * 1.15) * 0.88;
    right[i] = Math.tanh(right[i] * 1.15) * 0.88;
  }

  // Smooth 0.35s fade-in/out at boundaries so loop has zero clicks
  const fadeSamples = Math.floor(0.35 * sampleRate);
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    left[i] *= g;
    right[i] *= g;
    left[totalSamples - 1 - i] *= g;
    right[totalSamples - 1 - i] *= g;
  }

  const wavTmp = mp3OutPath.replace(/\.mp3$/i, ".tmp.wav");
  writeStereoWav(left, right, sampleRate, wavTmp);

  // Warm lo-fi low-pass filter + gentle loudness normalization -> MP3
  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    wavTmp,
    "-af",
    `lowpass=f=${recipe.lowpassHz},highpass=f=38,loudnorm=I=-16:TP=-1.5:LRA=7`,
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    mp3OutPath,
  ]);
  fs.rmSync(wavTmp, { force: true });
  return totalSec;
}

function loadCustomManifest(): MusicTrack[] {
  if (!fs.existsSync(MANIFEST_PATH)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomManifest(tracks: MusicTrack[]) {
  fs.mkdirSync(MUSIC_ROOT, { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(tracks, null, 2));
}

export async function ensureBuiltinMusicLibrary(): Promise<void> {
  fs.mkdirSync(MUSIC_ROOT, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  for (const recipe of BUILTIN_RECIPES) {
    const mp3Path = path.join(MUSIC_ROOT, `${recipe.id}.mp3`);
    if (!fs.existsSync(mp3Path)) {
      await synthesizeLofiTrack(recipe, mp3Path);
    }
  }
}

export async function getMusicLibrary(): Promise<MusicTrack[]> {
  await ensureBuiltinMusicLibrary();

  const builtins: MusicTrack[] = BUILTIN_RECIPES.map((r) => {
    const barSec = (60 / r.bpm) * 4;
    return {
      id: r.id,
      title: r.title,
      artist: r.artist,
      mood: r.mood,
      bpm: r.bpm,
      durationSec: Number((16 * barSec).toFixed(1)),
      url: `/music/${r.id}.mp3`,
      source: "builtin",
      license: "CC0 / Royalty-Free",
      createdAt: "2026-12-06",
    };
  });

  const custom = loadCustomManifest().filter((t) => {
    const rel = t.url.replace(/^\/music\//, "");
    return fs.existsSync(path.join(MUSIC_ROOT, rel));
  });

  return [...custom, ...builtins];
}

export async function resolveMusicTrack(
  trackId: string
): Promise<{ track: MusicTrack; filePath: string } | null> {
  const all = await getMusicLibrary();
  const found = all.find((t) => t.id === trackId);
  if (!found) return null;
  const rel = found.url.replace(/^\/music\//, "");
  const filePath = path.join(MUSIC_ROOT, rel);
  if (!fs.existsSync(filePath)) return null;
  return { track: found, filePath };
}

export async function addUploadedTrack(
  buffer: Buffer,
  originalFilename: string
): Promise<MusicTrack> {
  await ensureBuiltinMusicLibrary();
  const ext = path.extname(originalFilename).toLowerCase();
  const allowedExts = new Set([".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac", ".webm"]);
  if (!allowedExts.has(ext)) {
    throw new Error("Unsupported audio format. Upload MP3, WAV, M4A, OGG, AAC, or FLAC.");
  }
  if (buffer.length < 1024) {
    throw new Error("Uploaded audio file appears to be empty.");
  }

  const baseName = path
    .basename(originalFilename, ext)
    .replace(/[^a-zA-Z0-9 _-]+/g, " ")
    .trim()
    .slice(0, 48);
  const id = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const rawPath = path.join(UPLOADS_DIR, `${id}_raw${ext}`);
  const finalFilename = `${id}.mp3`;
  const finalPath = path.join(UPLOADS_DIR, finalFilename);

  fs.writeFileSync(rawPath, buffer);

  try {
    // Validate and probe audio duration via ffprobe, then normalize to stereo 44.1kHz MP3
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      rawPath,
    ]);
    const dur = Number.parseFloat(stdout.trim());
    if (!Number.isFinite(dur) || dur <= 0.2) {
      throw new Error("File does not contain a valid audio track.");
    }

    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      rawPath,
      "-vn",
      "-ar",
      "44100",
      "-ac",
      "2",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      finalPath,
    ]);
    fs.rmSync(rawPath, { force: true });

    const track: MusicTrack = {
      id,
      title: baseName || "Custom Track",
      artist: "Uploaded Audio",
      mood: "Custom Background Track",
      bpm: null,
      durationSec: Number(dur.toFixed(1)),
      url: `/music/uploads/${finalFilename}`,
      source: "uploaded",
      license: "User Uploaded",
      createdAt: new Date().toISOString().slice(0, 10),
    };

    const existing = loadCustomManifest();
    saveCustomManifest([track, ...existing]);
    return track;
  } catch (err) {
    fs.rmSync(rawPath, { force: true });
    fs.rmSync(finalPath, { force: true });
    throw err;
  }
}

export function deleteCustomTrack(trackId: string): boolean {
  const existing = loadCustomManifest();
  const target = existing.find((t) => t.id === trackId);
  if (!target) return false;
  const rel = target.url.replace(/^\/music\//, "");
  fs.rmSync(path.join(MUSIC_ROOT, rel), { force: true });
  saveCustomManifest(existing.filter((t) => t.id !== trackId));
  return true;
}
