import { gzipSync, strToU8, zipSync } from 'fflate';
import { ARTWORK_ASSETS } from '../data/defaults';
import type { CustomBranding, EpgProgram, StreamChannel, UserProfile, WebOsAppConfig } from '../types/webos';
import {
  generateAppInfoJson,
  generateControlFile,
  generateReadmeMd,
  generateTvAppJs,
  generateTvIndexHtml,
  generateTvStyleCss,
  getIpkFilename,
  getZipFilename,
  sanitizeAppId,
} from './webosTemplates';

interface TarEntry {
  name: string;
  content?: Uint8Array;
  isDir?: boolean;
  mode?: number;
}

function writeAscii(target: Uint8Array, offset: number, str: string, length: number): void {
  for (let i = 0; i < length; i++) {
    target[offset + i] = i < str.length ? str.charCodeAt(i) & 0x7f : 0;
  }
}

function writeOctal(target: Uint8Array, offset: number, value: number, length: number): void {
  const str = value.toString(8).padStart(length - 1, '0');
  writeAscii(target, offset, str.slice(-(length - 1)), length - 1);
  target[offset + length - 1] = 0;
}

function buildTar(entries: TarEntry[]): Uint8Array {
  const blocks: Uint8Array[] = [];
  const mtime = Math.floor(Date.now() / 1000);

  for (const entry of entries) {
    const isDir = Boolean(entry.isDir);
    const data = isDir ? new Uint8Array(0) : (entry.content ?? new Uint8Array(0));
    const header = new Uint8Array(512);
    const cleanName = isDir && !entry.name.endsWith('/') ? `${entry.name}/` : entry.name;

    writeAscii(header, 0, cleanName, 100);
    writeOctal(header, 100, entry.mode ?? (isDir ? 0o755 : 0o644), 8);
    writeOctal(header, 108, 0, 8);
    writeOctal(header, 116, 0, 8);
    writeOctal(header, 124, data.length, 12);
    writeOctal(header, 136, mtime, 12);
    writeAscii(header, 148, '        ', 8);
    header[156] = isDir ? '5'.charCodeAt(0) : '0'.charCodeAt(0);
    writeAscii(header, 257, 'ustar', 6);
    header[262] = 0;
    writeAscii(header, 263, '00', 2);
    writeAscii(header, 265, 'root', 32);
    writeAscii(header, 297, 'root', 32);

    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    writeAscii(header, 148, sum.toString(8).padStart(6, '0'), 6);
    header[154] = 0;
    header[155] = 32;

    blocks.push(header);
    if (data.length > 0) {
      blocks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad > 0) blocks.push(new Uint8Array(pad));
    }
  }

  blocks.push(new Uint8Array(1024));
  const totalLength = blocks.reduce((acc, b) => acc + b.length, 0);
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const b of blocks) {
    out.set(b, cursor);
    cursor += b.length;
  }
  return out;
}

function buildArArchive(members: { name: string; data: Uint8Array }[]): Uint8Array {
  const magic = strToU8('!<arch>\n');
  const mtime = Math.floor(Date.now() / 1000).toString();
  const chunks: Uint8Array[] = [magic];

  for (const member of members) {
    const headerStr =
      member.name.padEnd(16, ' ').slice(0, 16) +
      mtime.padEnd(12, ' ').slice(0, 12) +
      '0'.padEnd(6, ' ') +
      '0'.padEnd(6, ' ') +
      '100644'.padEnd(8, ' ') +
      member.data.length.toString().padEnd(10, ' ').slice(0, 10) +
      '`\n';
    chunks.push(strToU8(headerStr));
    chunks.push(member.data);
    if (member.data.length % 2 === 1) chunks.push(new Uint8Array([0x0a]));
  }

  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const result = new Uint8Array(totalLength);
  let cursor = 0;
  for (const c of chunks) {
    result.set(c, cursor);
    cursor += c.length;
  }
  return result;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not export PNG.'));
        return;
      }
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
    }, 'image/png');
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
): void {
  const ir = img.width / Math.max(1, img.height);
  const cr = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (ir > cr) {
    sw = img.height * cr;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / cr;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

export function renderIconCanvas(
  size: number,
  title: string,
  accentColor: string,
  bgColor: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const accent = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#F26422';
  const bg = /^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : '#0E1014';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const pad = Math.round(size * 0.1);
  const inner = size - pad * 2;
  const grad = ctx.createLinearGradient(pad, pad, size - pad, size - pad);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, '#C44512');
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, pad, pad, inner, inner, Math.round(size * 0.22));
  ctx.fill();

  const letter = (title.trim() || 'T').charAt(0).toUpperCase();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(size * 0.5)}px "Outfit", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, size / 2, size / 2 + Math.round(size * 0.03));
  return canvas;
}

async function renderIconBytes(
  size: number,
  config: WebOsAppConfig,
  branding?: CustomBranding,
): Promise<Uint8Array> {
  if (branding?.logoDataUrl) {
    try {
      const img = await loadImage(branding.logoDataUrl);
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = config.bgColor || '#0E1014';
        ctx.fillRect(0, 0, size, size);
        drawCover(ctx, img, size, size);
        return canvasToPngBytes(c);
      }
    } catch { /* fallback to generated monogram */ }
  }
  return canvasToPngBytes(renderIconCanvas(size, config.title, config.accentColor, config.bgColor));
}

async function renderSplashBytes(
  config: WebOsAppConfig,
  branding?: CustomBranding,
): Promise<Uint8Array> {
  const [w, h] = config.resolution === '1920x1080' ? [1920, 1080] : [1280, 720];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array(0);

  if (branding?.splashDataUrl) {
    try {
      const img = await loadImage(branding.splashDataUrl);
      drawCover(ctx, img, w, h);
      return canvasToPngBytes(canvas);
    } catch { /* fallback */ }
  }

  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#F26422';
  const bg = /^#[0-9a-fA-F]{6}$/.test(config.bgColor) ? config.bgColor : '#0E1014';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.02, w * 0.5, h * 0.45, w * 0.42);
  glow.addColorStop(0, 'rgba(242, 100, 34, 0.24)');
  glow.addColorStop(1, 'rgba(14, 16, 20, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const boxSize = Math.round(h * 0.14);
  const bx = Math.round(w / 2 - boxSize / 2);
  const by = Math.round(h * 0.34);
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, bx, by, boxSize, boxSize, Math.round(boxSize * 0.24));
  ctx.fill();

  const letter = (config.title.trim() || 'T').charAt(0).toUpperCase();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(boxSize * 0.55)}px "Outfit", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, w / 2, by + boxSize / 2 + 2);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(h * 0.068)}px "Outfit", "Helvetica Neue", Arial, sans-serif`;
  ctx.fillText(config.title.trim() || 'Toffee TV', w / 2, by + boxSize + Math.round(h * 0.085));

  ctx.fillStyle = '#9BA3B4';
  ctx.font = `400 ${Math.round(h * 0.026)}px "DM Sans", "Helvetica Neue", Arial, sans-serif`;
  const ver = (config.version || '4.1.0').trim().replace(/[^0-9.]/g, '') || '4.1.0';
  ctx.fillText(`LG 32LM636BPTB · webOS 5 · v${ver}`, w / 2, by + boxSize + Math.round(h * 0.14));

  return canvasToPngBytes(canvas);
}

async function fetchOfflinePosters(enabled: boolean): Promise<{ name: string; bytes: Uint8Array }[]> {
  if (!enabled) return [];
  const entries = Object.entries(ARTWORK_ASSETS) as [string, string][];
  const out: { name: string; bytes: Uint8Array }[] = [];
  await Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        out.push({ name: `poster_${key}.jpg`, bytes: new Uint8Array(buf) });
      } catch {
        // Skip silently if asset cannot be fetched
      }
    }),
  );
  return out;
}

export interface BuiltPackageResult {
  bytes: Uint8Array;
  filename: string;
  sizeBytes: number;
}

export interface PackageExtras {
  epg?: EpgProgram[];
  profiles?: UserProfile[];
  branding?: CustomBranding;
}

async function collectAssets(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  extras?: PackageExtras,
) {
  const [icon80, icon130, splash, posters] = await Promise.all([
    renderIconBytes(80, config, extras?.branding),
    renderIconBytes(130, config, extras?.branding),
    renderSplashBytes(config, extras?.branding),
    fetchOfflinePosters(config.bundleOfflinePosters),
  ]);

  const appInfo = strToU8(generateAppInfoJson(config));
  const indexHtml = strToU8(generateTvIndexHtml(config));
  const styleCss = strToU8(generateTvStyleCss(config));
  const appJs = strToU8(generateTvAppJs(config, channels, extras?.epg, extras?.profiles));
  const readme = strToU8(generateReadmeMd(config));

  const posterBytes = posters.reduce((acc, p) => acc + p.bytes.length, 0);
  const totalBytes =
    icon80.length +
    icon130.length +
    splash.length +
    appInfo.length +
    indexHtml.length +
    styleCss.length +
    appJs.length +
    readme.length +
    posterBytes;

  return {
    icon80,
    icon130,
    splash,
    posters,
    appInfo,
    indexHtml,
    styleCss,
    appJs,
    readme,
    installedSizeKb: Math.max(48, Math.ceil(totalBytes / 1024)),
  };
}

export async function buildWebOsIpk(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  extras?: PackageExtras,
): Promise<BuiltPackageResult> {
  const id = sanitizeAppId(config.id);
  const assets = await collectAssets(config, channels, extras);

  const debianBinary = strToU8('2.0\n');
  const controlText = strToU8(generateControlFile(config, assets.installedSizeKb));
  const controlTar = buildTar([
    { name: './', isDir: true, mode: 0o755 },
    { name: './control', content: controlText, mode: 0o644 },
  ]);
  const controlTarGz = gzipSync(controlTar, { level: 6 });

  const baseDir = `./usr/palm/applications/${id}`;
  const tarEntries: TarEntry[] = [
    { name: './', isDir: true, mode: 0o755 },
    { name: './usr/', isDir: true, mode: 0o755 },
    { name: './usr/palm/', isDir: true, mode: 0o755 },
    { name: './usr/palm/applications/', isDir: true, mode: 0o755 },
    { name: `${baseDir}/`, isDir: true, mode: 0o755 },
    { name: `${baseDir}/appinfo.json`, content: assets.appInfo, mode: 0o644 },
    { name: `${baseDir}/index.html`, content: assets.indexHtml, mode: 0o644 },
    { name: `${baseDir}/style.css`, content: assets.styleCss, mode: 0o644 },
    { name: `${baseDir}/app.js`, content: assets.appJs, mode: 0o644 },
    { name: `${baseDir}/icon.png`, content: assets.icon80, mode: 0o644 },
    { name: `${baseDir}/largeIcon.png`, content: assets.icon130, mode: 0o644 },
    { name: `${baseDir}/splash.png`, content: assets.splash, mode: 0o644 },
  ];

  if (assets.posters.length > 0) {
    tarEntries.push({ name: `${baseDir}/assets/`, isDir: true, mode: 0o755 });
    for (const poster of assets.posters) {
      tarEntries.push({
        name: `${baseDir}/assets/${poster.name}`,
        content: poster.bytes,
        mode: 0o644,
      });
    }
  }

  const dataTarGz = gzipSync(buildTar(tarEntries), { level: 6 });
  const ipkBytes = buildArArchive([
    { name: 'debian-binary', data: debianBinary },
    { name: 'control.tar.gz', data: controlTarGz },
    { name: 'data.tar.gz', data: dataTarGz },
  ]);

  return {
    bytes: ipkBytes,
    filename: getIpkFilename(config),
    sizeBytes: ipkBytes.length,
  };
}

export async function buildWebOsSourceZip(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  extras?: PackageExtras,
): Promise<BuiltPackageResult> {
  const id = sanitizeAppId(config.id);
  const assets = await collectAssets(config, channels, extras);

  const files: Record<string, Uint8Array> = {
    [`${id}/appinfo.json`]: assets.appInfo,
    [`${id}/index.html`]: assets.indexHtml,
    [`${id}/style.css`]: assets.styleCss,
    [`${id}/app.js`]: assets.appJs,
    [`${id}/icon.png`]: assets.icon80,
    [`${id}/largeIcon.png`]: assets.icon130,
    [`${id}/splash.png`]: assets.splash,
    ['README-INSTALL.md']: assets.readme,
  };

  for (const poster of assets.posters) {
    files[`${id}/assets/${poster.name}`] = poster.bytes;
  }

  const zipped = zipSync(files, { level: 6 });
  return {
    bytes: zipped,
    filename: getZipFilename(config),
    sizeBytes: zipped.length,
  };
}

export function triggerBinaryDownload(bytes: Uint8Array, filename: string, mimeType: string): void {
  const bufferCopy = new Uint8Array(bytes.byteLength);
  bufferCopy.set(bytes);
  const blob = new Blob([bufferCopy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
