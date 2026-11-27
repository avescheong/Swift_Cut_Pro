import React, { useMemo, useRef, useState } from 'react';
import {
  Film,
  Music,
  Plus,
  Search,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import type {
  LeftPanelTab,
  MediaAsset,
  TimelineClip,
  TitlePresetItem,
  TransitionPreset,
} from '../types/editor';
import { TITLE_PRESETS, TRANSITION_PRESETS } from '../data/presets';
import { formatCompactDuration } from '../utils/timelineEngine';
import { getProceduralThumbnail } from '../utils/sceneRenderer';

interface LeftDockProps {
  activeTab: LeftPanelTab;
  onTabChange: (tab: LeftPanelTab) => void;
  assets: MediaAsset[];
  selectedClip: TimelineClip | null;
  onImportFiles: (files: FileList | File[]) => void;
  onAddAssetToTimeline: (asset: MediaAsset) => void;
  onAddTitleToTimeline: (preset: TitlePresetItem) => void;
  onApplyTransitionToSelected: (preset: TransitionPreset, edge: 'in' | 'out') => void;
}

export const LeftDock: React.FC<LeftDockProps> = ({
  activeTab,
  onTabChange,
  assets,
  selectedClip,
  onImportFiles,
  onAddAssetToTimeline,
  onAddTitleToTimeline,
  onApplyTransitionToSelected,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [transitionCategory, setTransitionCategory] = useState<string>('All');
  const [isDragOverUpload, setIsDragOverUpload] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const videoAndImageAssets = useMemo(() => {
    return assets.filter(
      (a) =>
        (a.kind === 'video' || a.kind === 'image') &&
        (!normalizedQuery || a.name.toLowerCase().includes(normalizedQuery))
    );
  }, [assets, normalizedQuery]);

  const audioAssets = useMemo(() => {
    return assets.filter(
      (a) =>
        a.kind === 'audio' &&
        (!normalizedQuery || a.name.toLowerCase().includes(normalizedQuery))
    );
  }, [assets, normalizedQuery]);

  const filteredTransitions = useMemo(() => {
    return TRANSITION_PRESETS.filter((tr) => {
      const catMatch = transitionCategory === 'All' || tr.category === transitionCategory;
      const textMatch =
        !normalizedQuery ||
        tr.name.toLowerCase().includes(normalizedQuery) ||
        tr.description.toLowerCase().includes(normalizedQuery);
      return catMatch && textMatch;
    });
  }, [transitionCategory, normalizedQuery]);

  const filteredTitles = useMemo(() => {
    return TITLE_PRESETS.filter(
      (t) =>
        !normalizedQuery ||
        t.name.toLowerCase().includes(normalizedQuery) ||
        t.description.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverUpload(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  const tabs: { id: LeftPanelTab; label: string; icon: React.ReactNode }[] = [
    { id: 'media', label: 'Media', icon: <Film className="w-3.5 h-3.5" aria-hidden="true" /> },
    { id: 'transitions', label: 'Transitions', icon: <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> },
    { id: 'titles', label: 'Titles', icon: <Type className="w-3.5 h-3.5" aria-hidden="true" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-3.5 h-3.5" aria-hidden="true" /> },
  ];

  return (
    <aside
      aria-label="Asset and Effects Library"
      className="w-[300px] shrink-0 bg-[#14171D] border-r border-[#262B36] flex flex-col min-h-0"
    >
      {/* Segmented Panel Tabs */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="grid grid-cols-4 border-b border-[#262B36] bg-[#11141A] shrink-0"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6] ${
                isActive
                  ? 'text-[#F1F5F9] border-[#3B82F6] bg-[#14171D]'
                  : 'text-[#8B95A7] border-transparent hover:text-[#CBD5E1]'
              }`}
            >
              {tab.icon}
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="p-3 border-b border-[#262B36] shrink-0">
        <label className="relative flex items-center">
          <span className="sr-only">Filter library items</span>
          <Search className="w-3.5 h-3.5 text-[#7A8499] absolute left-2.5 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeTab}...`}
            className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] placeholder:text-[#647087] focus:outline-none focus:border-[#3B82F6]"
          />
        </label>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {activeTab === 'media' && (
          <>
            {/* Drag-and-Drop Media Import Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverUpload(true);
              }}
              onDragLeave={() => setIsDragOverUpload(false)}
              onDrop={handleFileDrop}
              className={`rounded-md border border-dashed p-3 text-center transition-colors ${
                isDragOverUpload
                  ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                  : 'border-[#2E3545] bg-[#101318] hover:border-[#475569]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,image/*,audio/*,.mov,.mp4,.mkv,.webm"
                className="sr-only"
                aria-label="Import media files from computer"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
              >
                <Upload className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
                <span className="text-[12px] font-medium text-[#E2E8F0]">
                  Import Media or Drop Files
                </span>
                <span className="text-[11px] text-[#7A8499]">
                  MP4 · MOV · PNG · JPG · WAV (4K Ready)
                </span>
              </button>
            </div>

            {videoAndImageAssets.length === 0 ? (
              <div className="py-8 text-center text-[12px] text-[#7A8499]">
                No media clips match your search.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {videoAndImageAssets.map((asset) => {
                  const thumb =
                    asset.thumbnailDataUrl ||
                    (asset.proceduralScene ? getProceduralThumbnail(asset.proceduralScene) : '');
                  return (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-framecut-asset',
                          JSON.stringify({ type: 'asset', assetId: asset.id })
                        );
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      className="group rounded bg-[#101318] border border-[#232834] hover:border-[#3B82F6]/70 overflow-hidden transition-colors cursor-grab active:cursor-grabbing"
                    >
                      <div className="relative aspect-video bg-[#0A0C10] overflow-hidden">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={asset.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#141821] text-[#647087] text-[11px]">
                            {asset.kind.toUpperCase()}
                          </div>
                        )}
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-mono-tabular bg-black/75 text-[#E2E8F0] rounded">
                          {formatCompactDuration(asset.duration)}
                        </span>
                      </div>
                      <div className="p-2 flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div
                            title={asset.name}
                            className="text-[11px] font-medium text-[#E2E8F0] truncate"
                          >
                            {asset.name}
                          </div>
                          <div className="text-[10px] text-[#7E889C] font-mono-tabular truncate mt-0.5">
                            {asset.width >= 3840 ? '4K' : `${asset.height}p`} · {asset.fps}fps
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddAssetToTimeline(asset)}
                          aria-label={`Add ${asset.name} to timeline`}
                          title="Add to timeline"
                          className="w-6 h-6 shrink-0 rounded bg-[#1D222D] hover:bg-[#3B82F6] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === 'transitions' && (
          <>
            <div className="flex items-center gap-1 p-1 bg-[#0D0F13] rounded border border-[#232834]">
              {['All', 'Dissolve', 'Wipe', 'Motion', 'Stylized'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTransitionCategory(cat)}
                  className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    transitionCategory === cat
                      ? 'bg-[#222835] text-[#F1F5F9]'
                      : 'text-[#848EA3] hover:text-[#CBD5E1]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <p className="text-[11px] text-[#848EA3] leading-relaxed">
              Drag any transition onto a video clip on the timeline, or apply directly to the selected clip below.
            </p>

            <div className="space-y-2">
              {filteredTransitions.map((preset) => (
                <div
                  key={preset.type}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/x-framecut-transition',
                      JSON.stringify({ type: 'transition', preset })
                    );
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="p-2.5 rounded bg-[#101318] border border-[#232834] hover:border-[#F59E0B]/60 transition-colors cursor-grab active:cursor-grabbing"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#E6E9F0]">{preset.name}</span>
                    <span className="text-[11px] font-mono-tabular text-[#848EA3]">
                      {preset.category} · {preset.defaultDuration.toFixed(1)}s
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7E889C] mt-1">{preset.description}</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!selectedClip || selectedClip.kind === 'audio'}
                      onClick={() => onApplyTransitionToSelected(preset, 'in')}
                      aria-label={`Apply ${preset.name} to clip In`}
                      className="flex-1 py-1 px-2 text-[11px] font-medium rounded bg-[#1B202B] hover:bg-[#273042] text-[#CBD5E1] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Apply In
                    </button>
                    <button
                      type="button"
                      disabled={!selectedClip || selectedClip.kind === 'audio'}
                      onClick={() => onApplyTransitionToSelected(preset, 'out')}
                      aria-label={`Apply ${preset.name} to clip Out`}
                      className="flex-1 py-1 px-2 text-[11px] font-medium rounded bg-[#1B202B] hover:bg-[#273042] text-[#CBD5E1] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Apply Out
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'titles' && (
          <div className="space-y-2">
            <p className="text-[11px] text-[#848EA3] leading-relaxed">
              Add clean broadcast titles to track V2 or V3 and edit typography in the Inspector.
            </p>
            {filteredTitles.map((preset) => (
              <div
                key={preset.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-framecut-title',
                    JSON.stringify({ type: 'title', preset })
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className="p-2.5 rounded bg-[#101318] border border-[#232834] hover:border-[#A855F7]/60 transition-colors cursor-grab active:cursor-grabbing"
              >
                <div className="h-14 rounded bg-[#090B10] border border-[#1E2330] flex flex-col justify-center px-3 mb-2">
                  <span className="font-display text-[12px] font-bold tracking-wide text-white truncate">
                    {preset.config.heading}
                  </span>
                  <span className="text-[10px] text-[#94A3B8] truncate">
                    {preset.config.subtitle}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-[#E6E9F0] truncate">
                      {preset.name}
                    </div>
                    <div className="text-[11px] text-[#7E889C] truncate">{preset.description}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddTitleToTimeline(preset)}
                    aria-label={`Add ${preset.name} to timeline`}
                    className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#1E2431] hover:bg-[#3B82F6] text-[#E2E8F0] hover:text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-2">
            <p className="text-[11px] text-[#848EA3] leading-relaxed">
              Drag audio beds onto tracks A1/A2 or import your own WAV/MP3 files in the Media tab.
            </p>
            {audioAssets.map((asset) => (
              <div
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-framecut-asset',
                    JSON.stringify({ type: 'asset', assetId: asset.id })
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className="p-2.5 rounded bg-[#101318] border border-[#232834] hover:border-[#10B981]/60 transition-colors cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-[#E6E9F0] truncate">
                      {asset.name}
                    </div>
                    <div className="text-[11px] text-[#7E889C] font-mono-tabular mt-0.5">
                      {asset.codecLabel} · {formatCompactDuration(asset.duration)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddAssetToTimeline(asset)}
                    aria-label={`Add ${asset.name} to timeline`}
                    className="w-7 h-7 shrink-0 rounded bg-[#1B222D] hover:bg-[#10B981] text-[#CBD5E1] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                {asset.waveform && (
                  <div className="mt-2 h-6 flex items-end gap-[2px]" aria-hidden="true">
                    {asset.waveform.slice(0, 40).map((amp, i) => (
                      <div
                        key={i}
                        className="flex-1 bg-[#10B981]/50 rounded-t-[1px]"
                        style={{ height: `${Math.max(15, Math.round(amp * 100))}%` }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
