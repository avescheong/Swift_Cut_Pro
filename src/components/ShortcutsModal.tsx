import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { WINDOWS_SHORTCUTS } from '../data/presets';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[460px] bg-[#14171D] border border-[#2A303E] rounded-lg overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[#262B36] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <h2 id="shortcuts-modal-title" className="font-display text-[14px] font-semibold text-[#F1F5F9]">
              Windows Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="p-1 rounded text-[#848EA3] hover:text-white hover:bg-[#1E2431] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 divide-y divide-[#202530] max-h-[65vh] overflow-y-auto">
          {WINDOWS_SHORTCUTS.map((item) => (
            <div key={item.keys} className="py-2 flex items-center justify-between gap-4 text-[12px]">
              <span className="text-[#CBD5E1]">{item.action}</span>
              <kbd className="px-2 py-0.5 bg-[#0D0F13] border border-[#2A303E] rounded font-mono-tabular text-[11px] text-[#93C5FD] whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-[#262B36] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-[12px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
