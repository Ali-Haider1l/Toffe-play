import type { EpgProgram, StreamChannel, StreamHealthStatus } from '../types/webos';
import { parseM3uPlaylist, exportChannelsToM3u } from './m3uParser';

export { parseM3uPlaylist, exportChannelsToM3u };

/**
 * Parses XMLTV timestamp format (YYYYMMDDHHmmss +0000) into epoch milliseconds.
 */
function parseXmltvDate(raw: string): number {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/);
  if (!m) return Date.now();
  const [, y, mo, d, h, mi, s = '00', tz = '+0000'] = m;
  const isoTz = `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const parsed = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${isoTz}`);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/**
 * Parses an XMLTV (.xml) EPG document into normalized EpgProgram entries.
 */
export function parseXmltvEpg(xmlText: string, channels: StreamChannel[]): EpgProgram[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const chMap = new Map<string, string>();
  channels.forEach((c) => {
    chMap.set(c.id.toLowerCase(), c.id);
    chMap.set(c.title.toLowerCase(), c.id);
  });

  // Also map <channel id="..."><display-name>...</display-name></channel>
  doc.querySelectorAll('channel').forEach((node) => {
    const xmlId = (node.getAttribute('id') || '').trim();
    const disp = (node.querySelector('display-name')?.textContent || '').trim().toLowerCase();
    const matched = chMap.get(disp) || chMap.get(xmlId.toLowerCase());
    if (xmlId && matched) chMap.set(xmlId.toLowerCase(), matched);
  });

  const programs: EpgProgram[] = [];
  doc.querySelectorAll('programme').forEach((node, idx) => {
    const rawCh = (node.getAttribute('channel') || '').trim().toLowerCase();
    const startRaw = node.getAttribute('start') || '';
    const stopRaw = node.getAttribute('stop') || '';
    const title = (node.querySelector('title')?.textContent || '').trim();
    if (!title) return;

    const mappedChannelId = chMap.get(rawCh) || (channels[0]?.id ?? rawCh);
    programs.push({
      id: `xmltv-${Date.now()}-${idx}`,
      channelId: mappedChannelId,
      title: title.slice(0, 80),
      description: (node.querySelector('desc')?.textContent || '').trim().slice(0, 240),
      start: parseXmltvDate(startRaw),
      end: parseXmltvDate(stopRaw),
    });
  });

  return programs;
}

/**
 * Converts SRT subtitle text into browser/webOS-native WebVTT format.
 */
export function srtToWebVtt(raw: string): string {
  const trimmed = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (trimmed.startsWith('WEBVTT')) return trimmed;
  const converted = trimmed.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${converted}\n`;
}

/**
 * Deduplicates channels by normalized stream URL, keeping the first occurrence.
 */
export function mergeDuplicateChannels(channels: StreamChannel[]): {
  merged: StreamChannel[];
  removedCount: number;
} {
  const seen = new Set<string>();
  const merged: StreamChannel[] = [];
  for (const ch of channels) {
    const key = ch.url.trim().toLowerCase().replace(/\/+$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...ch, channelNumber: merged.length + 1 });
  }
  return { merged, removedCount: channels.length - merged.length };
}

/**
 * Non-blocking stream health check (returns online / cors / offline + latency).
 */
export async function checkStreamHealth(
  url: string,
  timeoutMs = 5000,
): Promise<{ status: StreamHealthStatus; latencyMs: number }> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal, cache: 'no-store' });
    const latencyMs = Math.round(performance.now() - started);
    if (res.ok || res.status === 206) {
      return { status: 'online', latencyMs };
    }
    return { status: 'offline', latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'offline', latencyMs };
    }
    // Browsers raise TypeError on opaque CORS failures even when stream works on LG webOS TV.
    return { status: 'cors', latencyMs };
  } finally {
    window.clearTimeout(timer);
  }
}

export function estimateStorageBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) || '';
      const v = window.localStorage.getItem(k) || '';
      total += k.length + v.length;
    }
  } catch { /* ignore */ }
  return total * 2; // UTF-16 approximate bytes
}
