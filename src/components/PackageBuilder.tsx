import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileArchive, ImagePlus, RotateCcw, X } from 'lucide-react';
import { ACCENT_PRESETS, DEFAULT_APP_CONFIG, LG_TV_PROFILE } from '../data/defaults';
import type {
  CustomBranding,
  EpgProgram,
  StreamChannel,
  UserProfile,
  WebOsAppConfig,
} from '../types/webos';
import { renderIconCanvas } from '../utils/ipkBuilder';
import {
  buildGeneratedTextFiles,
  getIpkFilename,
  getZipFilename,
  sanitizeAppId,
  sanitizeVersion,
} from '../utils/webosTemplates';

interface PackageBuilderProps {
  config: WebOsAppConfig;
  channels: StreamChannel[];
  epg: EpgProgram[];
  profiles: UserProfile[];
  branding: CustomBranding;
  onChangeConfig: (next: WebOsAppConfig) => void;
  onChangeBranding: (next: CustomBranding) => void;
  onGithubSync: () => void;
  isSyncing: boolean;
  onDownloadIpk: () => void;
  onDownloadZip: () => void;
  isBuilding: boolean;
  lastBuildNote: string | null;
}

export function PackageBuilder({
  config,
  channels,
  epg,
  profiles,
  branding,
  onChangeConfig,
  onChangeBranding,
  onGithubSync,
  isSyncing,
  onDownloadIpk,
  onDownloadZip,
  isBuilding,
  lastBuildNote,
}: PackageBuilderProps) {
  const files = useMemo(
    () => buildGeneratedTextFiles(config, channels, epg, profiles),
    [config, channels, epg, profiles],
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>('appinfo.json');
  const [copied, setCopied] = useState(false);
  const icon80Ref = useRef<HTMLCanvasElement>(null);
  const icon130Ref = useRef<HTMLCanvasElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const splashInputRef = useRef<HTMLInputElement>(null);
  const activeFile = files.find((f) => f.path === selectedFilePath) || files[0];

  useEffect(() => {
    const drawInto = (ref: React.RefObject<HTMLCanvasElement | null>, size: number) => {
      const target = ref.current;
      if (!target) return;
      const ctx = target.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);
      if (branding.logoDataUrl) {
        const img = new Image();
        img.onload = () => {
          ctx.fillStyle = config.bgColor || '#0E1014';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
        };
        img.src = branding.logoDataUrl;
      } else {
        const src = renderIconCanvas(size, config.title, config.accentColor, config.bgColor);
        ctx.drawImage(src, 0, 0);
      }
    };
    drawInto(icon80Ref, 80);
    drawInto(icon130Ref, 130);
  }, [config.title, config.accentColor, config.bgColor, branding.logoDataUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoDataUrl' | 'splashDataUrl',
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeBranding({ ...branding, [field]: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const update = <K extends keyof WebOsAppConfig>(key: K, value: WebOsAppConfig[K]) => {
    onChangeConfig({ ...config, [key]: value });
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs text-[#9BA3B4]">
            <span>{getIpkFilename(config)}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span>All 29 Features · ES5 / Chromium 68</span>
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">Package Builder</h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A8B0C0]">
            Customize your LG webOS 5 manifest, custom logo &amp; splash images, bilingual defaults, parental PIN, offline posters, and auto-refresh M3U URL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isBuilding}
            className="inline-flex items-center gap-2 rounded-md border border-white/12 bg-[#15181F] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#1C2029] disabled:opacity-60 cursor-pointer"
          >
            <FileArchive className="h-4 w-4" aria-hidden="true" />
            <span>Source .ZIP</span>
          </button>
          <button
            type="button"
            onClick={onDownloadIpk}
            disabled={isBuilding}
            className="inline-flex items-center gap-2 rounded-md bg-[#F26422] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isBuilding ? 'Building...' : 'Download .IPK'}</span>
          </button>
        </div>
      </div>

      {lastBuildNote && (
        <div role="status" className="mb-6 rounded-lg border border-white/12 bg-[#15181F] px-4 py-3 text-sm text-[#E4E7EE]">
          {lastBuildNote}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5 rounded-xl border border-white/10 bg-[#15181F] p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-white/8 pb-3">
            <h2 className="font-display text-base font-semibold text-white">App Manifest &amp; Defaults</h2>
            <button
              type="button"
              onClick={() => { onChangeConfig(DEFAULT_APP_CONFIG); onChangeBranding({}); }}
              className="inline-flex items-center gap-1.5 text-xs text-[#9BA3B4] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /><span>Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">App Title</span>
              <input type="text" value={config.title} onChange={(e) => update('title', e.target.value)} maxLength={32} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 text-sm text-white focus:border-[#F26422] focus:outline-none" />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">
                webOS App ID <span className="font-mono text-[#8D96A8]">({sanitizeAppId(config.id)})</span>
              </span>
              <input type="text" value={config.id} onChange={(e) => update('id', e.target.value)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 font-mono text-xs text-white focus:border-[#F26422] focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Version ({sanitizeVersion(config.version)})</span>
              <input type="text" value={config.version} onChange={(e) => update('version', e.target.value)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#F26422] focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Resolution</span>
              <select value={config.resolution} onChange={(e) => update('resolution', e.target.value as WebOsAppConfig['resolution'])} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 text-xs text-white focus:border-[#F26422] focus:outline-none">
                <option value="1280x720">1280×720 (Recommended)</option>
                <option value="1920x1080">1920×1080 (Full HD)</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Default Language</span>
              <select value={config.language} onChange={(e) => update('language', e.target.value as WebOsAppConfig['language'])} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 text-xs text-white focus:border-[#F26422] focus:outline-none">
                <option value="en">English (EN)</option>
                <option value="bn">বাংলা (BN)</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Parental PIN (4 digits)</span>
              <input
                type="text"
                maxLength={4}
                value={config.parentalPin}
                onChange={(e) => update('parentalPin', e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-2 font-mono text-xs text-white tabular-nums focus:border-[#F26422] focus:outline-none"
              />
            </label>
            <div className="sm:col-span-2 rounded-lg border border-white/10 bg-[#0E1014] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">GitHub Auto-Sync (Playlists &amp; Tokens)</span>
                <button
                  type="button"
                  onClick={onGithubSync}
                  disabled={isSyncing || !config.autoRefreshM3uUrl.trim()}
                  className="rounded bg-[#F26422] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#FF7535] disabled:opacity-50 cursor-pointer"
                >
                  {isSyncing ? 'Syncing...' : 'Sync Now'}
                </button>
              </div>
              <input
                type="text"
                value={config.autoRefreshM3uUrl}
                onChange={(e) => update('autoRefreshM3uUrl', e.target.value)}
                placeholder="owner/repo/main/playlist.m3u or GitHub blob/raw/gist URL"
                className="w-full rounded-md border border-white/12 bg-[#15181F] px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-[#F26422] focus:outline-none"
              />
              <input
                type="text"
                value={config.autoRefreshEpgUrl || ''}
                onChange={(e) => update('autoRefreshEpgUrl', e.target.value)}
                placeholder="Optional GitHub XMLTV EPG URL (guide.xml)"
                className="w-full rounded-md border border-white/12 bg-[#15181F] px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-[#F26422] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="GitHub sync interval"
                  value={config.syncIntervalMinutes}
                  onChange={(e) => update('syncIntervalMinutes', Number(e.target.value) as 0 | 15 | 30 | 60 | 360)}
                  className="rounded-md border border-white/12 bg-[#15181F] px-2 py-1 text-[11px] text-white"
                >
                  <option value={0}>Sync on boot only</option>
                  <option value={15}>Auto-sync every 15 min</option>
                  <option value={30}>Auto-sync every 30 min</option>
                  <option value={60}>Auto-sync every 1 hour</option>
                  <option value={360}>Auto-sync every 6 hours</option>
                </select>
                <label className="flex items-center gap-1.5 text-[11px] text-[#C5CBD8] cursor-pointer">
                  <input type="checkbox" checked={config.syncOnError} onChange={(e) => update('syncOnError', e.target.checked)} className="accent-[#F26422]" />
                  <span>Auto-refresh token on error</span>
                </label>
              </div>
              {config.lastSyncNote && (
                <p className="text-[10px] text-[#9BA3B4]">{config.lastSyncNote}</p>
              )}
              <p className="text-[10px] text-[#7F8798]">
                Supports <code className="font-mono text-[#B4BAC6]">.m3u</code> playlists or JSON <code className="font-mono text-[#B4BAC6]">{`{ token, channels }`}</code> manifests. Updates stream tokens in place without losing pins or favorites.
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/8 pt-4">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#C5CBD8]">Startup Screen</span>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0E1014] p-1">
                {([
                  { id: 'hub', label: 'Home' },
                  { id: 'live', label: 'Live TV' },
                  { id: 'movies', label: 'Movies' },
                  { id: 'epg', label: 'Guide' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('launchMode', opt.id)}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      config.launchMode === opt.id ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Aspect Fit</span>
                <select value={config.playerAspectRatio} onChange={(e) => update('playerAspectRatio', e.target.value as WebOsAppConfig['playerAspectRatio'])} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value="contain">Contain</option>
                  <option value="cover">Cover</option>
                  <option value="fill">Fill</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Night Dim</span>
                <select value={config.nightDimmer} onChange={(e) => update('nightDimmer', Number(e.target.value) as 0 | 20 | 40)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value={0}>0% Off</option>
                  <option value={20}>20%</option>
                  <option value={40}>40%</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Screensaver</span>
                <select value={config.idleScreensaverMinutes} onChange={(e) => update('idleScreensaverMinutes', Number(e.target.value) as 0 | 1 | 5 | 10)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value={0}>Off</option>
                  <option value={1}>1 min</option>
                  <option value={5}>5 min</option>
                  <option value={10}>10 min</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Sub Size</span>
                <select value={config.subtitleStyle.size} onChange={(e) => update('subtitleStyle', { ...config.subtitleStyle, size: e.target.value as 'sm' | 'md' | 'lg' })} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value="sm">Small</option>
                  <option value="md">Medium</option>
                  <option value="lg">Large</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Sub Color</span>
                <select value={config.subtitleStyle.color} onChange={(e) => update('subtitleStyle', { ...config.subtitleStyle, color: e.target.value as '#FFFFFF' | '#FFD54F' })} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value="#FFFFFF">White</option>
                  <option value="#FFD54F">Yellow</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Sub BG</span>
                <select value={config.subtitleStyle.bgOpacity} onChange={(e) => update('subtitleStyle', { ...config.subtitleStyle, bgOpacity: Number(e.target.value) as 0 | 50 | 85 })} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white">
                  <option value={0}>None</option>
                  <option value={50}>50%</option>
                  <option value={85}>85%</option>
                </select>
              </label>
            </div>
          </div>

          <div className="border-t border-white/8 pt-4">
            <span className="mb-2 block text-xs font-medium text-[#C5CBD8]">Custom Branding, Logo &amp; Splash</span>
            <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => handleImageUpload(e, 'logoDataUrl')} className="hidden" />
            <input ref={splashInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => handleImageUpload(e, 'splashDataUrl')} className="hidden" />

            <div className="flex flex-wrap items-center gap-2 mb-3">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => update('accentColor', preset.value)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
                    config.accentColor.toLowerCase() === preset.value.toLowerCase()
                      ? 'border-white bg-[#1C2029] text-white'
                      : 'border-white/10 bg-[#0E1014] text-[#A8B0C0] hover:text-white'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: preset.value }} aria-hidden="true" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-4">
              <button type="button" onClick={() => logoInputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white hover:bg-[#1C2029] cursor-pointer">
                <ImagePlus className="h-3.5 w-3.5" /> <span>Upload Logo</span>
              </button>
              {branding.logoDataUrl && (
                <button type="button" onClick={() => onChangeBranding({ ...branding, logoDataUrl: undefined })} className="text-xs text-[#9BA3B4] hover:text-white cursor-pointer" title="Clear logo"><X className="h-3.5 w-3.5" /></button>
              )}
              <button type="button" onClick={() => splashInputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white hover:bg-[#1C2029] cursor-pointer">
                <ImagePlus className="h-3.5 w-3.5" /> <span>Upload Splash</span>
              </button>
              {branding.splashDataUrl && (
                <button type="button" onClick={() => onChangeBranding({ ...branding, splashDataUrl: undefined })} className="text-xs text-[#9BA3B4] hover:text-white cursor-pointer" title="Clear splash"><X className="h-3.5 w-3.5" /></button>
              )}
            </div>

            <div className="flex items-end gap-4">
              <div>
                <canvas ref={icon80Ref} width={80} height={80} className="h-12 w-12 rounded-lg border border-white/10" />
                <p className="mt-1 font-mono text-[10px] text-[#8D96A8]">icon.png</p>
              </div>
              <div>
                <canvas ref={icon130Ref} width={130} height={130} className="h-16 w-16 rounded-xl border border-white/10" />
                <p className="mt-1 font-mono text-[10px] text-[#8D96A8]">largeIcon.png</p>
              </div>
              {branding.splashDataUrl && (
                <div>
                  <img src={branding.splashDataUrl} alt="Custom splash preview" className="h-16 w-28 rounded-md border border-white/10 object-cover" />
                  <p className="mt-1 font-mono text-[10px] text-[#8D96A8]">splash.png</p>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-white/8 pt-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.showChannelNumbers} onChange={(e) => update('showChannelNumbers', e.target.checked)} className="accent-[#F26422]" />
              <span>CH numbers</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.dataSaver} onChange={(e) => update('dataSaver', e.target.checked)} className="accent-[#F26422]" />
              <span>Data Saver</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.liteMode} onChange={(e) => update('liteMode', e.target.checked)} className="accent-[#F26422]" />
              <span>Lite Mode</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.bundleOfflinePosters} onChange={(e) => update('bundleOfflinePosters', e.target.checked)} className="accent-[#F26422]" />
              <span>Offline posters</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.disableBackHistoryAPI} onChange={(e) => update('disableBackHistoryAPI', e.target.checked)} className="accent-[#F26422]" />
              <span>Back key (461)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-white">
              <input type="checkbox" checked={config.supportQuickStart} onChange={(e) => update('supportQuickStart', e.target.checked)} className="accent-[#F26422]" />
              <span>Quick Start</span>
            </label>
          </div>
          <p className="text-[10px] text-[#8D96A8]">
            Target board: {LG_TV_PROFILE.boardType} · Firmware {LG_TV_PROFILE.firmware} · Auto-resizes uploaded icons to 80×80, 130×130 &amp; splash to {config.resolution}.
          </p>
        </div>

        <div className="lg:col-span-7 flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#15181F]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
            <div className="flex items-center gap-1 overflow-x-auto">
              {files.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedFilePath(file.path)}
                  className={`rounded-md px-3 py-1.5 font-mono text-xs whitespace-nowrap cursor-pointer ${
                    file.path === activeFile.path ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                  }`}
                >
                  {file.path}
                </button>
              ))}
            </div>
            <button type="button" onClick={handleCopy} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0E1014] px-3 py-1.5 text-xs font-medium text-white cursor-pointer">
              {copied ? <Check className="h-3.5 w-3.5 text-[#31B272]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="border-b border-white/6 bg-[#11141A] px-4 py-2 text-xs text-[#9BA3B4]">
            {activeFile.description}
          </div>
          <pre className="max-h-[680px] flex-1 overflow-auto bg-[#0B0D11] p-4 font-mono text-xs leading-relaxed text-[#D7DCE5]">
            <code>{activeFile.content}</code>
          </pre>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 px-4 py-3 text-xs text-[#8D96A8]">
            <span>IPK format: Debian ar · control.tar.gz · data.tar.gz {config.bundleOfflinePosters ? '· assets/poster_*.jpg' : ''}</span>
            <span className="font-mono text-[#B4BAC6]">{getZipFilename(config)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
