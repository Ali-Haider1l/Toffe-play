import { Download, Loader2 } from 'lucide-react';
import type { ActiveTab } from '../types/webos';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onDownloadIpk: () => void;
  isBuilding: boolean;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'preview', label: 'TV Preview' },
  { id: 'builder', label: 'Package Builder' },
  { id: 'android', label: 'Android App' },
  { id: 'channels', label: 'Channels' },
  { id: 'guide', label: 'Install Guide' },
];

export function Header({ activeTab, onSelectTab, onDownloadIpk, isBuilding }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0E1014]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('preview')}
          className="font-display whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-white transition-opacity hover:opacity-85 cursor-pointer"
        >
          Toffee webOS
        </button>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#9BA3B4] hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#F26422]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onDownloadIpk}
            disabled={isBuilding}
            className="inline-flex items-center gap-2 rounded-md bg-[#F26422] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
          >
            {isBuilding ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Download .IPK</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-white/6 px-4 py-2.5"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active ? 'text-[#F26422]' : 'text-[#9BA3B4]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
