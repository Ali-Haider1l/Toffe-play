import { useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Download,
  ListPlus,
  Lock,
  Merge,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_CHANNELS, buildDefaultEpg } from '../data/defaults';
import type {
  ChannelCategory,
  ChannelKind,
  EpgProgram,
  StreamChannel,
  StreamHealthStatus,
} from '../types/webos';
import {
  checkStreamHealth,
  exportChannelsToM3u,
  mergeDuplicateChannels,
  parseM3uPlaylist,
  parseXmltvEpg,
} from '../utils/parsers';

interface ChannelsManagerProps {
  channels: StreamChannel[];
  epg: EpgProgram[];
  hasGithubSyncUrl?: boolean;
  isSyncing?: boolean;
  onGithubSync?: () => void;
  onChangeChannels: (next: StreamChannel[]) => void;
  onChangeEpg: (next: EpgProgram[]) => void;
  onPreviewChannel: (channelId: string) => void;
  onExportFullBackup: () => void;
  onImportFullBackup: (file: File) => void;
}

const CATEGORIES: ChannelCategory[] = [
  'Live TV',
  'Sports',
  'Movies',
  'Drama',
  'News',
  'Entertainment',
  'Music',
  'Kids',
  'Custom',
];

export function ChannelsManager({
  channels,
  epg,
  hasGithubSyncUrl,
  isSyncing,
  onGithubSync,
  onChangeChannels,
  onChangeEpg,
  onPreviewChannel,
  onExportFullBackup,
  onImportFullBackup,
}: ChannelsManagerProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<ChannelCategory>('Live TV');
  const [folder, setFolder] = useState('');
  const [kind, setKind] = useState<ChannelKind>('hls');
  const [url, setUrl] = useState('');
  const [backupUrl, setBackupUrl] = useState('');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [seriesTitle, setSeriesTitle] = useState('');
  const [season, setSeason] = useState('');
  const [episode, setEpisode] = useState('');
  const [year, setYear] = useState('');
  const [duration, setDuration] = useState('');
  const [isLive, setIsLive] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [locked, setLocked] = useState(false);

  const [m3uText, setM3uText] = useState('');
  const [showM3uPanel, setShowM3uPanel] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<'All' | ChannelCategory>('All');
  const [search, setSearch] = useState('');
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [healthMap, setHealthMap] = useState<
    Record<string, { status: StreamHealthStatus; latencyMs: number }>
  >({});

  const backupInputRef = useRef<HTMLInputElement>(null);
  const m3uInputRef = useRef<HTMLInputElement>(null);
  const xmltvInputRef = useRef<HTMLInputElement>(null);

  const renumber = (list: StreamChannel[]) =>
    list.map((item, idx) => ({ ...item, channelNumber: idx + 1 }));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanUrl = url.trim();
    const cleanBackup = backupUrl.trim();
    const cleanSub = subtitleUrl.trim();

    if (!cleanTitle) {
      setFormError('Enter a channel or movie title.');
      return;
    }
    if (!/^https?:\/\/.+/i.test(cleanUrl)) {
      setFormError('Enter a valid URL starting with https:// or http://.');
      return;
    }
    if (cleanBackup && !/^https?:\/\/.+/i.test(cleanBackup)) {
      setFormError('Backup URL must start with https:// or http://.');
      return;
    }

    const artworkKey: StreamChannel['artworkKey'] =
      category === 'Sports'
        ? 'sports'
        : category === 'Movies' || category === 'Drama'
          ? 'movies'
          : category === 'Kids'
            ? 'kids'
            : category === 'Live TV' || category === 'News' || category === 'Entertainment'
              ? 'news'
              : 'hero';

    const newItem: StreamChannel = {
      id: `ch-${Date.now()}`,
      title: cleanTitle,
      subtitle: subtitle.trim() || `${category} destination`,
      category,
      folder: folder.trim() || undefined,
      kind,
      url: cleanUrl,
      backupUrl: cleanBackup || undefined,
      subtitleUrl: cleanSub || undefined,
      seriesTitle: seriesTitle.trim() || undefined,
      season: season ? Number(season) : undefined,
      episode: episode ? Number(episode) : undefined,
      year: year.trim() || undefined,
      duration: duration.trim() || (isLive ? 'LIVE' : undefined),
      isLive,
      pinned,
      locked,
      artworkKey,
      channelNumber: channels.length + 1,
      enabled: true,
    };

    onChangeChannels([...channels, newItem]);
    setTitle('');
    setSubtitle('');
    setFolder('');
    setUrl('');
    setBackupUrl('');
    setSubtitleUrl('');
    setSeriesTitle('');
    setSeason('');
    setEpisode('');
    setYear('');
    setDuration('');
    setPinned(false);
    setLocked(false);
    setFormError(null);
    setStatusMsg(`Added "${cleanTitle}" as CH ${String(newItem.channelNumber).padStart(2, '0')}.`);
  };

  const handleParseM3uText = (raw: string, mode: 'append' | 'replace') => {
    const parsed = parseM3uPlaylist(raw, mode === 'append' ? channels.length + 1 : 1);
    if (!parsed.length) {
      setFormError('No valid http/https stream entries found in that M3U playlist.');
      return;
    }
    const next = mode === 'replace' ? renumber(parsed) : renumber([...channels, ...parsed]);
    onChangeChannels(next);
    setM3uText('');
    setShowM3uPanel(false);
    setFormError(null);
    setStatusMsg(`Imported ${parsed.length} channels from M3U playlist.`);
  };

  const handleM3uFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      handleParseM3uText(text, 'append');
    } catch {
      setFormError('Could not read M3U file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleXmltvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const programs = parseXmltvEpg(text, channels);
      if (!programs.length) {
        setFormError('No valid <programme> entries found in that XMLTV file.');
        return;
      }
      onChangeEpg(programs);
      setFormError(null);
      setStatusMsg(`Imported ${programs.length} EPG guide entries from ${file.name}.`);
    } catch {
      setFormError('Could not read XMLTV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportFullBackup(file);
    setStatusMsg(`Restored backup from ${file.name}.`);
    e.target.value = '';
  };

  const handleCheckAllStreams = async () => {
    setIsCheckingAll(true);
    setStatusMsg('Checking stream health...');
    const nextState: Record<string, { status: StreamHealthStatus; latencyMs: number }> = {};
    channels.forEach((c) => { nextState[c.id] = { status: 'checking', latencyMs: 0 }; });
    setHealthMap({ ...nextState });

    let online = 0;
    let cors = 0;
    let offline = 0;

    await Promise.all(
      channels.map(async (c) => {
        const res = await checkStreamHealth(c.url);
        nextState[c.id] = res;
        if (res.status === 'online') online += 1;
        else if (res.status === 'cors') cors += 1;
        else offline += 1;
        setHealthMap((prev) => ({ ...prev, [c.id]: res }));
      }),
    );

    setIsCheckingAll(false);
    setStatusMsg(`Health check done: ${online} online · ${cors} CORS/TV-OK · ${offline} offline.`);
  };

  const handleMergeDuplicates = () => {
    const { merged, removedCount } = mergeDuplicateChannels(channels);
    onChangeChannels(merged);
    setStatusMsg(`Merged ${removedCount} duplicate stream URL(s).`);
  };

  const exportM3u = () => {
    const m3u = exportChannelsToM3u(channels);
    const blob = new Blob([m3u], { type: 'audio/x-mpegurl' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = 'toffee-webos-playlist.m3u';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
  };

  const moveChannel = (id: string, delta: -1 | 1) => {
    const idx = channels.findIndex((c) => c.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= channels.length) return;
    const copy = [...channels];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onChangeChannels(renumber(copy));
  };

  const filtered = channels.filter((ch) => {
    const matchesCat = filterCategory === 'All' || ch.category === filterCategory;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      ch.title.toLowerCase().includes(q) ||
      ch.subtitle.toLowerCase().includes(q) ||
      (ch.folder || '').toLowerCase().includes(q) ||
      ch.url.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const enabledCount = channels.filter((c) => c.enabled).length;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs text-[#9BA3B4] tabular-nums">
            {enabledCount} active · {channels.length} total · {epg.length} EPG entries
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Channels, EPG &amp; Backups
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A8B0C0]">
            Manage streams with failover backup URLs, folders, series/episodes, Parental PIN locks, XMLTV program guides, stream health checks, and full JSON backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input ref={m3uInputRef} type="file" accept=".m3u,.m3u8,text/plain" onChange={handleM3uFile} className="hidden" />
          <input ref={xmltvInputRef} type="file" accept=".xml,text/xml,application/xml" onChange={handleXmltvFile} className="hidden" />
          <input ref={backupInputRef} type="file" accept="application/json,.json" onChange={handleBackupFile} className="hidden" />

          {hasGithubSyncUrl && onGithubSync && (
            <button
              type="button"
              onClick={onGithubSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#F26422]/40 bg-[#F26422]/15 px-3 py-2 text-xs font-semibold text-[#FF8A50] whitespace-nowrap hover:bg-[#F26422]/25 disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isSyncing ? 'Syncing...' : 'Sync GitHub'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCheckAllStreams}
            disabled={isCheckingAll}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#F26422] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isCheckingAll ? 'Checking...' : 'Check Streams'}</span>
          </button>
          <button
            type="button"
            onClick={handleMergeDuplicates}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <Merge className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Merge Dupes</span>
          </button>
          <button
            type="button"
            onClick={() => setShowM3uPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paste M3U</span>
          </button>
          <button
            type="button"
            onClick={() => m3uInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>.M3U In</span>
          </button>
          <button
            type="button"
            onClick={exportM3u}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>.M3U Out</span>
          </button>
          <button
            type="button"
            onClick={() => xmltvInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>XMLTV EPG</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            Restore JSON
          </button>
          <button
            type="button"
            onClick={onExportFullBackup}
            className="rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            Backup JSON
          </button>
          <button
            type="button"
            onClick={() => { onChangeChannels(DEFAULT_CHANNELS); onChangeEpg(buildDefaultEpg()); setStatusMsg('Reset to default lineup & EPG.'); }}
            className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-[#15181F] px-2.5 py-2 text-xs text-[#C5CBD8] hover:text-white cursor-pointer"
            title="Reset defaults"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {statusMsg && (
        <div role="status" className="mb-5 rounded-lg border border-white/12 bg-[#15181F] px-4 py-2.5 text-xs text-[#E4E7EE]">
          {statusMsg}
        </div>
      )}

      {showM3uPanel && (
        <div className="mb-6 rounded-xl border border-white/12 bg-[#15181F] p-5">
          <h2 className="font-display text-base font-semibold text-white">Paste #EXTM3U Playlist</h2>
          <p className="mt-1 text-xs text-[#9BA3B4]">
            Supports <code className="font-mono text-white">tvg-name</code>, <code className="font-mono text-white">tvg-logo</code>, <code className="font-mono text-white">group-title</code>, and <code className="font-mono text-white">tvg-chno</code> attributes automatically.
          </p>
          <textarea
            rows={5}
            value={m3uText}
            onChange={(e) => setM3uText(e.target.value)}
            placeholder={`#EXTM3U\n#EXTINF:-1 tvg-logo="https://example.com/logo.png" group-title="Sports",My Sports Channel\nhttps://example.com/stream.m3u8`}
            className="mt-3 w-full rounded-md border border-white/12 bg-[#0E1014] p-3 font-mono text-xs text-white focus:border-[#F26422] focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => handleParseM3uText(m3uText, 'append')} className="rounded-md bg-[#F26422] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF7535] cursor-pointer">Append Channels</button>
            <button type="button" onClick={() => handleParseM3uText(m3uText, 'replace')} className="rounded-md border border-white/12 bg-[#1C2029] px-4 py-2 text-xs font-medium text-white hover:bg-[#252B37] cursor-pointer">Replace Entire Lineup</button>
            <button type="button" onClick={() => setShowM3uPanel(false)} className="rounded-md px-3 py-2 text-xs text-[#9BA3B4] hover:text-white cursor-pointer">Cancel</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-4 space-y-3 rounded-xl border border-white/10 bg-[#15181F] p-5 h-fit"
        >
          <h2 className="border-b border-white/8 pb-3 font-display text-base font-semibold text-white">
            Add Channel or Episode
          </h2>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Title</span>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Live Sports HD" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-1.5 text-sm text-white focus:border-[#F26422] focus:outline-none" />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Subtitle</span>
            <input type="text" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Short description" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-1.5 text-sm text-white focus:border-[#F26422] focus:outline-none" />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as ChannelCategory)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white focus:border-[#F26422] focus:outline-none">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Type</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as ChannelKind)} className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white focus:border-[#F26422] focus:outline-none">
                <option value="hls">HLS (.m3u8)</option>
                <option value="mp4">MP4 Video</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Primary Stream URL</span>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/live.m3u8" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-1.5 font-mono text-xs text-white focus:border-[#F26422] focus:outline-none" />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Backup Failover URL (optional)</span>
            <input type="url" value={backupUrl} onChange={(e) => setBackupUrl(e.target.value)} placeholder="https://backup.example.com/live.m3u8" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-1.5 font-mono text-xs text-white focus:border-[#F26422] focus:outline-none" />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Custom Folder</span>
              <input type="text" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. World News" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white focus:border-[#F26422] focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Year / Duration</span>
              <div className="flex gap-1.5">
                <input type="text" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2025" className="w-1/2 rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white" />
                <input type="text" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="LIVE" className="w-1/2 rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white" />
              </div>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#C5CBD8]">Subtitle URL (.vtt/.srt, optional)</span>
            <input type="url" value={subtitleUrl} onChange={(e) => setSubtitleUrl(e.target.value)} placeholder="https://example.com/subs.vtt" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-3 py-1.5 font-mono text-xs text-white focus:border-[#F26422] focus:outline-none" />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="block col-span-1">
              <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Series Title</span>
              <input type="text" value={seriesTitle} onChange={(e) => setSeriesTitle(e.target.value)} placeholder="Series" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Season</span>
              <input type="number" min={1} value={season} onChange={(e) => setSeason(e.target.value)} placeholder="1" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#C5CBD8]">Episode</span>
              <input type="number" min={1} value={episode} onChange={(e) => setEpisode(e.target.value)} placeholder="1" className="w-full rounded-md border border-white/12 bg-[#0E1014] px-2 py-1.5 text-xs text-white" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
              <input type="checkbox" checked={isLive} onChange={(e) => setIsLive(e.target.checked)} className="accent-[#F26422]" />
              <span>Live</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
              <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="accent-[#F26422]" />
              <span>Pin</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer">
              <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} className="accent-[#F26422]" />
              <span>PIN Lock</span>
            </label>
          </div>

          {formError && <p className="text-xs text-[#F87171]">{formError}</p>}

          <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-md bg-[#F26422] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7535] cursor-pointer">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Channel</span>
          </button>
        </form>

        <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#15181F] overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-white/8 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-[#0E1014] p-1">
              {(['All', ...CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCategory(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    filterCategory === cat ? 'bg-[#1C2029] text-white' : 'text-[#9BA3B4] hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, folder, URL..."
              className="w-full sm:w-48 rounded-md border border-white/10 bg-[#0E1014] px-3 py-1.5 text-xs text-white focus:border-[#F26422] focus:outline-none"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#A8B0C0]">No channels match this filter.</div>
          ) : (
            <div className="divide-y divide-white/6 max-h-[660px] overflow-y-auto">
              {filtered.map((ch) => {
                const health = healthMap[ch.id];
                const healthLabel =
                  !health || health.status === 'untested'
                    ? null
                    : health.status === 'checking'
                      ? 'Checking...'
                      : health.status === 'online'
                        ? `Online (${health.latencyMs}ms)`
                        : health.status === 'cors'
                          ? 'CORS / TV OK'
                          : 'Offline';
                const healthClass =
                  health?.status === 'online'
                    ? 'text-[#31B272]'
                    : health?.status === 'cors'
                      ? 'text-[#E59A1A]'
                      : health?.status === 'offline'
                        ? 'text-[#F87171]'
                        : 'text-[#9BA3B4]';

                return (
                  <div
                    key={ch.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between hover:bg-white/[0.02]"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={ch.enabled}
                        onChange={() =>
                          onChangeChannels(channels.map((c) => (c.id === ch.id ? { ...c, enabled: !c.enabled } : c)))
                        }
                        aria-label={`Include ${ch.title}`}
                        className="mt-1 accent-[#F26422] cursor-pointer"
                      />
                      <span className="mt-0.5 font-mono text-[11px] font-semibold text-[#FF8A50] tabular-nums shrink-0">
                        {String(ch.channelNumber || 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-sm font-semibold truncate ${ch.enabled ? 'text-white' : 'text-[#7F8798]'}`}>
                          {ch.title}
                          {ch.seriesTitle && (
                            <span className="ml-2 font-mono text-[10px] font-normal text-[#9BA3B4]">
                              S{ch.season || 1}E{ch.episode || 1}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#9BA3B4] truncate">
                          <span>{ch.category}</span>
                          {ch.folder && <><span aria-hidden="true" className="mx-1.5 text-white/25">·</span><span>{ch.folder}</span></>}
                          <span aria-hidden="true" className="mx-1.5 text-white/25">·</span>
                          <span>{ch.kind.toUpperCase()}</span>
                          {ch.backupUrl && <><span aria-hidden="true" className="mx-1.5 text-white/25">·</span><span className="text-[#31B272]">Backup</span></>}
                          {healthLabel && <><span aria-hidden="true" className="mx-1.5 text-white/25">·</span><span className={`font-mono text-[11px] ${healthClass}`}>{healthLabel}</span></>}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 pl-7 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => onChangeChannels(channels.map((c) => (c.id === ch.id ? { ...c, pinned: !c.pinned } : c)))}
                        title={ch.pinned ? 'Unpin' : 'Pin to top'}
                        className={`rounded-md border p-1.5 cursor-pointer ${
                          ch.pinned ? 'border-[#F26422] bg-[#F26422]/15 text-[#FF8A50]' : 'border-white/10 bg-[#0E1014] text-[#A8B0C0] hover:text-white'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeChannels(channels.map((c) => (c.id === ch.id ? { ...c, locked: !c.locked } : c)))}
                        title={ch.locked ? 'Unlock PIN' : 'Lock with Parental PIN'}
                        className={`rounded-md border p-1.5 cursor-pointer ${
                          ch.locked ? 'border-[#E59A1A] bg-[#E59A1A]/15 text-[#FFD54F]' : 'border-white/10 bg-[#0E1014] text-[#A8B0C0] hover:text-white'
                        }`}
                      >
                        <Lock className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewChannel(ch.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0E1014] px-2.5 py-1.5 text-xs text-white hover:bg-[#1C2029] cursor-pointer"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>Play</span>
                      </button>
                      <button type="button" onClick={() => moveChannel(ch.id, -1)} aria-label={`Move ${ch.title} up`} className="rounded-md border border-white/10 bg-[#0E1014] p-1.5 text-[#A8B0C0] hover:text-white cursor-pointer"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => moveChannel(ch.id, 1)} aria-label={`Move ${ch.title} down`} className="rounded-md border border-white/10 bg-[#0E1014] p-1.5 text-[#A8B0C0] hover:text-white cursor-pointer"><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => onChangeChannels(renumber(channels.filter((c) => c.id !== ch.id)))} aria-label={`Delete ${ch.title}`} className="rounded-md border border-white/10 bg-[#0E1014] p-1.5 text-[#A8B0C0] hover:text-[#F87171] cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
