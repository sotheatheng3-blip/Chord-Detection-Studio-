'use client';

import { Upload } from 'lucide-react';
import ChordVolumeControl from './ChordVolumeControl';

export type WorkspaceTab = 'studio' | 'overview' | 'audio-import';

interface StudioHeaderProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onImportClick: () => void;
  volume: number;
  soundMuted: boolean;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
}

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'overview', label: 'Overview' },
  { id: 'audio-import', label: 'Audio Import' },
];

export default function StudioHeader({
  activeTab,
  onTabChange,
  onImportClick,
  volume,
  soundMuted,
  onChangeVolume,
  onToggleMute,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#2a2e37] bg-[#111214]/94 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-5 sm:gap-8 sm:px-8">
        <button
          type="button"
          onClick={() => onTabChange('studio')}
          className="font-display text-xl font-semibold tracking-tight text-[#f1f2f5] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#e5a13d] transition-colors"
        >
          Fret &amp; Ivory
        </button>

        {/* Compact Top Workspace Tabs */}
        <nav
          aria-label="Workspace views"
          className="flex items-center gap-1 rounded-lg border border-[#2a2e37] bg-[#181a1f] p-1"
        >
          {WORKSPACE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer sm:px-4 sm:text-sm ${
                  active
                    ? 'bg-[#2a2e37] text-[#e5a13d]'
                    : 'text-[#a0a6b3] hover:text-[#f1f2f5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <ChordVolumeControl
            volume={volume}
            muted={soundMuted}
            onChangeVolume={onChangeVolume}
            onToggleMute={onToggleMute}
            compact
            showSlider={false}
            label="Chord Sound"
          />
          <button
            type="button"
            onClick={onImportClick}
            className="inline-flex items-center gap-2 rounded-lg bg-[#e5a13d] px-4 py-2 text-xs font-semibold text-[#111214] transition-colors duration-150 hover:bg-[#f0b254] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Audio</span>
          </button>
        </div>
      </div>
    </header>
  );
}
