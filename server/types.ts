export interface BeatWord {
  w: string;
  t: number;
}

export interface BeatChunk {
  id: string;
  section: string;
  t0: number;
  t1: number;
  spokenText: string;
  audio: string;
  words: BeatWord[];
}

export interface RepoFacts {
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

export interface MusicTrack {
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

export interface AppliedMusicConfig {
  id: string;
  title: string;
  source: "builtin" | "uploaded";
  volume: number;
  ducking: boolean;
}

export interface BeatsJson {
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

export interface GenerateReelInput {
  repoUrl: string;
  commentWord?: string;
  voiceName?: string;
  taglineOverride?: string;
  categoryOverride?: string;
  topicOverride?: string;
  musicTrackId?: string;
  musicVolume?: number;
  musicDucking?: boolean;
}
