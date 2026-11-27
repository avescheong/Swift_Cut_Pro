import React from 'react';
import { Download } from 'lucide-react';
import type { LeftPanelTab } from '../types/editor';

interface TopBarProps {
  activeTab: LeftPanelTab;
  onSelectTab: (tab: LeftPanelTab) => void;
  onOpenProjectSettings: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenProjectSettings,
  onOpenShortcuts,
  onOpenExport,
}) => {
  return (
    <header className="h-12 px-5 bg-[#11141A] border-b border-[#262B36] flex items-center justify-between gap-8 shrink-0 select-none">
      {/* Zone 1: Single-line Brand Wordmark */}
      <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className="text-[#3B82F6] shrink-0"
        >
          <rect x="2" y="3" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.75" />
          <line x1="6.5" y1="3" x2="6.5" y2="17" stroke="currentColor" strokeWidth="1.4" />
          <line x1="13.5" y1="3" x2="13.5" y2="17" stroke="currentColor" strokeWidth="1.4" />
          <path d="M9 8L12 10L9 12V8Z" fill="currentColor" />
        </svg>
        <span className="font-display text-[15px] font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
          FrameCut Studio
        </span>
      </div>

      {/* Zone 2: 4 Clean Single-Line Navigation Links */}
      <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-7 text-[13px] font-medium">
        <button
          type="button"
          onClick={onOpenProjectSettings}
          className="text-[#9AA3B5] hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
        >
          Project
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('media')}
          className={`transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-t ${
            activeTab === 'media'
              ? 'text-[#F1F5F9] border-[#3B82F6]'
              : 'text-[#9AA3B5] border-transparent hover:text-[#F1F5F9]'
          }`}
        >
          Media
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('transitions')}
          className={`transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-t ${
            activeTab === 'transitions'
              ? 'text-[#F1F5F9] border-[#3B82F6]'
              : 'text-[#9AA3B5] border-transparent hover:text-[#F1F5F9]'
          }`}
        >
          Transitions
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="text-[#9AA3B5] hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
        >
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 px-4 py-1.5 text-[13px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] active:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export
        </button>
      </div>
    </header>
  );
};
