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
}
