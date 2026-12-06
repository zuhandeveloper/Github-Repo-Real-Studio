import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  FileCode2,
  Film,
  Layers,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";

interface BeatWord {
  w: string;
  t: number;
}

interface BeatChunk {
  id: string;
  section: string;
  t0: number;
  t1: number;
  spokenText: string;
  audio: string;
  words: BeatWord[];
}

interface RepoFacts {
  owner: string;
  name: string;
  fullName: string;
  description: string;
  stars: number;
  starsFormatted: string;
  forks: number;
  license: string | null;
  language: string | null;
  topics: string[];
  checkedAt: string;
  readmeUrl: string;
  htmlUrl: string;
}

interface AppliedMusicConfig {
  id: string;
  title: string;
  source: "builtin" | "uploaded";
  volume: number;
  ducking: boolean;
}

interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  mood: string;
  bpm: number | null;
  durationSec: number;
  url: string;
  source: "builtin" | "uploaded";
  license: string;
  createdAt: string;
}

interface BeatsJson {
  repo: string;
  app: string;
  comment_word: string;
  size: [number, number];
  fps: number;
  duration: number;
  scroll_px_per_s: number;
  readme_height: number;
  checked_at: string;
  voice: string;
  header: {
    title: string;
    tagline: string;
    badges: string[];
  };
  pill_swap_t: number;
  music?: AppliedMusicConfig | null;
  facts: RepoFacts;
  chunks: BeatChunk[];
}

interface ReelPayload {
  beats: BeatsJson;
  videoUrl: string;
  readmeUrl: string;
  beatsUrl: string;
  referenceVideoUrl: string;
}

type StudioTab = "timeline" | "music" | "features" | "readme" | "generate";

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00.0";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

export default function App() {
  const [payload, setPayload] = useState<ReelPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<StudioTab>("timeline");
  const [playerSource, setPlayerSource] = useState<"generated" | "reference">("generated");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(40.45);

  // Music library state
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [selectedMusicId, setSelectedMusicId] = useState<string>("midnight-tape");
  const [musicVolume, setMusicVolume] = useState<number>(0.18);
  const [musicDucking, setMusicDucking] = useState<boolean>(true);
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [mixingAudio, setMixingAudio] = useState(false);
  const [musicStatusMsg, setMusicStatusMsg] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);

  // Generator form state
  const [repoUrl, setRepoUrl] = useState("https://github.com/DashingMZA/sendcms");
  const [commentWord, setCommentWord] = useState("FORMS");
  const [voiceName, setVoiceName] = useState("Charon");
  const [taglineOverride, setTaglineOverride] = useState("");
  const [generating, setGenerating] = useState(false);
  const [jobStage, setJobStage] = useState("");
  const [jobPct, setJobPct] = useState(0);
  const [jobError, setJobError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      fetch("/api/reel/sendcms").then(async (r) => {
        if (!r.ok) throw new Error(`Failed to load reel metadata (${r.status})`);
        return (await r.json()) as ReelPayload;
      }),
      fetch("/api/music").then(async (r) => {
        if (!r.ok) return { tracks: [] as MusicTrack[] };
        return (await r.json()) as { tracks: MusicTrack[] };
      }),
    ])
      .then(([data, musicData]) => {
        if (!mounted) return;
        setPayload(data);
        setVideoDuration(data.beats.duration);
        setTracks(musicData.tracks || []);
        if (data.beats.music) {
          setSelectedMusicId(data.beats.music.id);
          setMusicVolume(data.beats.music.volume);
          setMusicDucking(data.beats.music.ducking);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(err?.message || "Could not load SendCMS reel.");
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const activeVideoSrc =
    playerSource === "reference"
      ? payload?.referenceVideoUrl || "/assets/aistudio/Ref-Video-1-Edge0_d47c0e36.mp4"
      : payload?.videoUrl || "/sendcms/out.mp4";

  const activeChunk = useMemo(() => {
    if (!payload || playerSource !== "generated") return null;
    return (
      payload.beats.chunks.find((c) => currentTime >= c.t0 && currentTime <= c.t1) || null
    );
  }, [payload, currentTime, playerSource]);

  const activeWordIdx = useMemo(() => {
    if (!activeChunk) return -1;
    let idx = 0;
    for (let i = 0; i < activeChunk.words.length; i++) {
      if (currentTime >= activeChunk.words[i].t) idx = i;
    }
    return idx;
  }, [activeChunk, currentTime]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const seekTo = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = t;
    setCurrentTime(t);
    if (v.paused) {
      v.play().catch(() => {});
    }
  };

  const handleSourceSwitch = (src: "generated" | "reference") => {
    setPlayerSource(src);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const toggleTrackPreview = (track: MusicTrack) => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (previewingTrackId === track.id) {
      audio.pause();
      setPreviewingTrackId(null);
      return;
    }
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    audio.src = track.url;
    audio.volume = 0.65;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    setPreviewingTrackId(track.id);
  };

  const handleUploadTrack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAudio(true);
    setMusicError(null);
    setMusicStatusMsg(null);
    try {
      const res = await fetch("/api/music/upload", {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "X-File-Name": encodeURIComponent(file.name),
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Upload failed.");
      }
      const newTrack = data.track as MusicTrack;
      setTracks((prev) => [newTrack, ...prev]);
      setSelectedMusicId(newTrack.id);
      setMusicStatusMsg(`Uploaded "${newTrack.title}". Click Apply Mix to add it to the video.`);
    } catch (err: any) {
      setMusicError(err?.message || "Could not upload audio file.");
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleDeleteCustomTrack = async (trackId: string) => {
    setMusicError(null);
    try {
      const res = await fetch(`/api/music/${encodeURIComponent(trackId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete track.");
      }
      if (previewingTrackId === trackId && previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPreviewingTrackId(null);
      }
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      if (selectedMusicId === trackId) {
        setSelectedMusicId("midnight-tape");
      }
    } catch (err: any) {
      setMusicError(err?.message || "Delete failed.");
    }
  };

  const handleMixMusic = async (trackIdOverride?: string | null) => {
    const targetTrack = trackIdOverride !== undefined ? trackIdOverride : selectedMusicId;
    setMixingAudio(true);
    setMusicError(null);
    setMusicStatusMsg(null);
    try {
      const res = await fetch("/api/reel/mix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: activeJobId,
          musicTrackId: targetTrack,
          volume: musicVolume,
          ducking: musicDucking,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Audio mixing failed.");
      }
      setPayload((prev) =>
        prev
          ? {
              ...prev,
              beats: data.beats,
              videoUrl: data.videoUrl,
              beatsUrl: data.beatsUrl || prev.beatsUrl,
            }
          : prev
      );
      setPlayerSource("generated");
      setIsPlaying(false);
      setCurrentTime(0);
      setMusicStatusMsg(
        data.beats.music
          ? `Mixed "${data.beats.music.title}" at ${Math.round(data.beats.music.volume * 100)}% volume.`
          : "Removed background music (voiceover only)."
      );
    } catch (err: any) {
      setMusicError(err?.message || "Failed to mix background music.");
    } finally {
      setMixingAudio(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generating) return;
    setGenerating(true);
    setJobError(null);
    setJobStage("Queuing reel build");
    setJobPct(4);

    try {
      const res = await fetch("/api/reel/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl,
          commentWord,
          voiceName,
          taglineOverride: taglineOverride.trim() || undefined,
          musicTrackId: selectedMusicId,
          musicVolume,
          musicDucking,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to start generation.");
      }
      const { jobId } = (await res.json()) as { jobId: string };

      const poll = async (): Promise<void> => {
        const jr = await fetch(`/api/reel/jobs/${jobId}`);
        if (!jr.ok) throw new Error("Lost connection to render job.");
        const job = await jr.json();
        setJobStage(job.stage || "Rendering");
        setJobPct(job.pct ?? 0);

        if (job.status === "done" && job.beats && job.videoUrl) {
          setActiveJobId(jobId);
          setPayload((prev) => ({
            beats: job.beats,
            videoUrl: job.videoUrl,
            readmeUrl: job.readmeUrl || prev?.readmeUrl || "/sendcms/readme.png",
            beatsUrl: `/generated/${jobId}/beats.json`,
            referenceVideoUrl:
              prev?.referenceVideoUrl || "/assets/aistudio/Ref-Video-1-Edge0_d47c0e36.mp4",
          }));
          setPlayerSource("generated");
          setVideoDuration(job.beats.duration);
          setCurrentTime(0);
          setGenerating(false);
          setActiveTab("timeline");
          return;
        }
        if (job.status === "error") {
          throw new Error(job.error || "Render failed.");
        }
        await new Promise((r) => setTimeout(r, 1200));
        return poll();
      };

      await poll();
    } catch (err: any) {
      setJobError(err?.message || "Failed to generate promo reel.");
      setGenerating(false);
    }
  };

  const beats = payload?.beats;
  const swapRatio = beats ? Math.min(100, (beats.pill_swap_t / Math.max(1, videoDuration)) * 100) : 85;

  return (
    <div className="min-h-screen bg-[#090D13] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-800/90 bg-[#0B1017]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("timeline");
            }}
            className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            SendCMS Reel Studio
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                ["timeline", "Timeline"],
                ["music", "Background Music"],
                ["features", "Features & Setup"],
                ["readme", "README Capture"],
                ["generate", "Generate Reel"],
              ] as Array<[StudioTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeTab === id
                    ? "text-white border-teal-400"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href={payload?.videoUrl || "/sendcms/out.mp4"}
              download={`${beats?.app?.toLowerCase() || "sendcms"}-promo-reel.mp4`}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-500 text-slate-950 rounded-lg hover:bg-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download MP4
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {loading ? (
          <div className="h-[70vh] flex items-center justify-center text-slate-400 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
            Loading rendered SendCMS promo reel...
          </div>
        ) : loadError || !beats ? (
          <div className="border border-rose-900/60 bg-rose-950/30 rounded-xl p-6 text-sm text-rose-200">
            {loadError || "Unable to load reel data."}
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-8 items-start">
            {/* Left Stage: 9:16 Video Player */}
            <section className="w-full lg:w-[400px] shrink-0 flex flex-col gap-4">
              {/* Source Switcher */}
              <div className="flex items-center gap-1 p-1 bg-[#111722] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleSourceSwitch("generated")}
                  className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    playerSource === "generated"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {beats.app} Reel (Generated)
                </button>
                <button
                  type="button"
                  onClick={() => handleSourceSwitch("reference")}
                  className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    playerSource === "reference"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Reference (Edge0)
                </button>
              </div>

              {/* 9:16 Video Viewport */}
              <div className="relative bg-black rounded-2xl overflow-hidden border border-slate-800 aspect-[9/16] w-full">
                <video
                  ref={videoRef}
                  key={activeVideoSrc}
                  src={activeVideoSrc}
                  playsInline
                  preload="metadata"
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) setVideoDuration(dur);
                  }}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="w-full h-full object-contain cursor-pointer"
                />

                {!isPlaying && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play video"
                    className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition-colors cursor-pointer"
                  >
                    <span className="w-14 h-14 rounded-full bg-white/95 text-slate-950 flex items-center justify-center shadow-lg">
                      <Play className="w-6 h-6 ml-0.5" fill="currentColor" />
                    </span>
                  </button>
                )}
              </div>

              {/* Custom Transport & Scrubber */}
              <div className="border border-slate-800 bg-[#0E141D] rounded-xl p-3.5 flex flex-col gap-3">
                <div className="relative flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={videoDuration || 40}
                    step={0.05}
                    value={currentTime}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    aria-label="Seek video timeline"
                    className="w-full accent-teal-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                  />
                  {playerSource === "generated" && (
                    <div
                      title={`CTA Pill Swap at ${beats.pill_swap_t}s`}
                      style={{ left: `${swapRatio}%` }}
                      className="absolute top-1/2 -translate-y-1/2 w-1 h-3.5 bg-yellow-400 rounded-full pointer-events-none"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlaying ? "Pause" : "Play"}
                    </button>
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? "Unmute" : "Mute"}
                      className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="font-mono tabular-nums text-xs text-slate-300">
                    {formatSec(currentTime)} / {formatSec(videoDuration)}
                  </div>
                </div>
              </div>
            </section>

            {/* Right Workspace */}
            <section className="flex-1 min-w-0 flex flex-col gap-6">
              {/* Unboxed Repo & Render Summary Header */}
              <div className="border-b border-slate-800 pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
                    {beats.app} Promo Reel
                  </h1>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <a
                      href={beats.facts.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-400 hover:underline"
                    >
                      {beats.repo}
                    </a>
                    <span aria-hidden="true">·</span>
                    <span>{beats.facts.stars} Stars (checked {beats.checked_at})</span>
                    <span aria-hidden="true">·</span>
                    <span>{beats.facts.license || "MIT"}</span>
                    <span aria-hidden="true">·</span>
                    <span>{beats.size[0]}×{beats.size[1]} @ {beats.fps} fps</span>
                    <span aria-hidden="true">·</span>
                    <span>{beats.duration.toFixed(2)}s</span>
                    <span aria-hidden="true">·</span>
                    <span className={beats.music ? "text-teal-300" : "text-slate-400"}>
                      {beats.music
                        ? `Music: ${beats.music.title} (${Math.round(beats.music.volume * 100)}%)`
                        : "Voiceover only"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab("music")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-700 hover:border-slate-500 text-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Music className="w-3.5 h-3.5 text-teal-400" />
                    {beats.music ? "Change Music" : "Add Lo-Fi Music"}
                  </button>
                  <a
                    href={payload.beatsUrl}
                    download={`${beats.app.toLowerCase()}-beats.json`}
                    className="px-3 py-2 text-xs font-medium border border-slate-700 hover:border-slate-500 text-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Export beats.json
                  </a>
                </div>
              </div>

              {/* Hidden shared preview audio element */}
              <audio
                ref={previewAudioRef}
                onEnded={() => setPreviewingTrackId(null)}
                onPause={() => setPreviewingTrackId(null)}
              />

              {/* Mobile Tab Switcher */}
              <div className="flex md:hidden items-center gap-1 p-1 bg-[#111722] border border-slate-800 rounded-lg overflow-x-auto">
                {(
                  [
                    ["timeline", "Timeline"],
                    ["music", "Music"],
                    ["features", "Features"],
                    ["readme", "README"],
                    ["generate", "Generate"],
                  ] as Array<[StudioTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                      activeTab === id ? "bg-slate-800 text-white" : "text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* TAB 1: Timeline & Karaoke Cue Sheet */}
              {activeTab === "timeline" && (
                <div className="flex flex-col gap-4">
                  {/* Live Karaoke Readout Bar */}
                  <div className="border border-slate-800 bg-[#0E141D] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Film className="w-4 h-4 text-teal-400 shrink-0" />
                      <div className="text-sm font-semibold tracking-wide truncate">
                        {activeChunk ? (
                          <span className="flex flex-wrap gap-1.5 font-mono uppercase">
                            {activeChunk.words.map((w, i) => (
                              <span
                                key={`${activeChunk.id}-${i}`}
                                className={
                                  i === activeWordIdx
                                    ? "text-yellow-300"
                                    : i < activeWordIdx
                                      ? "text-white"
                                      : "text-slate-500"
                                }
                              >
                                {w.w}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">
                            {currentTime >= beats.pill_swap_t
                              ? `Silent tail — CTA pill active (Comment "${beats.comment_word}")`
                              : "Click play or select any cue row below to inspect word timing"}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      Scroll {beats.scroll_px_per_s} px/s · Pill Swap {beats.pill_swap_t.toFixed(2)}s
                    </div>
                  </div>

                  {/* Cue Sheet Table */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0C1118]">
                    <div className="max-h-[560px] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-[#121923] border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          <tr>
                            <th className="py-2.5 px-4 w-20">Cue</th>
                            <th className="py-2.5 px-3 w-32">Timing</th>
                            <th className="py-2.5 px-3 w-28">Section</th>
                            <th className="py-2.5 px-4">Caption Tokens & Narration</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 text-sm">
                          {beats.chunks.map((chunk) => {
                            const isActive = activeChunk?.id === chunk.id;
                            return (
                              <tr
                                key={chunk.id}
                                onClick={() => {
                                  if (playerSource !== "generated") setPlayerSource("generated");
                                  seekTo(chunk.t0);
                                }}
                                className={`cursor-pointer transition-colors ${
                                  isActive ? "bg-teal-950/35" : "hover:bg-slate-900/70"
                                }`}
                              >
                                <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-400">
                                  {chunk.id}
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                                  {chunk.t0.toFixed(2)}s–{chunk.t1.toFixed(2)}s
                                </td>
                                <td className="py-2.5 px-3 text-xs font-medium text-teal-300 whitespace-nowrap">
                                  {chunk.section}
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="font-mono text-xs font-semibold tracking-wide">
                                    {chunk.words.map((word, wi) => (
                                      <span
                                        key={`${chunk.id}-w-${wi}`}
                                        className={`mr-1.5 ${
                                          isActive && wi === activeWordIdx
                                            ? "text-yellow-300 underline decoration-yellow-400/70"
                                            : isActive && wi < activeWordIdx
                                              ? "text-white"
                                              : "text-slate-200"
                                        }`}
                                      >
                                        {word.w}
                                      </span>
                                    ))}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5">
                                    {chunk.spokenText}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 1B: Background Music Library */}
              {activeTab === "music" && (
                <div className="flex flex-col gap-5">
                  {/* Mix Controls + Upload Bar */}
                  <div className="border border-slate-800 bg-[#0E141D] rounded-xl p-5 flex flex-col gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Background Music Library
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Select a royalty-free lo-fi track or upload your own audio to mix underneath the voiceover.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".mp3,.wav,.m4a,.ogg,.aac,.flac,audio/*"
                          onChange={handleUploadTrack}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingAudio}
                          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-700 hover:border-slate-500 text-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {uploadingAudio ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
                          ) : (
                            <Upload className="w-3.5 h-3.5 text-teal-400" />
                          )}
                          {uploadingAudio ? "Uploading..." : "Upload Audio"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                      <label className="flex flex-col gap-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-300">Background Music Level</span>
                          <span className="font-mono tabular-nums text-teal-300">
                            {Math.round(musicVolume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.04}
                          max={0.45}
                          step={0.01}
                          value={musicVolume}
                          onChange={(e) => setMusicVolume(Number(e.target.value))}
                          className="w-full accent-teal-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                      </label>

                      <div className="flex items-center justify-between gap-4">
                        <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={musicDucking}
                            onChange={(e) => setMusicDucking(e.target.checked)}
                            className="w-4 h-4 rounded accent-teal-400 cursor-pointer"
                          />
                          <span>Auto-duck music while narrator speaks</span>
                        </label>
                      </div>
                    </div>

                    {musicStatusMsg && (
                      <div className="border border-teal-900/60 bg-teal-950/30 rounded-lg px-3.5 py-2.5 text-xs text-teal-200">
                        {musicStatusMsg}
                      </div>
                    )}
                    {musicError && (
                      <div className="border border-rose-900/60 bg-rose-950/30 rounded-lg px-3.5 py-2.5 text-xs text-rose-200">
                        {musicError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-400 font-mono">
                        {beats.music
                          ? `Current video audio: Voiceover + ${beats.music.title} (${Math.round(beats.music.volume * 100)}%)`
                          : "Current video audio: Voiceover only"}
                      </div>
                      <div className="flex items-center gap-2.5">
                        {beats.music && (
                          <button
                            type="button"
                            disabled={mixingAudio}
                            onClick={() => handleMixMusic(null)}
                            className="px-3.5 py-2 text-xs font-medium border border-slate-700 hover:border-slate-500 text-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Remove Music
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={mixingAudio || !selectedMusicId || selectedMusicId === "none"}
                          onClick={() => handleMixMusic()}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 rounded-lg transition-colors cursor-pointer"
                        >
                          {mixingAudio ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Music className="w-3.5 h-3.5" />
                          )}
                          {mixingAudio ? "Mixing Audio..." : "Apply Mix to Video"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Track Library Table */}
                  <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0C1118]">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#121923] border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-4 w-12"></th>
                          <th className="py-2.5 px-3">Track</th>
                          <th className="py-2.5 px-3 hidden sm:table-cell">Details</th>
                          <th className="py-2.5 px-4 w-28 text-right">Select</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-sm">
                        {tracks.map((track) => {
                          const isSelected = selectedMusicId === track.id;
                          const isPreviewing = previewingTrackId === track.id;
                          const isApplied = beats.music?.id === track.id;
                          return (
                            <tr
                              key={track.id}
                              onClick={() => setSelectedMusicId(track.id)}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? "bg-teal-950/30" : "hover:bg-slate-900/60"
                              }`}
                            >
                              <td
                                className="py-3 px-4"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleTrackPreview(track);
                                }}
                              >
                                <button
                                  type="button"
                                  aria-label={isPreviewing ? `Stop ${track.title}` : `Preview ${track.title}`}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                    isPreviewing
                                      ? "bg-teal-500 text-slate-950"
                                      : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                                  }`}
                                >
                                  {isPreviewing ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 ml-0.5" />
                                  )}
                                </button>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-medium text-white text-sm flex items-center gap-2">
                                  <span>{track.title}</span>
                                  {isApplied && (
                                    <span className="text-[11px] font-mono text-teal-400">
                                      · Active
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-400 mt-0.5">
                                  {track.artist} · {track.mood}
                                </div>
                              </td>
                              <td className="py-3 px-3 hidden sm:table-cell font-mono tabular-nums text-xs text-slate-400">
                                {track.bpm ? `${track.bpm} BPM · ` : ""}
                                {track.durationSec.toFixed(1)}s · {track.license}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-2">
                                  {track.source === "uploaded" && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteCustomTrack(track.id);
                                      }}
                                      aria-label={`Delete ${track.title}`}
                                      className="p-1.5 text-slate-400 hover:text-rose-400 rounded-md transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <span
                                    className={`inline-block w-4 h-4 rounded-full border-2 ${
                                      isSelected
                                        ? "border-teal-400 bg-teal-400"
                                        : "border-slate-600 bg-transparent"
                                    }`}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: Key Features & Technical Setup */}
              {activeTab === "features" && (
                <div className="flex flex-col gap-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Key Features */}
                    <div className="border border-slate-800 bg-[#0C1118] rounded-xl p-5">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white mb-4">
                        <Layers className="w-4 h-4 text-teal-400" />
                        Key Features Highlighted
                      </div>
                      <dl className="divide-y divide-slate-800/70 text-sm">
                        <div className="py-3 first:pt-0">
                          <dt className="font-medium text-slate-200">Domain Ownership Verification</dt>
                          <dd className="text-xs text-slate-400 mt-1">
                            Verify domains via DNS TXT, HTML meta tag, or verification file before accepting form traffic.
                          </dd>
                        </div>
                        <div className="py-3">
                          <dt className="font-medium text-slate-200">7 KB Vanilla-TS SDK + No-JS Fallback</dt>
                          <dd className="text-xs text-slate-400 mt-1">
                            Embed one script tag (`data-user-id` and `data-form-id`) on Astro, Hugo, Next.js, WordPress, or plain HTML.
                          </dd>
                        </div>
                        <div className="py-3">
                          <dt className="font-medium text-slate-200">Multi-Layer Spam & Abuse Protection</dt>
                          <dd className="text-xs text-slate-400 mt-1">
                            Origin allowlist, honeypot traps, Cloudflare Turnstile, rate limits, and idempotency keys.
                          </dd>
                        </div>
                        <div className="py-3 last:pb-0">
                          <dt className="font-medium text-slate-200">Inbox + Email Outbox Retries</dt>
                          <dd className="text-xs text-slate-400 mt-1">
                            Searchable dashboard inbox with bulk actions and reliable Resend or SMTP delivery with cron retries.
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Technical Setup */}
                    <div className="border border-slate-800 bg-[#0C1118] rounded-xl p-5">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white mb-4">
                        <FileCode2 className="w-4 h-4 text-teal-400" />
                        Technical Stack & Setup
                      </div>
                      <table className="w-full text-left text-xs border-collapse">
                        <tbody className="divide-y divide-slate-800/70">
                          <tr>
                            <td className="py-2.5 text-slate-400 font-medium w-32">Framework</td>
                            <td className="py-2.5 text-slate-200 font-mono">Next.js 16 App Router</td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-slate-400 font-medium">Database & ORM</td>
                            <td className="py-2.5 text-slate-200 font-mono">PostgreSQL + Prisma 7</td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-slate-400 font-medium">Authentication</td>
                            <td className="py-2.5 text-slate-200 font-mono">Better Auth 1.7 (OAuth + Email)</td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-slate-400 font-medium">Email & Validation</td>
                            <td className="py-2.5 text-slate-200 font-mono">Resend / SMTP · Zod · Vitest</td>
                          </tr>
                          <tr>
                            <td className="py-2.5 text-slate-400 font-medium">Setup Flow</td>
                            <td className="py-2.5 text-slate-300">
                              Install dependencies, configure <code className="text-teal-300">.env</code> secrets (<code className="text-teal-300">DATABASE_URL</code>, <code className="text-teal-300">BETTER_AUTH_SECRET</code>, OAuth, Resend), generate & migrate Prisma schema, and run.
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Skill QC Verification Matrix */}
                  <div className="border border-slate-800 bg-[#0C1118] rounded-xl p-5">
                    <h2 className="text-sm font-semibold text-white mb-3">
                      Production Reel Verification
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      {[
                        `Canvas: ${beats.size[0]}×${beats.size[1]} @ ${beats.fps} fps (H.264 + AAC)`,
                        `Linear README scroll: ${beats.scroll_px_per_s} px/s (${beats.readme_height}px tall)`,
                        `Exact GitHub stars: ${beats.facts.stars} (verified ${beats.checked_at})`,
                        `Karaoke word follower: Yellow #F6E811 + white spoken`,
                        `Two-state CTA pill swaps at ${beats.pill_swap_t.toFixed(2)}s ("${beats.comment_word}")`,
                        `Voice: Synthetic Gemini TTS (${beats.voice}), normalized -1.5 dBFS`,
                      ].map((item) => (
                        <div
                          key={item}
                          className="flex items-start gap-2 text-slate-300 py-1.5"
                        >
                          <Check className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: README Screenshot Capture */}
              {activeTab === "readme" && (
                <div className="border border-slate-800 bg-[#0C1118] rounded-xl overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                    <span>Dark-Mode README Capture (1332×{beats.readme_height}px)</span>
                    <a
                      href={payload.readmeUrl}
                      download="sendcms-readme.png"
                      className="text-teal-400 hover:underline"
                    >
                      Download PNG
                    </a>
                  </div>
                  <div className="max-h-[600px] overflow-y-auto p-4 bg-[#06090D]">
                    <img
                      src={payload.readmeUrl}
                      alt={`${beats.app} dark-mode README capture`}
                      className="w-full max-w-[740px] mx-auto rounded-lg border border-slate-800"
                    />
                  </div>
                </div>
              )}

              {/* TAB 4: Generate Reel for Any GitHub Repo */}
              {activeTab === "generate" && (
                <form
                  onSubmit={handleGenerate}
                  className="border border-slate-800 bg-[#0C1118] rounded-xl p-6 flex flex-col gap-5"
                >
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Render a New Promo Reel
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Fetches live GitHub metadata and README, synthesizes narration with Gemini TTS, aligns word timings, and encodes a 1440×2560 H.264 vertical reel.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-medium text-slate-300">GitHub Repository URL or Slug</span>
                      <input
                        type="text"
                        required
                        value={repoUrl}
                        onChange={(e) => setRepoUrl(e.target.value)}
                        placeholder="https://github.com/owner/repo"
                        className="px-3 py-2.5 bg-[#090D13] border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-teal-400 font-mono"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-medium text-slate-300">CTA Comment Keyword</span>
                      <input
                        type="text"
                        required
                        value={commentWord}
                        onChange={(e) => setCommentWord(e.target.value.toUpperCase())}
                        placeholder="FORMS"
                        className="px-3 py-2.5 bg-[#090D13] border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-teal-400 font-mono uppercase"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-medium text-slate-300">Narrator Voice (Gemini TTS)</span>
                      <select
                        value={voiceName}
                        onChange={(e) => setVoiceName(e.target.value)}
                        className="px-3 py-2.5 bg-[#090D13] border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-teal-400"
                      >
                        <option value="Charon">Charon (Deep male narrator)</option>
                        <option value="Fenrir">Fenrir (Brisk male narrator)</option>
                        <option value="Puck">Puck (Energetic male)</option>
                        <option value="Kore">Kore (Clear studio)</option>
                        <option value="Zephyr">Zephyr (Bright neutral)</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-medium text-slate-300">Header Tagline Override (Optional)</span>
                      <input
                        type="text"
                        value={taglineOverride}
                        onChange={(e) => setTaglineOverride(e.target.value)}
                        placeholder="Contact-form backend for any website"
                        className="px-3 py-2.5 bg-[#090D13] border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-teal-400"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-medium text-slate-300">Background Music Track</span>
                      <select
                        value={selectedMusicId}
                        onChange={(e) => setSelectedMusicId(e.target.value)}
                        className="px-3 py-2.5 bg-[#090D13] border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-teal-400"
                      >
                        <option value="none">None (Voiceover only)</option>
                        {tracks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title} ({t.source === "uploaded" ? "Uploaded" : `${t.bpm} BPM Lo-Fi`})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-300">Music Mix Level</span>
                        <span className="font-mono tabular-nums text-teal-300">
                          {Math.round(musicVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.04}
                        max={0.45}
                        step={0.01}
                        value={musicVolume}
                        onChange={(e) => setMusicVolume(Number(e.target.value))}
                        className="mt-2 w-full accent-teal-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                      />
                    </label>
                  </div>

                  {generating && (
                    <div className="border border-slate-800 bg-[#090D13] rounded-lg p-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
                          {jobStage}
                        </span>
                        <span className="font-mono tabular-nums text-teal-400">{jobPct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-400 transition-all duration-300"
                          style={{ width: `${jobPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {jobError && (
                    <div className="border border-rose-900/60 bg-rose-950/30 rounded-lg p-3 text-xs text-rose-200">
                      {jobError}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={generating}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 rounded-lg transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${generating ? "animate-spin" : ""}`} />
                      {generating ? "Rendering Video..." : "Generate Promo Reel"}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
