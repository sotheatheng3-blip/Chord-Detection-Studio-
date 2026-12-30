import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { parseChordSymbol } from '@/lib/musicTheory';
import {
  YouTubeChordAnalysisResponse,
  YouTubeChordBar,
  YouTubeSynthStyle,
  extractYouTubeVideoId,
  getYouTubeWatchUrl,
} from '@/lib/youtube';

interface RequestBody {
  url?: string;
}

interface RawAiBar {
  section?: unknown;
  chord?: unknown;
  beats?: unknown;
}

interface RawAiPayload {
  title?: unknown;
  key?: unknown;
  mode?: unknown;
  bpm?: unknown;
  suggestedCapo?: unknown;
  style?: unknown;
  summary?: unknown;
  bars?: unknown;
}

const VALID_STYLES = new Set<YouTubeSynthStyle>([
  'acoustic',
  'ballad',
  'keys',
  'soul',
  'blues',
  'ambient',
]);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Clean song title and artist if known (under 80 characters).',
    },
    key: {
      type: 'string',
      description: 'Concert pitch tonic note name only, e.g. C, F#, Bb, A, D, Eb.',
    },
    mode: {
      type: 'string',
      enum: ['major', 'minor'],
      description: 'Major or minor key mode.',
    },
    bpm: {
      type: 'number',
      description: 'Estimated tempo in beats per minute (45-220).',
    },
    suggestedCapo: {
      type: 'number',
      description: 'Most guitar-friendly capo fret from 0 to 9 for open chord shapes.',
    },
    style: {
      type: 'string',
      enum: ['acoustic', 'ballad', 'keys', 'soul', 'blues', 'ambient'],
      description: 'Closest accompaniment feel for preview synthesis.',
    },
    summary: {
      type: 'string',
      description: 'One short sentence summarizing the song progression and feel.',
    },
    bars: {
      type: 'array',
      description: 'Ordered chord sequence representing the main song progression (8 to 20 bars, covering Intro/Verse/Chorus).',
      items: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            description: 'Short section label like Intro, Verse, Pre, Chorus, Bridge.',
          },
          chord: {
            type: 'string',
            description: 'Standard concert-pitch chord symbol playable on guitar and piano (e.g., C, Am, Fmaj7, G7, Dm, Ebmaj7, Gsus4). No slash bass notes.',
          },
          beats: {
            type: 'number',
            description: 'Duration in beats (typically 4, or 2 for split bars).',
          },
        },
        required: ['chord', 'beats'],
      },
    },
  },
  required: ['title', 'key', 'mode', 'bpm', 'suggestedCapo', 'style', 'summary', 'bars'],
} as const;

async function fetchYouTubeOEmbed(
  videoId: string
): Promise<{ title: string; author: string } | null> {
  const watchUrl = getYouTubeWatchUrl(videoId);
  if (!watchUrl) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    // Fixed allowlisted YouTube oEmbed endpoint built strictly from validated 11-char videoId
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown; author_name?: unknown };
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 140) : '';
    const author = typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 80) : '';
    if (!title) return null;
    return { title, author };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function parseJsonObject(raw: string): RawAiPayload | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as RawAiPayload;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawAiPayload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeKeyRoot(rawKey: unknown): number {
  if (typeof rawKey !== 'string') return 0;
  const cleaned = rawKey.trim().replace(/\s*(major|minor|maj|min|m)$/i, '');
  const parsed = parseChordSymbol(cleaned);
  return parsed ? parsed.root : 0;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured on the server.' },
        { status: 500 }
      );
    }

    const body = (await req.json()) as RequestBody;
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json(
        { error: 'Paste a YouTube video link to analyze its chords.' },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      return NextResponse.json(
        {
          error:
            'That does not look like a valid YouTube video URL. Try a youtube.com/watch?v=..., youtu.be/..., or music.youtube.com link.',
        },
        { status: 400 }
      );
    }

    const watchUrl = getYouTubeWatchUrl(videoId);
    const oembed = await fetchYouTubeOEmbed(videoId);

    const metadataLines = oembed
      ? [
          `YouTube Video Title: "${oembed.title}"`,
          oembed.author ? `Channel / Artist: "${oembed.author}"` : '',
          `Canonical URL: ${watchUrl}`,
        ]
      : [`Canonical URL: ${watchUrl}`, `Video ID: ${videoId}`];

    const prompt = [
      'Identify the song in this YouTube video and provide its concert-pitch chord progression, key, tempo (BPM), and best guitar capo position:',
      ...metadataLines,
      'Requirements:',
      '- Use Google Search if needed to verify the real song key, tempo (BPM), and chords.',
      '- Return strictly a JSON object matching this shape: { "title", "key", "mode" ("major"|"minor"), "bpm", "suggestedCapo" (0-9), "style" ("acoustic"|"ballad"|"keys"|"soul"|"blues"|"ambient"), "summary", "bars": [{ "section", "chord", "beats" }] }.',
      '- Provide 8 to 20 ordered bars covering the main sections (e.g., Verse, Pre, Chorus) so the progression plays smoothly and shows the full song harmony.',
      '- Use clean concert-pitch chord symbols without slash bass notes (e.g., C, Am, Fmaj7, G7, Dm, Bb, Ebmaj7, F#m, Gsus4).',
      '- If the exact track is an obscure recording, derive the most accurate matching key, tempo, and musical chord sequence for its title/style.',
    ]
      .filter(Boolean)
      .join('\n');

    let rawOutput = '';
    let usedSearch = false;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an expert music transcriber, guitarist, and pianist. Return only valid JSON with accurate concert-pitch chord progressions, key, tempo, and capo guidance.',
        input: prompt,
        tools: [{ type: 'google_search' }],
        store: false,
      });
      rawOutput = interaction.output_text?.trim() ?? '';
      usedSearch = true;
    } catch {
      rawOutput = '';
    }

    let parsed = rawOutput ? parseJsonObject(rawOutput) : null;

    // Fallback to structured JSON schema without search tool if search output wasn't valid JSON
    if (!parsed || !Array.isArray(parsed.bars) || parsed.bars.length === 0) {
      usedSearch = false;
      const fallbackInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an expert music transcriber, guitarist, and pianist. Provide accurate concert-pitch chord progressions, key, tempo, and capo guidance.',
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });
      const fallbackRaw = fallbackInteraction.output_text?.trim() ?? '';
      parsed = parseJsonObject(fallbackRaw);
    }

    if (!parsed) {
      return NextResponse.json(
        { error: 'Unable to parse chord data for this YouTube video. Try another link.' },
        { status: 502 }
      );
    }

    const rawBars = Array.isArray(parsed.bars) ? (parsed.bars as RawAiBar[]) : [];
    const validBars: YouTubeChordBar[] = [];

    for (const bar of rawBars.slice(0, 32)) {
      if (!bar || typeof bar.chord !== 'string') continue;
      const rawSymbol = bar.chord.trim().slice(0, 16);
      const baseSymbol = rawSymbol.split('/')[0]?.trim() ?? rawSymbol;
      const parsedChord = parseChordSymbol(baseSymbol);
      if (!parsedChord) continue;
      const beatsRaw = Number(bar.beats);
      const beats = Number.isFinite(beatsRaw)
        ? Math.max(1, Math.min(16, Math.round(beatsRaw)))
        : 4;
      const section =
        typeof bar.section === 'string' && bar.section.trim().length > 0
          ? bar.section.trim().slice(0, 20)
          : undefined;
      validBars.push({
        section,
        symbol: baseSymbol,
        root: parsedChord.root,
        quality: parsedChord.quality,
        beats,
      });
    }

    if (validBars.length === 0) {
      return NextResponse.json(
        {
          error:
            'Could not detect playable chords for this YouTube video. Try pasting a song link or recording its audio directly.',
        },
        { status: 422 }
      );
    }

    const bpmRaw = Number(parsed.bpm);
    const bpm = Number.isFinite(bpmRaw) ? Math.max(45, Math.min(220, Math.round(bpmRaw))) : 100;

    const capoRaw = Number(parsed.suggestedCapo);
    const suggestedCapo = Number.isFinite(capoRaw)
      ? Math.max(0, Math.min(9, Math.round(capoRaw)))
      : 0;

    const keyMode: 'major' | 'minor' = parsed.mode === 'minor' ? 'minor' : 'major';
    const keyRoot = sanitizeKeyRoot(parsed.key);

    const styleCandidate =
      typeof parsed.style === 'string' ? (parsed.style.trim().toLowerCase() as YouTubeSynthStyle) : 'acoustic';
    const style: YouTubeSynthStyle = VALID_STYLES.has(styleCandidate) ? styleCandidate : 'acoustic';

    const cleanTitle =
      oembed?.title ||
      (typeof parsed.title === 'string' && parsed.title.trim().length > 0
        ? parsed.title.trim().slice(0, 120)
        : `YouTube Video (${videoId})`);

    const author = oembed?.author || 'YouTube';
    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
        ? parsed.summary.trim().slice(0, 220)
        : 'Estimated chord progression synced to a synthesized practice backing track.';

    const payload: YouTubeChordAnalysisResponse = {
      videoId,
      title: cleanTitle,
      author,
      watchUrl,
      keyRoot,
      keyMode,
      bpm,
      suggestedCapo,
      style,
      summary,
      sourceLabel: usedSearch ? 'Web-verified chord chart + guide audio' : 'AI harmonic estimate + guide audio',
      bars: validBars,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to analyze YouTube URL right now.';
    console.error('YouTube analysis error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
