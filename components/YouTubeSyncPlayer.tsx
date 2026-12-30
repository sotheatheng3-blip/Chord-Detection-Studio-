'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Music2,
  RotateCcw,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import {
  ChordQualityId,
  GuitarTuning,
  NotePreference,
  getChordName,
  getGuitarVoicings,
  isOpenFriendlyShape,
} from '@/lib/musicTheory';
import { formatTime } from '@/lib/audioAnalyzer';
import { getYouTubeEmbedUrl, getYouTubeWatchUrl } from '@/lib/youtube';
import { buildChordDisplayInfo } from '@/lib/chordSheetExport';
import { MiniGuitarBoxSvg, MiniPianoSvg } from './ChordOverview';
import ChordVolumeControl from './ChordVolumeControl';

interface YTPlayerInstance {
  destroy: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace | null> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace | null>((resolve) => {
    const existing = document.getElementById('youtube-iframe-api-script');
    const prevCallback = window.onYouTubeIframeAPIReady;

    const timeout = window.setTimeout(() => {
      resolve(window.YT?.Player ? window.YT : null);
    }, 6000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (typeof prevCallback === 'function') {
        try {
          prevCallback();
        } catch {
          // Ignore prior listener errors
        }
      }
      resolve(window.YT?.Player ? window.YT : null);
    };

    if (!existing) {
      const script = document.createElement('script');
      script.id = 'youtube-iframe-api-script';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface SyncedChordSegmentView {
  id: string;
  startTime: number;
  endTime: number;
  root: number;
  quality: ChordQualityId;
  effQuality: ChordQualityId;
  wasSimplified: boolean;
  section?: string;
}

interface YouTubeSyncPlayerProps {
  videoId: string;
  title: string;
  author: string;
  summary: string;
  sourceLabel: string;
  suggestedCapo: number;
  activeCapo: number;
  tuning: GuitarTuning;
  notePref: NotePreference;
  overviewInstrument: 'both' | 'guitar' | 'piano' | 'names';
  segments: SyncedChordSegmentView[];
  chartDuration: number;
  activeSegIdx: number;
  showVideo: boolean;
  onToggleShowVideo: () => void;
  onApplyCapo: (capo: number) => void;
  onVideoPlayingChange: (playing: boolean) => void;
  onSyncTime: (chartTimeSec: number, rawVideoSec: number, videoDuration: number) => void;
  seekRequest?: { timeSec: number; nonce: number } | null;
  volume: number;
  soundMuted: boolean;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  chimeWithVideo: boolean;
  onToggleChimeWithVideo: () => void;
}

export default function YouTubeSyncPlayer({
  videoId,
  title,
  author,
  summary,
  sourceLabel,
  suggestedCapo,
  activeCapo,
  tuning,
  notePref,
  overviewInstrument,
  segments,
  chartDuration,
  activeSegIdx,
  showVideo,
  onToggleShowVideo,
  onApplyCapo,
  onVideoPlayingChange,
  onSyncTime,
  seekRequest,
  volume,
  soundMuted,
  onChangeVolume,
  onToggleMute,
  chimeWithVideo,
  onToggleChimeWithVideo,
}: YouTubeSyncPlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const pollRef = useRef<number | null>(null);

  const [apiFailed, setApiFailed] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [syncOffset, setSyncOffset] = useState(0);
  const [loopChart, setLoopChart] = useState(true);

  const syncOffsetRef = useRef(syncOffset);
  const loopChartRef = useRef(loopChart);
  const chartDurationRef = useRef(chartDuration);
  const onSyncTimeRef = useRef(onSyncTime);
  const onVideoPlayingChangeRef = useRef(onVideoPlayingChange);

  useEffect(() => {
    syncOffsetRef.current = syncOffset;
  }, [syncOffset]);

  useEffect(() => {
    loopChartRef.current = loopChart;
  }, [loopChart]);

  useEffect(() => {
    chartDurationRef.current = chartDuration;
  }, [chartDuration]);

  useEffect(() => {
    onSyncTimeRef.current = onSyncTime;
  }, [onSyncTime]);

  useEffect(() => {
    onVideoPlayingChangeRef.current = onVideoPlayingChange;
  }, [onVideoPlayingChange]);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    if (!showVideo) {
      stopPolling();
      queueMicrotask(() => {
        setVideoPlaying(false);
      });
      onVideoPlayingChangeRef.current(false);
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setApiFailed(false);
    });

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !hostRef.current) return;
      if (!YT?.Player) {
        setApiFailed(true);
        return;
      }

      // Clear previous container contents so YT Player mounts cleanly
      hostRef.current.innerHTML = '';
      const mountEl = document.createElement('div');
      hostRef.current.appendChild(mountEl);

      const syncTick = () => {
        const p = playerRef.current;
        if (!p) return;
        try {
          const rawTime = Math.max(0, p.getCurrentTime() || 0);
          const dur = Math.max(0, p.getDuration() || 0);
          setVideoTime(rawTime);
          if (dur > 0) setVideoDuration(dur);

          const cDur = chartDurationRef.current;
          if (cDur > 0.2) {
            const shifted = Math.max(0, rawTime + syncOffsetRef.current);
            const chartTime = loopChartRef.current
              ? shifted % cDur
              : Math.min(cDur - 0.01, shifted);
            onSyncTimeRef.current(chartTime, rawTime, dur);
          }
        } catch {
          // Player may be tearing down
        }
      };

      const player = new YT.Player(mountEl, {
        videoId,
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            try {
              const dur = ev.target.getDuration() || 0;
              if (dur > 0) setVideoDuration(dur);
            } catch {
              // Ignore
            }
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            const playingState = YT.PlayerState?.PLAYING ?? 1;
            const isNowPlaying = ev.data === playingState;
            setVideoPlaying(isNowPlaying);
            onVideoPlayingChangeRef.current(isNowPlaying);

            stopPolling();
            if (isNowPlaying) {
              syncTick();
              pollRef.current = window.setInterval(syncTick, 120);
            } else {
              syncTick();
            }
          },
          onError: () => {
            if (!cancelled) setApiFailed(true);
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      stopPolling();
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
      }
    };
  }, [videoId, showVideo]);

  // Honor external seek requests (e.g., clicking a chord card/bar) while video player is active
  useEffect(() => {
    if (!seekRequest || !playerRef.current) return;
    try {
      const target = Math.max(0, seekRequest.timeSec - syncOffsetRef.current);
      playerRef.current.seekTo(target, true);
      queueMicrotask(() => setVideoTime(target));
    } catch {
      // Ignore if player not ready
    }
  }, [seekRequest]);

  const currentIdx = activeSegIdx >= 0 && activeSegIdx < segments.length ? activeSegIdx : 0;
  const currentSeg = segments[currentIdx] ?? null;
  const nextSeg = segments.length > 1 ? segments[(currentIdx + 1) % segments.length] : null;

  const currentInfo = currentSeg
    ? buildChordDisplayInfo(
        currentSeg.root,
        currentSeg.effQuality,
        currentSeg.quality,
        activeCapo,
        overviewInstrument,
        notePref
      )
    : null;

  const nextInfo = nextSeg
    ? buildChordDisplayInfo(
        nextSeg.root,
        nextSeg.effQuality,
        nextSeg.quality,
        activeCapo,
        overviewInstrument,
        notePref
      )
    : null;

  const currentVoicing = currentSeg
    ? getGuitarVoicings(currentSeg.root, currentSeg.effQuality, tuning, activeCapo)[0]
    : undefined;
  const isOpen = isOpenFriendlyShape(currentVoicing);

  const safeChartTime =
    chartDuration > 0.2
      ? loopChart
        ? Math.max(0, videoTime + syncOffset) % chartDuration
        : Math.min(chartDuration, Math.max(0, videoTime + syncOffset))
      : 0;
  const barProgress =
    currentSeg && currentSeg.endTime > currentSeg.startTime
      ? Math.max(
          0,
          Math.min(1, (safeChartTime - currentSeg.startTime) / (currentSeg.endTime - currentSeg.startTime))
        )
      : 0;

  return (
    <div className="rounded-lg border border-[#2a2e37] bg-[#121418] p-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#8a92a1]">
            <span className="inline-flex items-center gap-1 font-medium text-[#e57373]">
              <Youtube className="h-3.5 w-3.5" aria-hidden="true" />
              <span>YouTube Sync Preview</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{author}</span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel}</span>
            {videoPlaying && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono text-[#49b07e]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#49b07e]" />
                  <span>SYNCED</span>
                </span>
              </>
            )}
          </div>
          {summary && <p className="mt-1 text-xs text-[#a0a6b3]">{summary}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {suggestedCapo > 0 && suggestedCapo !== activeCapo && (
            <button
              type="button"
              onClick={() => onApplyCapo(suggestedCapo)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#393f4b] bg-[#20232a] px-2.5 text-xs font-medium text-[#f1f2f5] hover:border-[#e5a13d] hover:text-[#e5a13d] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Apply Capo {suggestedCapo}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleShowVideo}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#181a1f] px-2.5 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Youtube className="h-3.5 w-3.5" />
            <span>{showVideo ? 'Hide Video' : 'Show Video'}</span>
          </button>
          <a
            href={getYouTubeWatchUrl(videoId)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2a2e37] bg-[#181a1f] px-2.5 text-xs font-medium text-[#a0a6b3] hover:text-[#f1f2f5] whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open on YouTube</span>
          </a>
        </div>
      </div>

      {/* Video Player + Live Synced Chord HUD */}
      {showVideo && (
        <div className="mt-3.5 grid gap-4 lg:grid-cols-[360px_1fr]">
          {/* Video Embed */}
          <div className="flex flex-col gap-2">
            <div className="aspect-video w-full overflow-hidden rounded-md border border-[#2a2e37] bg-black">
              {apiFailed ? (
                <iframe
                  src={getYouTubeEmbedUrl(videoId)}
                  title={title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <div ref={hostRef} className="h-full w-full [&>iframe]:h-full [&>iframe]:w-full" />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#6f7685] font-mono tabular-nums">
              <span className="truncate pr-2 text-[#a0a6b3] font-sans font-medium">{title}</span>
              <span className="shrink-0">
                {formatTime(videoTime)}
                {videoDuration > 0 ? ` / ${formatTime(videoDuration)}` : ''}
              </span>
            </div>
          </div>

          {/* Live Synced Chord Detection Panel */}
          <div className="flex flex-col justify-between rounded-md border border-[#2a2e37] bg-[#181a1f] p-4">
            {currentSeg && currentInfo ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  {/* Active Chord Readout */}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6f7685]">
                      <span className="font-mono uppercase tracking-wider text-[#8a92a1]">
                        {videoPlaying ? 'Now Playing' : 'Ready to Sync'}
                      </span>
                      {currentSeg.section && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#98c1f5]">{currentSeg.section}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={isOpen ? 'text-[#49b07e]' : 'text-[#8a92a1]'}>
                        {isOpen ? 'Open' : 'Barre'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Bar {currentIdx + 1}/{segments.length}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                      <span className="font-display text-4xl font-semibold tracking-tight text-[#e5a13d] leading-none">
                        {currentInfo.displayName}
                      </span>
                      {currentInfo.originalName && (
                        <span className="font-mono text-sm text-[#6f7685] line-through">
                          {currentInfo.originalName}
                        </span>
                      )}
                      {currentInfo.secondaryLabel && (
                        <span className="font-mono text-xs text-[#98c1f5]">
                          {currentInfo.secondaryLabel}
                        </span>
                      )}
                    </div>

                    {nextInfo && (
                      <p className="mt-2 text-xs text-[#6f7685]">
                        Up next:{' '}
                        <span className="font-display font-semibold text-[#f1f2f5]">
                          {nextInfo.displayName}
                        </span>
                        {nextSeg?.section && nextSeg.section !== currentSeg.section
                          ? ` (${nextSeg.section})`
                          : ''}
                      </p>
                    )}
                  </div>

                  {/* Live Voicing Mini Diagrams */}
                  {overviewInstrument !== 'names' && (
                    <div className="flex items-center gap-3">
                      {(overviewInstrument === 'both' || overviewInstrument === 'guitar') && (
                        <MiniGuitarBoxSvg
                          root={currentSeg.root}
                          quality={currentSeg.effQuality}
                          tuning={tuning}
                          capo={activeCapo}
                          label={currentInfo.displayName}
                          className="h-[88px] w-[82px] shrink-0 select-none"
                        />
                      )}
                      {(overviewInstrument === 'both' || overviewInstrument === 'piano') && (
                        <div className="flex flex-col items-end gap-1.5">
                          <MiniPianoSvg
                            root={currentSeg.root}
                            quality={currentSeg.effQuality}
                            className="h-[44px] w-[124px] shrink-0 select-none"
                          />
                          <span className="font-mono text-[10.5px] text-[#a0a6b3] tabular-nums">
                            {currentInfo.notes.join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Bar Progress Line */}
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#111214]">
                    <div
                      className="h-full rounded-full bg-[#e5a13d] transition-all duration-100"
                      style={{ width: `${Math.round(barProgress * 100)}%` }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-[#6f7685]">
                No chord segments detected yet. Press play on the video to sync.
              </p>
            )}

            {/* Sync Offset + Chime + Chord Sound Volume Bar */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#22262e] pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {/* Sync Offset Nudge */}
                <div className="inline-flex h-8 items-center rounded-md border border-[#2a2e37] bg-[#111214] px-1">
                  <span className="px-1.5 text-[#6f7685]">Sync</span>
                  <button
                    type="button"
                    onClick={() => setSyncOffset((s) => Math.round((s - 0.5) * 10) / 10)}
                    className="h-6 rounded px-1.5 font-mono text-[#a0a6b3] hover:bg-[#20232a] hover:text-[#f1f2f5] cursor-pointer"
                    title="Shift chords earlier by 0.5s"
                  >
                    −0.5s
                  </button>
                  <span className="min-w-[38px] text-center font-mono text-[#f1f2f5] tabular-nums">
                    {syncOffset > 0 ? `+${syncOffset.toFixed(1)}s` : `${syncOffset.toFixed(1)}s`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSyncOffset((s) => Math.round((s + 0.5) * 10) / 10)}
                    className="h-6 rounded px-1.5 font-mono text-[#a0a6b3] hover:bg-[#20232a] hover:text-[#f1f2f5] cursor-pointer"
                    title="Shift chords later by 0.5s"
                  >
                    +0.5s
                  </button>
                  {syncOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => setSyncOffset(0)}
                      aria-label="Reset sync offset"
                      title="Reset sync offset"
                      className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded text-[#6f7685] hover:text-[#f1f2f5] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Loop Chart Toggle */}
                <button
                  type="button"
                  onClick={() => setLoopChart((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    loopChart
                      ? 'border-[#e5a13d]/60 bg-[#e5a13d]/10 text-[#e5a13d]'
                      : 'border-[#2a2e37] bg-[#111214] text-[#6f7685] hover:text-[#f1f2f5]'
                  }`}
                  title="Repeat the chord sequence throughout the full YouTube song"
                >
                  <span>Loop Chart</span>
                </button>

                {/* Chime Chord Sound with Video Toggle */}
                <button
                  type="button"
                  onClick={onToggleChimeWithVideo}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    chimeWithVideo && !soundMuted
                      ? 'border-[#5f97de] bg-[#5f97de]/15 text-[#98c1f5]'
                      : 'border-[#2a2e37] bg-[#111214] text-[#8a92a1] hover:text-[#f1f2f5]'
                  }`}
                  title="Play synthesized chord sound automatically on each video chord change"
                >
                  {chimeWithVideo && !soundMuted ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : chimeWithVideo && soundMuted ? (
                    <VolumeX className="h-3.5 w-3.5 text-[#e57373]" aria-hidden="true" />
                  ) : (
                    <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Chime</span>
                </button>
              </div>

              {/* Dedicated Chord Sound Volume Up/Down & On/Off */}
              <ChordVolumeControl
                volume={volume}
                muted={soundMuted}
                onChangeVolume={onChangeVolume}
                onToggleMute={onToggleMute}
                compact
                label="Chord Sound"
              />
            </div>

            {currentSeg && (
              <p className="mt-2 text-[10.5px] text-[#6f7685]">
                Press play on the YouTube video to sync chord detection live. Adjust{' '}
                <strong className="font-medium text-[#a0a6b3]">Sync</strong> if the song has an
                intro, or click{' '}
                <strong className="font-medium text-[#a0a6b3]">Chime</strong> +{' '}
                <strong className="font-medium text-[#a0a6b3]">Chord Sound</strong> to hear each{' '}
                {getChordName(currentSeg.root, currentSeg.effQuality, notePref)} change.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
