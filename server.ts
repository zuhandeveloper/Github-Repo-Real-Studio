import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import {
  addUploadedTrack,
  deleteCustomTrack,
  ensureBuiltinMusicLibrary,
  getMusicLibrary,
} from "./server/musicLibrary.ts";
import type { BeatsJson, GenerateReelInput } from "./server/types.ts";
import { generatePromoReel, remixReelWithMusic } from "./server/videoRenderer.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface JobState {
  id: string;
  status: "running" | "done" | "error";
  stage: string;
  pct: number;
  videoUrl?: string;
  readmeUrl?: string;
  beats?: BeatsJson;
  error?: string;
}

const jobs = new Map<string, JobState>();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "2mb" }));

  // Serve generated public assets directly (out.mp4, beats.json, readme.png, reference video)
  app.use(express.static(path.resolve(__dirname, "public")));

  app.get("/api/reel/sendcms", (_req, res) => {
    const beatsPath = path.resolve(__dirname, "public/sendcms/beats.json");
    const videoPath = path.resolve(__dirname, "public/sendcms/out.mp4");
    if (!fs.existsSync(beatsPath) || !fs.existsSync(videoPath)) {
      res.status(404).json({ error: "Pre-rendered SendCMS reel not found." });
      return;
    }
    const beats = JSON.parse(fs.readFileSync(beatsPath, "utf-8")) as BeatsJson;
    res.json({
      beats,
      videoUrl: "/sendcms/out.mp4",
      readmeUrl: "/sendcms/readme.png",
      beatsUrl: "/sendcms/beats.json",
      referenceVideoUrl: "/assets/aistudio/Ref-Video-1-Edge0_d47c0e36.mp4",
    });
  });

  // Music Library endpoints
  await ensureBuiltinMusicLibrary();

  app.get("/api/music", async (_req, res) => {
    try {
      const tracks = await getMusicLibrary();
      res.json({ tracks });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to load music library." });
    }
  });

  app.post(
    "/api/music/upload",
    express.raw({ type: () => true, limit: "25mb" }),
    async (req, res) => {
      try {
        const rawHeader = req.headers["x-file-name"];
        const fileName =
          typeof rawHeader === "string"
            ? decodeURIComponent(rawHeader)
            : "custom-track.mp3";
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: "No audio data received." });
          return;
        }
        const track = await addUploadedTrack(req.body, fileName);
        res.json({ track });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || "Audio upload failed." });
      }
    }
  );

  app.delete("/api/music/:id", (req, res) => {
    const id = req.params.id;
    if (!id.startsWith("upload_")) {
      res.status(400).json({ error: "Built-in tracks cannot be deleted." });
      return;
    }
    const ok = deleteCustomTrack(id);
    if (!ok) {
      res.status(404).json({ error: "Track not found." });
      return;
    }
    res.json({ ok: true });
  });

  app.post("/api/reel/mix", async (req, res) => {
    try {
      const { jobId, musicTrackId, volume, ducking } = (req.body || {}) as {
        jobId?: string;
        musicTrackId?: string | null;
        volume?: number;
        ducking?: boolean;
      };

      const safeJob =
        typeof jobId === "string" && /^job_[a-zA-Z0-9_]+$/.test(jobId) ? jobId : null;
      const reelDir = safeJob
        ? path.resolve(__dirname, "public/generated", safeJob)
        : path.resolve(__dirname, "public/sendcms");
      const basePath = safeJob ? `/generated/${safeJob}` : "/sendcms";

      const beats = await remixReelWithMusic(
        reelDir,
        musicTrackId ?? null,
        typeof volume === "number" ? volume : 0.18,
        ducking !== false
      );
      const cacheBust = Date.now();
      res.json({
        beats,
        videoUrl: `${basePath}/out.mp4?v=${cacheBust}`,
        beatsUrl: `${basePath}/beats.json?v=${cacheBust}`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to mix background music." });
    }
  });

  app.post("/api/reel/generate", (req, res) => {
    const body = (req.body || {}) as Partial<GenerateReelInput>;
    if (!body.repoUrl || typeof body.repoUrl !== "string") {
      res.status(400).json({ error: "repoUrl is required." });
      return;
    }

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const job: JobState = {
      id: jobId,
      status: "running",
      stage: "Starting reel pipeline",
      pct: 2,
    };
    jobs.set(jobId, job);

    const outDir = path.resolve(__dirname, "public/generated", jobId);

    generatePromoReel(
      {
        repoUrl: body.repoUrl,
        commentWord: body.commentWord,
        voiceName: body.voiceName,
        taglineOverride: body.taglineOverride,
        categoryOverride: body.categoryOverride,
        topicOverride: body.topicOverride,
        musicTrackId: body.musicTrackId,
        musicVolume: body.musicVolume,
        musicDucking: body.musicDucking,
      },
      outDir,
      (stage, pct) => {
        const cur = jobs.get(jobId);
        if (cur) {
          cur.stage = stage;
          cur.pct = pct;
        }
      }
    )
      .then((beats) => {
        const cur = jobs.get(jobId);
        if (cur) {
          cur.status = "done";
          cur.stage = "Complete";
          cur.pct = 100;
          cur.beats = beats;
          cur.videoUrl = `/generated/${jobId}/out.mp4`;
          cur.readmeUrl = `/generated/${jobId}/readme.png`;
        }
      })
      .catch((err: any) => {
        const cur = jobs.get(jobId);
        if (cur) {
          cur.status = "error";
          cur.error = err?.message || "Video generation failed.";
        }
      });

    res.json({ jobId });
  });

  app.get("/api/reel/jobs/:id", (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Job not found." });
      return;
    }
    res.json(job);
  });

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
