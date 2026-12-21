import { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Check,
  Copy,
  Download,
  Heart,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  Smartphone,
  Tv,
  X,
} from 'lucide-react';
import type {
  CustomBranding,
  EpgProgram,
  StreamChannel,
  UserProfile,
  WebOsAppConfig,
} from '../types/webos';
import {
  generateAndroidProjectFiles,
  getAndroidZipFilename,
  sanitizeAndroidPackage,
} from '../utils/androidTemplates';
import { buildAndroidProjectZip } from '../utils/androidZipBuilder';
import { triggerBinaryDownload } from '../utils/ipkBuilder';
import { sanitizeVersion } from '../utils/webosTemplates';

interface AndroidStudioTabProps {
  config: WebOsAppConfig;
  channels: StreamChannel[];
  epg: EpgProgram[];
  activeProfile: UserProfile;
  branding: CustomBranding;
  onToggleFavorite: (id: string) => void;
  onChangeConfig: (next: WebOsAppConfig) => void;
  onGithubSync: () => void;
  isSyncing: boolean;
}

const CATEGORIES = ['All', 'Live TV', 'Sports', 'Movies', 'News', 'Kids', 'Favorites'] as const;

export function AndroidStudioTab({
  config,
  channels,
  epg,
  activeProfile,
  branding,
  onToggleFavorite,
  onChangeConfig,
  onGithubSync,
  isSyncing,
}: AndroidStudioTabProps) {
  const [deviceMode, setDeviceMode] = useState<'phone' | 'tv'>('phone');
  const [activeCat, setActiveCat] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [playingChannel, setPlayingChannel] = useState<StreamChannel | null>(null);
  const [pinChannel, setPinChannel] = useState<StreamChannel | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [selectedPath, setSelectedPath] = useState('MainActivity.kt');
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [buildNote, setBuildNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const pkg = sanitizeAndroidPackage(config.id);
  const files = useMemo(
    () => generateAndroidProjectFiles(config, channels, epg),
    [config, channels, epg],
  );
  const activeFile = files.find((f) => f.path === selectedPath) || files[0];

  const filteredChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels
      .filter((c) => {
        if (!c.enabled || c.hidden) return false;
        const matchCat =
          activeCat === 'All'
            ? true
            : activeCat === 'Favorites'
              ? activeProfile.favorites.includes(c.id)
              : c.category.toLowerCase() === activeCat.toLowerCase();
        const matchQ =
          !q || c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
        return matchCat && matchQ;
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [channels, activeCat, query, activeProfile.favorites]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playingChannel) return;
    let hls: Hls | null = null;
    const url = playingChannel.url;
    if (playingChannel.kind === 'hls' && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        void video.play().catch(() => {});
      });
    } else {
      video.src = url;
      void video.play().catch(() => {});
    }
    return () => {
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute('src');
    };
  }, [playingChannel]);

  const handleOpenChannel = (ch: StreamChannel) => {
    if (ch.locked) {
      setPinChannel(ch);
      setPinInput('');
      setPinError(false);
      return;
    }
    setPlayingChannel(ch);
  };

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinChannel) return;
    if (pinInput === (config.parentalPin || '0000')) {
      setPlayingChannel(pinChannel);
      setPinChannel(null);
      setPinInput('');
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const handleDownloadAndroidZip = async () => {
    setIsExporting(true);
    setBuildNote(null);
    try {
      const built = await buildAndroidProjectZip(config, channels, epg, branding);
      triggerBinaryDownload(built.bytes, built.filename, 'application/zip');
      const kb = (built.sizeBytes / 1024).toFixed(1);
      setBuildNote(
        `Built ${built.filename} (${kb} KB) configured for signed Release APK (app-release.apk) with R8 minify, ProGuard rules, launcher icons, TV banner, GitHub Auto-Sync, and GitHub Actions workflow.`,
      );
    } catch {
      setBuildNote('Could not generate the Android project archive.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };

  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#F26422';

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs text-[#9BA3B4]">
            <span className="font-mono">{pkg}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span>Kotlin · Media3 ExoPlayer · Phone &amp; Android TV</span>
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Android App Studio
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A8B0C0]">
            Preview your Android Phone &amp; Android TV app and download the release-ready Kotlin project configured for signed, R8-minified <code className="font-mono text-white">app-release.apk</code> builds.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadAndroidZip}
          disabled={isExporting}
          className="inline-flex items-center gap-2 rounded-md bg-[#F26422] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
        >
          {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          <span>{isExporting ? 'Packaging...' : 'Download Release .ZIP'}</span>
        </button>
      </div>

      {buildNote && (
        <div role="status" className="mb-6 rounded-lg border border-white/12 bg-[#15181F] px-4 py-3 text-sm text-[#E4E7EE]">
          {buildNote}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Live Android Phone / Android TV Interactive Simulator */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#15181F] p-1">
              <button
                type="button"
                onClick={() => setDeviceMode('phone')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  deviceMode === 'phone' ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Phone</span>
              </button>
              <button
                type="button"
                onClick={() => setDeviceMode('tv')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  deviceMode === 'tv' ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                }`}
              >
                <Tv className="h-3.5 w-3.5" />
                <span>Android TV</span>
              </button>
            </div>
            <span className="font-mono text-[11px] text-[#8D96A8]">
              {deviceMode === 'phone' ? 'minSdk 24 · Touch' : 'Leanback · D-pad'}
            </span>
          </div>

          <div
            className={`relative mx-auto overflow-hidden border border-white/15 bg-[#0E1014] shadow-2xl ${
              deviceMode === 'phone'
                ? 'max-w-[340px] rounded-[28px] aspect-[9/17.5]'
                : 'w-full rounded-xl aspect-[16/10]'
            }`}
          >
            {/* Status Bar */}
            <div className="flex items-center justify-between border-b border-white/8 bg-[#12151C] px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-5 w-5 rounded flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                  style={{ backgroundColor: accent }}
                >
                  {(config.title.trim() || 'T').charAt(0).toUpperCase()}
                </span>
                <span className="truncate font-display text-sm font-semibold text-white">
                  {config.title || 'Toffee TV'}
                </span>
              </div>
              <button
                type="button"
                onClick={onGithubSync}
                disabled={isSyncing || !config.autoRefreshM3uUrl.trim()}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-45 cursor-pointer"
                style={{ backgroundColor: accent }}
                title="Sync playlists and tokens from GitHub"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </div>

            {/* Active ExoPlayer Preview inside device */}
            {playingChannel ? (
              <div className="relative bg-black">
                <video
                  ref={videoRef}
                  controls
                  playsInline
                  className={`w-full bg-black ${deviceMode === 'phone' ? 'aspect-video' : 'h-[210px]'}`}
                />
                <div className="flex items-center justify-between bg-[#15181F] px-3 py-2 text-xs">
                  <span className="truncate font-medium text-white">{playingChannel.title}</span>
                  <button
                    type="button"
                    onClick={() => setPlayingChannel(null)}
                    className="inline-flex items-center gap-1 text-[#9BA3B4] hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-3 pt-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8D96A8]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search channels…"
                    className="w-full rounded-md border border-white/10 bg-[#15181F] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-[#7F8798] focus:border-[#F26422] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2.5">
              {CATEGORIES.map((cat) => {
                const on = activeCat === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCat(cat)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      on ? 'text-white' : 'bg-[#15181F] text-[#9BA3B4] hover:text-white'
                    }`}
                    style={on ? { backgroundColor: accent } : undefined}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Channel List / TV Grid */}
            <div
              className={`overflow-y-auto px-3 pb-4 ${
                deviceMode === 'phone' ? 'h-[calc(100%-156px)] space-y-2' : 'h-[calc(100%-148px)] grid grid-cols-2 gap-2 content-start'
              }`}
            >
              {filteredChannels.map((ch) => {
                const isFav = activeProfile.favorites.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#15181F] px-3 py-2 transition-colors hover:border-white/20"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenChannel(ch)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white"
                        style={{ backgroundColor: `${accent}26` }}
                      >
                        {ch.locked ? <Lock className="h-3.5 w-3.5" style={{ color: accent }} /> : <Play className="h-3.5 w-3.5" style={{ color: accent }} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-white">
                          {ch.pinned ? '★ ' : ''}{ch.title}
                        </span>
                        <span className="block truncate text-[10px] text-[#9BA3B4]">
                          {ch.category} · {ch.kind.toUpperCase()}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(ch.id)}
                      className="p-1 text-[#9BA3B4] hover:text-white cursor-pointer"
                      aria-label={`Toggle favorite ${ch.title}`}
                    >
                      <Heart
                        className="h-3.5 w-3.5"
                        style={isFav ? { color: accent, fill: accent } : undefined}
                      />
                    </button>
                  </div>
                );
              })}
              {filteredChannels.length === 0 && (
                <p className="py-6 text-center text-xs text-[#8D96A8] col-span-2">
                  No channels match this filter.
                </p>
              )}
            </div>

            {/* In-app PIN Modal */}
            {pinChannel && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-4">
                <form
                  onSubmit={handleVerifyPin}
                  className="w-full max-w-[240px] rounded-xl border border-white/15 bg-[#15181F] p-4 space-y-3"
                >
                  <p className="text-xs font-semibold text-white">PIN Locked: {pinChannel.title}</p>
                  <input
                    type="password"
                    maxLength={4}
                    autoFocus
                    value={pinInput}
                    onChange={(e) => { setPinInput(e.target.value.replace(/\D/g, '')); setPinError(false); }}
                    placeholder="4-digit PIN"
                    className="w-full rounded-md border border-white/15 bg-[#0E1014] px-3 py-1.5 text-center font-mono text-sm tracking-widest text-white"
                  />
                  {pinError && <p className="text-[11px] text-[#DC3B4A]">Incorrect PIN</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPinChannel(null)}
                      className="rounded px-2.5 py-1 text-xs text-[#9BA3B4] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: accent }}
                    >
                      Unlock
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-[#8D96A8]">
            Browsers cannot compile signed binary APKs locally — push the downloaded `.ZIP` to GitHub for automatic APK builds in Actions, or open in Android Studio.
          </p>
        </div>

        {/* Right: Quick APK Settings + Generated Kotlin/Gradle Inspector */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-xl border border-white/10 bg-[#15181F] p-5">
            <h2 className="font-display text-sm font-semibold text-white mb-3">
              How to Build Signed Release APK (app-release.apk)
            </h2>
            <ol className="space-y-2 text-xs leading-relaxed text-[#C5CBD8] list-decimal pl-4">
              <li>Click <strong className="text-white">Download Release .ZIP</strong> above (R8 minify, resource shrinking, ProGuard rules, release signing &amp; GitHub Auto-Sync pre-configured).</li>
              <li>Upload the unzipped folder to GitHub and open <strong className="text-white">Actions</strong> — <code className="font-mono text-white">build-apk.yml</code> automatically builds, signs, verifies, and uploads <strong className="text-white">app-release.apk</strong> (and publishes a GitHub Release on <code className="font-mono text-white">v*</code> tags).</li>
              <li>Optional: add <code className="font-mono text-white">KEYSTORE_BASE64</code>, <code className="font-mono text-white">KEYSTORE_PASSWORD</code>, <code className="font-mono text-white">KEY_ALIAS</code> &amp; <code className="font-mono text-white">KEY_PASSWORD</code> in GitHub Secrets to keep a permanent signing key across updates — or sign locally in Android Studio.</li>
            </ol>

            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-white/8 pt-4 sm:grid-cols-3">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#8D96A8]">Package ID</p>
                <p className="mt-0.5 truncate font-mono text-xs text-white">{pkg}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#8D96A8]">Version / SDK</p>
                <p className="mt-0.5 font-mono text-xs text-white tabular-nums">v{sanitizeVersion(config.version)} · API 24–35</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#8D96A8]">GitHub Auto-Sync</p>
                <input
                  type="text"
                  value={config.autoRefreshM3uUrl}
                  onChange={(e) => onChangeConfig({ ...config, autoRefreshM3uUrl: e.target.value })}
                  placeholder="owner/repo/main/playlist.m3u"
                  className="mt-0.5 w-full rounded border border-white/12 bg-[#0E1014] px-2 py-1 font-mono text-[10px] text-white focus:border-[#F26422] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#15181F]">
            <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {files.slice(0, 10).map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`rounded-md px-2.5 py-1.5 font-mono text-[11px] whitespace-nowrap cursor-pointer ${
                      file.path === activeFile.path ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                    }`}
                  >
                    {file.path}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0E1014] px-3 py-1.5 text-xs font-medium text-white shrink-0 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#31B272]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="border-b border-white/6 bg-[#11141A] px-4 py-2 text-xs text-[#9BA3B4]">
              <span className="font-mono text-[#D7DCE5]">{activeFile.zipPath}</span>
              <span className="mx-2 text-white/25">·</span>
              <span>{activeFile.description}</span>
            </div>
            <pre className="max-h-[430px] overflow-auto bg-[#0B0D11] p-4 font-mono text-xs leading-relaxed text-[#D7DCE5]">
              <code>{activeFile.content}</code>
            </pre>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 px-4 py-2.5 text-[11px] text-[#8D96A8]">
              <span>{files.length} release files + mipmap icons (48–192px) + TV banner (320×180)</span>
              <span className="font-mono text-[#B4BAC6]">{getAndroidZipFilename(config)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
