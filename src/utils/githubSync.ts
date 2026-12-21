import type {
  ChannelCategory,
  EpgProgram,
  RemoteManifestPayload,
  StreamChannel,
} from '../types/webos';
import { parseM3uPlaylist, parseXmltvEpg } from './parsers';

const VALID_CATEGORIES: ChannelCategory[] = [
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

/**
 * Normalizes GitHub blob URLs, Gist URLs, or `owner/repo/branch/path` shorthand
 * into a direct `raw.githubusercontent.com` / HTTPS URL suitable for auto-sync.
 */
export function normalizeGithubRawUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Shorthand: owner/repo/branch/path/to/file.m3u
  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/.+/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return `https://raw.githubusercontent.com/${trimmed.replace(/^\/+/, '')}`;
  }

  // Standard GitHub blob URL -> raw.githubusercontent.com
  const blobMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (blobMatch) {
    return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
  }

  // GitHub raw URL shortcut -> raw.githubusercontent.com
  const rawMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/(.+)$/i);
  if (rawMatch) {
    return `https://raw.githubusercontent.com/${rawMatch[1]}/${rawMatch[2]}/${rawMatch[3]}`;
  }

  // Gist page URL -> raw content URL
  const gistMatch = trimmed.match(/^https?:\/\/gist\.github\.com\/([^/]+)\/([a-f0-9]+)\/?$/i);
  if (gistMatch) {
    return `https://gist.githubusercontent.com/${gistMatch[1]}/${gistMatch[2]}/raw`;
  }

  return trimmed;
}

export function withCacheBuster(url: string): string {
  if (!url) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_sync=${Date.now()}`;
}

/**
 * Applies or replaces a token query param (e.g. "token=ABC", "hdnea=st=...", or raw value)
 * on a stream URL without duplicating query separators.
 */
export function applyStreamTokenToUrl(rawUrl: string, tokenInput: string): string {
  const cleanToken = tokenInput.trim().replace(/^[?&]/, '');
  if (!cleanToken) return rawUrl;

  const [base, existingQuery = ''] = rawUrl.split('?');
  const pair = cleanToken.includes('=') ? cleanToken : `token=${encodeURIComponent(cleanToken)}`;
  const eqIdx = pair.indexOf('=');
  const targetKey = pair.slice(0, eqIdx).toLowerCase();

  if (!existingQuery) return `${base}?${pair}`;

  const parts = existingQuery.split('&').filter(Boolean);
  let replaced = false;
  const updated = parts.map((p) => {
    const k = p.split('=')[0].toLowerCase();
    if (k === targetKey) {
      replaced = true;
      return pair;
    }
    return p;
  });
  if (!replaced) updated.push(pair);
  return `${base}?${updated.join('&')}`;
}

/**
 * Merges freshly synced channels into the existing lineup IN PLACE:
 * - Updates stream URLs (including rotated tokens), backup URLs, logos, subtitles & metadata.
 * - Preserves user preferences (pinned, hidden, locked, enabled, channelNumber).
 */
export function mergeSyncedChannels(
  existing: StreamChannel[],
  incoming: StreamChannel[],
): { merged: StreamChannel[]; updatedCount: number; addedCount: number } {
  const result = existing.map((c) => ({ ...c }));
  let updatedCount = 0;
  let addedCount = 0;

  for (const inc of incoming) {
    if (!inc.url || !/^https?:\/\//i.test(inc.url)) continue;

    const incTitleKey = inc.title.trim().toLowerCase();
    const matchIdx = result.findIndex(
      (e) =>
        e.id.toLowerCase() === inc.id.toLowerCase() ||
        e.title.trim().toLowerCase() === incTitleKey,
    );

    if (matchIdx >= 0) {
      const prev = result[matchIdx];
      const urlChanged = prev.url !== inc.url || prev.backupUrl !== inc.backupUrl;
      result[matchIdx] = {
        ...prev,
        url: inc.url,
        backupUrl: inc.backupUrl || prev.backupUrl,
        subtitleUrl: inc.subtitleUrl || prev.subtitleUrl,
        logoUrl: inc.logoUrl || prev.logoUrl,
        category: inc.category || prev.category,
        folder: inc.folder || prev.folder,
        kind: inc.kind || prev.kind,
        description: inc.description || prev.description,
        isLive: typeof inc.isLive === 'boolean' ? inc.isLive : prev.isLive,
      };
      if (urlChanged) updatedCount += 1;
    } else {
      result.push({
        ...inc,
        channelNumber: result.length + 1,
        enabled: inc.enabled !== false,
      });
      addedCount += 1;
    }
  }

  return { merged: result, updatedCount, addedCount };
}

function normalizeJsonChannel(raw: Partial<StreamChannel>, idx: number, globalToken: string): StreamChannel | null {
  if (!raw || typeof raw.url !== 'string' || !/^https?:\/\//i.test(raw.url.trim())) return null;
  const title = (typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : `Channel ${idx + 1}`).slice(0, 48);
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `sync-${idx + 1}`;
  const category: ChannelCategory = VALID_CATEGORIES.includes(raw.category as ChannelCategory)
    ? (raw.category as ChannelCategory)
    : 'Live TV';
  const baseUrl = raw.url.trim();
  const finalUrl = globalToken ? applyStreamTokenToUrl(baseUrl, globalToken) : baseUrl;
  const finalBackup =
    typeof raw.backupUrl === 'string' && /^https?:\/\//i.test(raw.backupUrl.trim())
      ? globalToken
        ? applyStreamTokenToUrl(raw.backupUrl.trim(), globalToken)
        : raw.backupUrl.trim()
      : undefined;

  return {
    id,
    title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : `${category} · Synced`,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    category,
    folder: typeof raw.folder === 'string' ? raw.folder : undefined,
    kind: raw.kind === 'mp4' || finalUrl.toLowerCase().split('?')[0].endsWith('.mp4') ? 'mp4' : 'hls',
    url: finalUrl,
    backupUrl: finalBackup,
    subtitleUrl: typeof raw.subtitleUrl === 'string' && /^https?:\/\//i.test(raw.subtitleUrl) ? raw.subtitleUrl : undefined,
    logoUrl: typeof raw.logoUrl === 'string' && /^https?:\/\//i.test(raw.logoUrl) ? raw.logoUrl : undefined,
    artworkKey: raw.artworkKey || (category === 'Sports' ? 'sports' : category === 'Movies' || category === 'Drama' ? 'movies' : category === 'Kids' ? 'kids' : 'news'),
    channelNumber: typeof raw.channelNumber === 'number' && raw.channelNumber > 0 ? raw.channelNumber : idx + 1,
    year: typeof raw.year === 'string' ? raw.year : undefined,
    duration: typeof raw.duration === 'string' ? raw.duration : raw.isLive === false ? undefined : 'LIVE',
    isLive: typeof raw.isLive === 'boolean' ? raw.isLive : category !== 'Movies' && category !== 'Drama',
    seriesTitle: typeof raw.seriesTitle === 'string' ? raw.seriesTitle : undefined,
    season: typeof raw.season === 'number' ? raw.season : undefined,
    episode: typeof raw.episode === 'number' ? raw.episode : undefined,
    pinned: raw.pinned,
    locked: raw.locked,
    enabled: raw.enabled !== false,
  };
}

export interface GithubSyncResult {
  channels: StreamChannel[];
  epg?: EpgProgram[];
  updatedCount: number;
  addedCount: number;
  tokenApplied: boolean;
  sourceUrl: string;
  syncedAt: string;
}

export async function syncFromGithubSource(
  rawUrlInput: string,
  existingChannels: StreamChannel[],
  epgUrlInput?: string,
): Promise<GithubSyncResult> {
  const sourceUrl = normalizeGithubRawUrl(rawUrlInput);
  if (!/^https?:\/\//i.test(sourceUrl)) {
    throw new Error('Enter a valid GitHub raw URL or owner/repo/branch/file path.');
  }

  const res = await fetch(withCacheBuster(sourceUrl), { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Sync failed (HTTP ${res.status}). Check that the GitHub file is public.`);
  }
  const text = await res.text();
  const trimmed = text.trim();

  let incoming: StreamChannel[] = [];
  let epg: EpgProgram[] | undefined;
  let tokenApplied = false;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as RemoteManifestPayload | Partial<StreamChannel>[];
    if (Array.isArray(parsed)) {
      incoming = parsed
        .map((item, idx) => normalizeJsonChannel(item, idx, ''))
        .filter((c): c is StreamChannel => Boolean(c));
    } else {
      const globalToken = (parsed.streamToken || parsed.token || '').trim();
      tokenApplied = Boolean(globalToken);
      if (Array.isArray(parsed.channels) && parsed.channels.length) {
        incoming = parsed.channels
          .map((item, idx) => normalizeJsonChannel(item, idx, globalToken))
          .filter((c): c is StreamChannel => Boolean(c));
      } else if (globalToken) {
        // Token-only JSON update: refresh token param across existing streams in place
        incoming = existingChannels.map((ch) => ({
          ...ch,
          url: applyStreamTokenToUrl(ch.url, globalToken),
          backupUrl: ch.backupUrl ? applyStreamTokenToUrl(ch.backupUrl, globalToken) : undefined,
        }));
      }
      if (Array.isArray(parsed.epg) && parsed.epg.length) {
        epg = parsed.epg;
      }
    }
  } else {
    incoming = parseM3uPlaylist(trimmed, existingChannels.length + 1);
  }

  if (!incoming.length) {
    throw new Error('No valid streams or token updates found at that GitHub URL.');
  }

  const { merged, updatedCount, addedCount } = mergeSyncedChannels(existingChannels, incoming);

  // Optional remote XMLTV EPG auto-sync
  const normalizedEpgUrl = normalizeGithubRawUrl(epgUrlInput || '');
  if (normalizedEpgUrl && /^https?:\/\//i.test(normalizedEpgUrl)) {
    try {
      const epgRes = await fetch(withCacheBuster(normalizedEpgUrl), { cache: 'no-store' });
      if (epgRes.ok) {
        const xml = await epgRes.text();
        const parsedEpg = parseXmltvEpg(xml, merged);
        if (parsedEpg.length) epg = parsedEpg;
      }
    } catch { /* keep existing EPG if remote XMLTV fails */ }
  }

  return {
    channels: merged,
    epg,
    updatedCount,
    addedCount,
    tokenApplied,
    sourceUrl,
    syncedAt: new Date().toISOString(),
  };
}
