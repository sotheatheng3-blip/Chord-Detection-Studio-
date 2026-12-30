import type { ChordQualityId } from './musicTheory';

export type YouTubeSynthStyle = 'acoustic' | 'ballad' | 'keys' | 'soul' | 'blues' | 'ambient';

export interface YouTubeChordBar {
  section?: string;
  symbol: string;
  root: number;
  quality: ChordQualityId;
  beats: number;
}

export interface YouTubeChordAnalysisResponse {
  videoId: string;
  title: string;
  author: string;
  watchUrl: string;
  keyRoot: number;
  keyMode: 'major' | 'minor';
  bpm: number;
  suggestedCapo: number;
  style: YouTubeSynthStyle;
  summary: string;
  sourceLabel: string;
  bars: YouTubeChordBar[];
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Strictly parses a user-supplied URL and returns its validated 11-char YouTube video ID,
 * or null if the URL is not a valid YouTube video link.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    candidate = seg;
  } else if (parsed.pathname === '/watch') {
    candidate = parsed.searchParams.get('v');
  } else {
    const match = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
    candidate = match ? match[1] : null;
  }

  if (!candidate || !YOUTUBE_ID_REGEX.test(candidate)) {
    return null;
  }

  return candidate;
}

/**
 * Safe privacy-enhanced embed URL built strictly from a validated 11-char video ID.
 */
export function getYouTubeEmbedUrl(videoId: string): string {
  const safeId = YOUTUBE_ID_REGEX.test(videoId) ? videoId : '';
  return safeId ? `https://www.youtube-nocookie.com/embed/${safeId}?rel=0` : '';
}

/**
 * Safe canonical YouTube watch URL built strictly from a validated 11-char video ID.
 */
export function getYouTubeWatchUrl(videoId: string): string {
  const safeId = YOUTUBE_ID_REGEX.test(videoId) ? videoId : '';
  return safeId ? `https://www.youtube.com/watch?v=${safeId}` : '';
}
