import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';

interface RequestBody {
  keyName?: string;
  mode?: string;
  bpm?: number;
  chords?: string[];
  context?: string;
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
    const keyName = typeof body.keyName === 'string' ? body.keyName.slice(0, 12) : 'C';
    const mode = body.mode === 'minor' ? 'minor' : 'major';
    const bpm = Number.isFinite(body.bpm) ? Math.max(40, Math.min(240, Math.round(Number(body.bpm)))) : 100;
    const chords = Array.isArray(body.chords)
      ? body.chords.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 24)
      : [];

    if (chords.length === 0) {
      return NextResponse.json(
        { error: 'Provide at least one chord to analyze.' },
        { status: 400 }
      );
    }

    const contextNote =
      typeof body.context === 'string' && body.context.trim().length > 0
        ? `User goal / context: ${body.context.trim().slice(0, 180)}.`
        : '';

    const prompt = [
      `Analyze this chord progression in ${keyName} ${mode} at ${bpm} BPM: ${chords.join(' - ')}.`,
      contextNote,
      'Suggest 3 practical, musical matching or reharmonized chord progressions that pair smoothly with it (for example: an acoustic/open-voicing variation, a richer jazz/neo-soul extended version, and a complementary bridge/chorus progression).',
      'Use standard chord symbols playable on guitar and piano (such as C, Am7, Fmaj7, G7, Dm9, Em7, Gsus4, Cadd9). Avoid exotic notation.',
    ]
      .filter(Boolean)
      .join(' ');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a session guitarist, pianist, and music arranger. Give crisp, musically accurate harmonic advice with zero fluff.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            harmonicSummary: {
              type: 'string',
              description: 'One concise sentence explaining the mood and harmonic movement of the original progression.',
            },
            capoTip: {
              type: 'string',
              description: 'One short practical guitar capo or voicing suggestion.',
            },
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Short descriptive name (2-4 words).' },
                  style: { type: 'string', description: 'Role or genre label (e.g., Bridge Variation, Neo-Soul Voicings, Open Acoustic).' },
                  chords: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '4 to 6 standard chord symbols.',
                  },
                  whyItWorks: {
                    type: 'string',
                    description: 'One clear sentence explaining the voice-leading or emotional effect.',
                  },
                },
                required: ['title', 'style', 'chords', 'whyItWorks'],
              },
            },
          },
          required: ['harmonicSummary', 'capoTip', 'suggestions'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return NextResponse.json(
        { error: 'Empty response received from harmonic analysis service.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(raw);
    return NextResponse.json(parsed);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to analyze chord progression right now.';
    console.error('Progression analysis error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
