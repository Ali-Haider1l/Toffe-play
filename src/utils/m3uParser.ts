import type { ChannelCategory, ChannelKind, StreamChannel } from '../types/webos';

function mapGroupToCategory(rawGroup: string): ChannelCategory {
  const g = rawGroup.toLowerCase();
  if (g.includes('sport') || g.includes('cricket') || g.includes('football')) return 'Sports';
  if (g.includes('movie') || g.includes('cinema') || g.includes('film')) return 'Movies';
  if (g.includes('drama') || g.includes('natok') || g.includes('series')) return 'Drama';
  if (g.includes('news')) return 'News';
  if (g.includes('music') || g.includes('song')) return 'Music';
  if (g.includes('kid') || g.includes('cartoon') || g.includes('anim')) return 'Kids';
  if (g.includes('entertain') || g.includes('general')) return 'Entertainment';
  if (g.includes('live') || g.includes('tv')) return 'Live TV';
  return 'Custom';
}

function detectStreamKind(url: string): ChannelKind {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mkv')) return 'mp4';
  return 'hls';
}

function extractAttr(line: string, attr: string): string {
  const regex = new RegExp(`${attr}="([^"]*)"`, 'i');
  const match = line.match(regex);
  return match ? match[1].trim() : '';
}

function artworkForCategory(category: ChannelCategory): StreamChannel['artworkKey'] {
  if (category === 'Sports') return 'sports';
  if (category === 'Movies' || category === 'Drama') return 'movies';
  if (category === 'Kids') return 'kids';
  if (category === 'News' || category === 'Live TV' || category === 'Entertainment') return 'news';
  return 'hero';
}

export function parseM3uPlaylist(text: string, startingNumber = 1): StreamChannel[] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const results: StreamChannel[] = [];
  let pendingInfo: string | null = null;
  let counter = startingNumber;

  for (const line of lines) {
    if (line.startsWith('#EXTINF')) {
      pendingInfo = line;
      continue;
    }
    if (line.startsWith('#')) {
      continue;
    }
    if (!/^https?:\/\//i.test(line)) {
      pendingInfo = null;
      continue;
    }

    let title = `Channel ${counter}`;
    let groupTitle = 'Live TV';
    let logoUrl = '';
    let chNo = counter;

    if (pendingInfo) {
      const commaIdx = pendingInfo.indexOf(',');
      const metaPart = commaIdx >= 0 ? pendingInfo.slice(0, commaIdx) : pendingInfo;
      const namePart = commaIdx >= 0 ? pendingInfo.slice(commaIdx + 1).trim() : '';

      const tvgId = extractAttr(metaPart, 'tvg-id');
      const tvgName = extractAttr(metaPart, 'tvg-name');
      const tvgGroup = extractAttr(metaPart, 'group-title');
      const tvgLogo = extractAttr(metaPart, 'tvg-logo');
      const tvgChno = extractAttr(metaPart, 'tvg-chno');

      title = namePart || tvgName || title;
      if (tvgGroup) groupTitle = tvgGroup;
      if (tvgLogo && /^https?:\/\//i.test(tvgLogo)) logoUrl = tvgLogo;
      const parsedChno = Number(tvgChno);
      if (Number.isFinite(parsedChno) && parsedChno > 0) chNo = Math.round(parsedChno);

      const category = mapGroupToCategory(groupTitle);
      const kind = detectStreamKind(line);
      const isLive = category !== 'Movies' && category !== 'Drama';
      const rawId = tvgId || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `ch-${counter}`;

      results.push({
        id: rawId,
        title: title.slice(0, 48),
        subtitle: groupTitle ? `${groupTitle} · ${kind.toUpperCase()}` : `${category} stream`,
        description: `Imported ${kind.toUpperCase()} stream in ${category}. Plays directly inside the built-in TV video player.`,
        category,
        folder: groupTitle || undefined,
        kind,
        url: line,
        logoUrl: logoUrl || undefined,
        artworkKey: artworkForCategory(category),
        channelNumber: chNo,
        duration: isLive ? 'LIVE' : undefined,
        isLive,
        enabled: true,
      });

      counter += 1;
      pendingInfo = null;
      continue;
    }

    const category = mapGroupToCategory(groupTitle);
    const kind = detectStreamKind(line);
    const isLive = category !== 'Movies' && category !== 'Drama';

    results.push({
      id: `m3u-${counter}`,
      title: title.slice(0, 48),
      subtitle: groupTitle ? `${groupTitle} · ${kind.toUpperCase()}` : `${category} stream`,
      description: `Imported ${kind.toUpperCase()} stream in ${category}. Plays directly inside the built-in TV video player.`,
      category,
      folder: groupTitle || undefined,
      kind,
      url: line,
      logoUrl: logoUrl || undefined,
      artworkKey: artworkForCategory(category),
      channelNumber: chNo,
      duration: isLive ? 'LIVE' : undefined,
      isLive,
      enabled: true,
    });

    counter += 1;
    pendingInfo = null;
  }

  return results;
}

export function exportChannelsToM3u(channels: StreamChannel[]): string {
  const lines: string[] = ['#EXTM3U'];
  channels.forEach((ch, idx) => {
    const num = ch.channelNumber ?? idx + 1;
    const logoAttr = ch.logoUrl ? ` tvg-logo="${ch.logoUrl}"` : '';
    const groupVal = ch.folder || ch.category;
    lines.push(
      `#EXTINF:-1 tvg-id="${ch.id}" tvg-name="${ch.title.replace(/"/g, "'")}" tvg-chno="${num}" group-title="${groupVal}"${logoAttr},${ch.title}`,
    );
    lines.push(ch.url);
  });
  return lines.join('\n') + '\n';
}
