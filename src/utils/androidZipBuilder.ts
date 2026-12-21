import { strToU8, zipSync } from 'fflate';
import type { CustomBranding, EpgProgram, StreamChannel, WebOsAppConfig } from '../types/webos';
import {
  generateAndroidProjectFiles,
  getAndroidZipFilename,
} from './androidTemplates';
import { renderIconCanvas, type BuiltPackageResult } from './ipkBuilder';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not encode PNG'));
        return;
      }
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
    }, 'image/png');
  });
}

async function renderLauncherPng(
  size: number,
  config: WebOsAppConfig,
  branding?: CustomBranding,
): Promise<Uint8Array> {
  if (branding?.logoDataUrl) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(config.bgColor) ? config.bgColor : '#0E1014';
        ctx.fillRect(0, 0, size, size);
        const img = await loadImage(branding.logoDataUrl);
        ctx.drawImage(img, 0, 0, size, size);
        return canvasToPngBytes(canvas);
      }
    } catch { /* fallback to generated emblem */ }
  }
  const src = renderIconCanvas(size, config.title, config.accentColor, config.bgColor);
  return canvasToPngBytes(src);
}

async function renderTvBannerPng(
  config: WebOsAppConfig,
  branding?: CustomBranding,
): Promise<Uint8Array> {
  const w = 320;
  const h = 180;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  if (branding?.splashDataUrl) {
    try {
      const img = await loadImage(branding.splashDataUrl);
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return canvasToPngBytes(canvas);
    } catch { /* fallback */ }
  }

  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#F26422';
  const bg = /^#[0-9a-fA-F]{6}$/.test(config.bgColor) ? config.bgColor : '#0E1014';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.25, h * 0.5, 10, w * 0.25, h * 0.5, 160);
  glow.addColorStop(0, `${accent}44`);
  glow.addColorStop(1, 'rgba(14,16,20,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Emblem
  ctx.fillStyle = accent;
  ctx.fillRect(28, 62, 56, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Outfit", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((config.title.trim() || 'T').charAt(0).toUpperCase(), 56, 91);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px "Outfit", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText((config.title.trim() || 'Toffee TV').slice(0, 14), 100, 82);
  ctx.fillStyle = '#9BA3B4';
  ctx.font = '400 12px "DM Sans", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('Android TV · ExoPlayer', 100, 108);

  return canvasToPngBytes(canvas);
}

export async function buildAndroidProjectZip(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  epg: EpgProgram[],
  branding?: CustomBranding,
): Promise<BuiltPackageResult> {
  const files = generateAndroidProjectFiles(config, channels, epg);
  const entries: Record<string, Uint8Array> = {};

  for (const file of files) {
    entries[file.zipPath] = strToU8(file.content);
  }

  // Generate launcher icons for mdpi..xxxhdpi + Android TV 320x180 banner
  const [mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi, banner] = await Promise.all([
    renderLauncherPng(48, config, branding),
    renderLauncherPng(72, config, branding),
    renderLauncherPng(96, config, branding),
    renderLauncherPng(144, config, branding),
    renderLauncherPng(192, config, branding),
    renderTvBannerPng(config, branding),
  ]);

  entries['app/src/main/res/mipmap-mdpi/ic_launcher.png'] = mdpi;
  entries['app/src/main/res/mipmap-hdpi/ic_launcher.png'] = hdpi;
  entries['app/src/main/res/mipmap-xhdpi/ic_launcher.png'] = xhdpi;
  entries['app/src/main/res/mipmap-xxhdpi/ic_launcher.png'] = xxhdpi;
  entries['app/src/main/res/mipmap-xxxhdpi/ic_launcher.png'] = xxxhdpi;
  entries['app/src/main/res/drawable-xhdpi/tv_banner.png'] = banner;

  const zipped = zipSync(entries, { level: 6 });
  return {
    bytes: zipped,
    filename: getAndroidZipFilename(config),
    sizeBytes: zipped.byteLength,
  };
}
