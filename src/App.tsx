import { useEffect, useState } from 'react';
import { AndroidStudioTab } from './components/AndroidStudioTab';
import { ChannelsManager } from './components/ChannelsManager';
import { Header } from './components/Header';
import { InstallGuide } from './components/InstallGuide';
import { PackageBuilder } from './components/PackageBuilder';
import { TvSimulator } from './components/TvSimulator';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_CHANNELS,
  DEFAULT_PROFILES,
  LG_TV_PROFILE,
  STORAGE_KEYS,
  buildDefaultEpg,
} from './data/defaults';
import type {
  ActiveTab,
  AppBackupBundle,
  CustomBranding,
  EpgProgram,
  ReminderItem,
  StreamChannel,
  UserProfile,
  WebOsAppConfig,
} from './types/webos';
import { buildWebOsIpk, buildWebOsSourceZip, triggerBinaryDownload } from './utils/ipkBuilder';
import { mergeSyncedChannels, syncFromGithubSource } from './utils/githubSync';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const PROFILE_ACCENTS = ['#F26422', '#14A39B', '#E59A1A', '#DC3B4A', '#3B82F6'];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('preview');
  const [config, setConfig] = useState<WebOsAppConfig>(() => {
    const stored = loadStored<Partial<WebOsAppConfig>>(STORAGE_KEYS.config, {});
    return {
      ...DEFAULT_APP_CONFIG,
      ...stored,
      subtitleStyle: {
        ...DEFAULT_APP_CONFIG.subtitleStyle,
        ...(stored.subtitleStyle || {}),
      },
    };
  });
  const [channels, setChannels] = useState<StreamChannel[]>(() =>
    loadStored(STORAGE_KEYS.channels, DEFAULT_CHANNELS),
  );
  const [profiles, setProfiles] = useState<UserProfile[]>(() => {
    const stored = loadStored<UserProfile[]>(STORAGE_KEYS.profiles, DEFAULT_PROFILES);
    return stored.length ? stored : DEFAULT_PROFILES;
  });
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadStored(STORAGE_KEYS.activeProfile, DEFAULT_PROFILES[0].id),
  );
  const [epg, setEpg] = useState<EpgProgram[]>(() =>
    loadStored(STORAGE_KEYS.epg, buildDefaultEpg()),
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() =>
    loadStored(STORAGE_KEYS.reminders, []),
  );
  const [branding, setBranding] = useState<CustomBranding>(() =>
    loadStored(STORAGE_KEYS.branding, {}),
  );
  const [isBuilding, setIsBuilding] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastBuildNote, setLastBuildNote] = useState<string | null>(null);
  const [previewChannelId, setPreviewChannelId] = useState<string | null>(null);

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config)); } catch { /* ignore */ }
  }, [config]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.channels, JSON.stringify(channels)); } catch { /* ignore */ }
  }, [channels]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles)); } catch { /* ignore */ }
  }, [profiles]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.activeProfile, JSON.stringify(activeProfileId)); } catch { /* ignore */ }
  }, [activeProfileId]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.epg, JSON.stringify(epg)); } catch { /* ignore */ }
  }, [epg]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(reminders)); } catch { /* ignore */ }
  }, [reminders]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEYS.branding, JSON.stringify(branding)); } catch { /* ignore */ }
  }, [branding]);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const handleGithubSync = async (
    urlOverride?: string,
    epgOverride?: string,
    silent = false,
  ): Promise<StreamChannel[] | null> => {
    const targetUrl = (urlOverride ?? config.autoRefreshM3uUrl ?? '').trim();
    if (!targetUrl) {
      if (!silent) setLastBuildNote('Enter a GitHub raw/blob URL or owner/repo/branch/file first.');
      return null;
    }
    setIsSyncing(true);
    try {
      const res = await syncFromGithubSource(
        targetUrl,
        channels,
        epgOverride ?? config.autoRefreshEpgUrl,
      );
      setChannels(res.channels);
      if (res.epg?.length) setEpg(res.epg);
      const note = `Synced ${res.updatedCount} updated, ${res.addedCount} added${res.tokenApplied ? ' (token refreshed)' : ''}.`;
      setConfig((prev) => ({
        ...prev,
        lastSyncAt: res.syncedAt,
        lastSyncNote: note,
      }));
      if (!silent) setLastBuildNote(note);
      return res.channels;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub sync failed.';
      setConfig((prev) => ({ ...prev, lastSyncNote: msg }));
      if (!silent) setLastBuildNote(msg);
      return null;
    } finally {
      setIsSyncing(false);
    }
  };

  // Automatic GitHub sync on boot + periodic interval
  useEffect(() => {
    const url = config.autoRefreshM3uUrl?.trim();
    if (!url) return;
    const id = window.setTimeout(() => {
      void handleGithubSync(url, config.autoRefreshEpgUrl, true);
    }, 800);
    let intervalId: number | undefined;
    if (config.syncIntervalMinutes > 0) {
      intervalId = window.setInterval(() => {
        void handleGithubSync(url, config.autoRefreshEpgUrl, true);
      }, config.syncIntervalMinutes * 60000);
    }
    return () => {
      window.clearTimeout(id);
      if (intervalId) window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.autoRefreshM3uUrl, config.autoRefreshEpgUrl, config.syncIntervalMinutes]);

  const updateActiveProfile = (updater: (p: UserProfile) => UserProfile) => {
    setProfiles((prev) => prev.map((p) => (p.id === activeProfile.id ? updater(p) : p)));
  };

  const handleToggleFavorite = (id: string) => {
    updateActiveProfile((p) => ({
      ...p,
      favorites: p.favorites.includes(id)
        ? p.favorites.filter((item) => item !== id)
        : [id, ...p.favorites],
    }));
  };

  const handleRecordHistory = (id: string) => {
    updateActiveProfile((p) => ({
      ...p,
      history: [id, ...p.history.filter((item) => item !== id)].slice(0, 16),
    }));
  };

  const handleSaveResume = (id: string, seconds: number) => {
    updateActiveProfile((p) => ({
      ...p,
      resumePositions: { ...p.resumePositions, [id]: seconds },
    }));
  };

  const handleMarkWatched = (id: string) => {
    updateActiveProfile((p) => ({
      ...p,
      watchedIds: p.watchedIds.includes(id) ? p.watchedIds : [...p.watchedIds, id],
      resumePositions: { ...p.resumePositions, [id]: 0 },
    }));
  };

  const handleAddRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    updateActiveProfile((p) => ({
      ...p,
      recentSearches: [clean, ...p.recentSearches.filter((s) => s !== clean)].slice(0, 6),
    }));
  };

  const handleCreateProfile = (name: string, isKids: boolean) => {
    const id = `prof-${Date.now()}`;
    const accent = PROFILE_ACCENTS[profiles.length % PROFILE_ACCENTS.length];
    const next: UserProfile = {
      id,
      name,
      isKids,
      accent,
      favorites: [],
      history: [],
      resumePositions: {},
      watchedIds: [],
      recentSearches: [],
    };
    setProfiles((prev) => [...prev, next]);
    setActiveProfileId(id);
  };

  const handleClearProfileData = (kind: 'favorites' | 'history') => {
    updateActiveProfile((p) => ({
      ...p,
      [kind]: [],
      ...(kind === 'history' ? { resumePositions: {} } : {}),
    }));
  };

  const handleUpdateChannel = (id: string, patch: Partial<StreamChannel>) => {
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleDeleteChannel = (id: string) => {
    setChannels((prev) =>
      prev.filter((c) => c.id !== id).map((c, idx) => ({ ...c, channelNumber: idx + 1 })),
    );
  };

  const handleExportFullBackup = () => {
    const bundle: AppBackupBundle = {
      schemaVersion: 4,
      exportedAt: new Date().toISOString(),
      config,
      channels,
      epg,
      profiles,
      reminders,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toffee-webos-v4-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    setLastBuildNote('Exported full v4 JSON backup bundle.');
  };

  const handleImportFullBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<AppBackupBundle> | StreamChannel[];
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((c) => c && typeof c.title === 'string' && /^https?:\/\//i.test(c.url));
        if (valid.length) setChannels(valid.map((c, idx) => ({ ...c, channelNumber: idx + 1 })));
        setLastBuildNote(`Imported ${valid.length} channels from JSON.`);
        return;
      }
      if (parsed.config) setConfig({ ...DEFAULT_APP_CONFIG, ...parsed.config });
      if (Array.isArray(parsed.channels) && parsed.channels.length) setChannels(parsed.channels);
      if (Array.isArray(parsed.epg)) setEpg(parsed.epg);
      if (Array.isArray(parsed.profiles) && parsed.profiles.length) {
        setProfiles(parsed.profiles);
        setActiveProfileId(parsed.profiles[0].id);
      }
      if (Array.isArray(parsed.reminders)) setReminders(parsed.reminders);
      setLastBuildNote(`Restored full backup (${file.name}).`);
    } catch {
      setLastBuildNote('Could not restore backup JSON file.');
    }
  };

  const handleDownloadIpk = async () => {
    setIsBuilding(true);
    setLastBuildNote(null);
    try {
      const built = await buildWebOsIpk(config, channels, { epg, profiles, branding });
      triggerBinaryDownload(built.bytes, built.filename, 'application/octet-stream');
      const kb = (built.sizeBytes / 1024).toFixed(1);
      setLastBuildNote(
        `Built ${built.filename} (${kb} KB) for LG ${LG_TV_PROFILE.model} (${LG_TV_PROFILE.webOsVersion}) with all 29 features.`,
      );
    } catch {
      setLastBuildNote('Could not generate the .ipk package in this browser. Try Source .ZIP instead.');
    } finally {
      setIsBuilding(false);
    }
  };

  const handleDownloadZip = async () => {
    setIsBuilding(true);
    setLastBuildNote(null);
    try {
      const built = await buildWebOsSourceZip(config, channels, { epg, profiles, branding });
      triggerBinaryDownload(built.bytes, built.filename, 'application/zip');
      const kb = (built.sizeBytes / 1024).toFixed(1);
      setLastBuildNote(`Built ${built.filename} (${kb} KB) ready for ares-package.`);
    } catch {
      setLastBuildNote('Could not generate the source archive.');
    } finally {
      setIsBuilding(false);
    }
  };

  const handlePreviewChannel = (channelId: string) => {
    setPreviewChannelId(channelId);
    setActiveTab('preview');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0E1014] text-[#F4F5F7]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadIpk={handleDownloadIpk}
        isBuilding={isBuilding}
      />

      <main className="flex-1">
        {activeTab === 'preview' && (
          <TvSimulator
            config={config}
            channels={channels}
            profiles={profiles}
            activeProfile={activeProfile}
            epg={epg}
            reminders={reminders}
            branding={branding}
            onToggleFavorite={handleToggleFavorite}
            onRecordHistory={handleRecordHistory}
            onSaveResume={handleSaveResume}
            onMarkWatched={handleMarkWatched}
            onAddRecentSearch={handleAddRecentSearch}
            onSwitchProfile={setActiveProfileId}
            onCreateProfile={handleCreateProfile}
            onClearProfileData={handleClearProfileData}
            onAddChannels={(added) =>
              setChannels((prev) => mergeSyncedChannels(prev, added).merged)
            }
            onUpdateChannel={handleUpdateChannel}
            onDeleteChannel={handleDeleteChannel}
            onReplaceChannels={setChannels}
            onAddReminder={(item) => setReminders((prev) => [...prev, item])}
            onRemoveReminder={(id) => setReminders((prev) => prev.filter((r) => r.id !== id))}
            onChangeConfig={setConfig}
            onGithubSync={handleGithubSync}
            isSyncing={isSyncing}
            onDownloadIpk={handleDownloadIpk}
            onGoToGuide={() => setActiveTab('guide')}
            onGoToBuilder={() => setActiveTab('builder')}
            isBuilding={isBuilding}
            previewChannelId={previewChannelId}
            onClearPreviewChannel={() => setPreviewChannelId(null)}
          />
        )}

        {activeTab === 'builder' && (
          <PackageBuilder
            config={config}
            channels={channels}
            epg={epg}
            profiles={profiles}
            branding={branding}
            onChangeConfig={setConfig}
            onChangeBranding={setBranding}
            onGithubSync={() => void handleGithubSync()}
            isSyncing={isSyncing}
            onDownloadIpk={handleDownloadIpk}
            onDownloadZip={handleDownloadZip}
            isBuilding={isBuilding}
            lastBuildNote={lastBuildNote}
          />
        )}

        {activeTab === 'android' && (
          <AndroidStudioTab
            config={config}
            channels={channels}
            epg={epg}
            activeProfile={activeProfile}
            branding={branding}
            onToggleFavorite={handleToggleFavorite}
            onChangeConfig={setConfig}
            onGithubSync={() => void handleGithubSync()}
            isSyncing={isSyncing}
          />
        )}

        {activeTab === 'channels' && (
          <ChannelsManager
            channels={channels}
            epg={epg}
            hasGithubSyncUrl={Boolean(config.autoRefreshM3uUrl?.trim())}
            isSyncing={isSyncing}
            onGithubSync={() => void handleGithubSync()}
            onChangeChannels={setChannels}
            onChangeEpg={setEpg}
            onPreviewChannel={handlePreviewChannel}
            onExportFullBackup={handleExportFullBackup}
            onImportFullBackup={handleImportFullBackup}
          />
        )}

        {activeTab === 'guide' && (
          <InstallGuide
            config={config}
            onDownloadIpk={handleDownloadIpk}
            isBuilding={isBuilding}
          />
        )}
      </main>

      {lastBuildNote && activeTab !== 'builder' && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 max-w-sm rounded-lg border border-white/15 bg-[#15181F] px-4 py-3 text-xs text-[#E4E7EE] shadow-xl flex items-center justify-between gap-3"
        >
          <span>{lastBuildNote}</span>
          <button
            type="button"
            onClick={() => setLastBuildNote(null)}
            className="text-[#9BA3B4] hover:text-white cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      <footer className="mt-12 border-t border-white/8 bg-[#0E1014]">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-6 text-xs text-[#8D96A8] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>
            Independent webOS 5 ({LG_TV_PROFILE.model}) &amp; Android / Android TV studio · v4.1.0. Not affiliated with Banglalink or Toffee.
          </span>
          <span className="font-mono text-[#B4BAC6]">Zero external redirects inside TV &amp; Android apps</span>
        </div>
      </footer>
    </div>
  );
}
