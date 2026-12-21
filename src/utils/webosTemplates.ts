import { DEFAULT_PROFILES, LG_TV_PROFILE, buildDefaultEpg } from '../data/defaults';
import { TV_I18N } from '../data/i18n';
import type {
  EpgProgram,
  GeneratedTextFile,
  StreamChannel,
  UserProfile,
  WebOsAppConfig,
} from '../types/webos';

export function sanitizeAppId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '');
  return cleaned && cleaned.includes('.') ? cleaned : 'com.toffeelive.webos.tv';
}

export function sanitizeVersion(raw: string): string {
  const match = raw.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  return match ? match[0] : '4.1.0';
}

export function getIpkFilename(config: WebOsAppConfig): string {
  return `${sanitizeAppId(config.id)}_${sanitizeVersion(config.version)}_all.ipk`;
}

export function getZipFilename(config: WebOsAppConfig): string {
  return `${sanitizeAppId(config.id)}_${sanitizeVersion(config.version)}_source.zip`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function generateAppInfoJson(config: WebOsAppConfig): string {
  const id = sanitizeAppId(config.id);
  const version = sanitizeVersion(config.version);
  return JSON.stringify(
    {
      id,
      version,
      vendor: config.vendor.trim() || 'Personal TV App',
      type: 'web',
      main: 'index.html',
      title: config.title.trim() || 'Toffee TV',
      appDescription:
        config.description.trim() ||
        'Flagship self-contained Smart TV OTT app for LG webOS 5',
      icon: 'icon.png',
      largeIcon: 'largeIcon.png',
      splashBackground: 'splash.png',
      bgColor: config.bgColor,
      iconColor: config.accentColor,
      resolution: config.resolution,
      disableBackHistoryAPI: config.disableBackHistoryAPI,
      handlesRelaunch: config.handlesRelaunch,
      supportQuickStart: config.supportQuickStart,
      transparent: false,
      visible: true,
      noSplashOnLaunch: false,
      requiredPermissions: ['time.query'],
    },
    null,
    2,
  );
}

export function generateControlFile(config: WebOsAppConfig, installedSizeKb: number): string {
  const id = sanitizeAppId(config.id);
  const version = sanitizeVersion(config.version);
  const vendor = (config.vendor.trim() || 'Personal TV App').replace(/[\r\n]/g, ' ');
  const description = (config.description.trim() || 'LG webOS 5 Smart TV OTT app').replace(/[\r\n]/g, ' ');
  return [
    `Package: ${id}`,
    `Version: ${version}`,
    'Section: misc',
    'Priority: optional',
    'Architecture: all',
    `Installed-Size: ${Math.max(64, Math.round(installedSizeKb))}`,
    `Maintainer: ${vendor} <local@webos.tv>`,
    `Description: ${description}`,
    'webOS-Package-Format-Version: 2',
    'webOS-Packager-Version: 1.12.0',
    '',
  ].join('\n');
}

export function generateTvIndexHtml(config: WebOsAppConfig): string {
  const title = escapeHtml(config.title.trim() || 'Toffee TV');
  const [width, height] = config.resolution === '1920x1080' ? [1920, 1080] : [1280, 720];
  return `<!DOCTYPE html>
<html lang="${config.language === 'bn' ? 'bn' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, height=${height}, user-scalable=no" />
  <title>${title}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body class="${config.liteMode ? 'lite-mode' : ''}">
  <div id="app" class="app-shell">
    <aside id="sidebar" class="sidebar">
      <div class="sb-brand">
        <span class="sb-mark">${title.charAt(0).toUpperCase()}</span>
        <span class="sb-name">${title}</span>
      </div>
      <nav class="sb-nav" id="sb-nav"></nav>
      <div class="sb-footer">
        <div id="sb-profile" class="sb-profile">Family</div>
        <div id="sb-clock" class="sb-clock">--:--</div>
        <div class="sb-model">${LG_TV_PROFILE.model}</div>
      </div>
    </aside>

    <main id="content" class="content">
      <div id="view-container" class="view-container"></div>
    </main>

    <!-- Full-Screen Built-In Player -->
    <div id="player-screen" class="player-screen hidden">
      <video id="native-video" class="native-video" playsinline autoplay></video>
      <div id="radio-screen" class="radio-screen hidden">
        <div class="radio-clock" id="radio-clock">--:--</div>
        <div class="radio-title" id="radio-title">Audio Only</div>
        <div class="radio-sub">Audio-Only / Dimmed Power-Save Mode</div>
      </div>
      <div id="player-drawer" class="player-drawer hidden">
        <div class="drawer-head">Channels</div>
        <div id="drawer-list" class="drawer-list"></div>
      </div>
      <div id="player-info-box" class="player-info-box hidden"></div>
      <div id="next-ep-banner" class="next-ep-banner hidden">
        <span id="next-ep-text">Next episode in 10s</span>
        <button id="btn-next-ep-now" class="tv-btn tv-btn-primary" data-focus="true" type="button">Play Next</button>
        <button id="btn-next-ep-cancel" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Cancel</button>
      </div>
      <div id="player-osd" class="player-osd">
        <div class="osd-top">
          <div class="osd-meta">
            <span id="player-chno" class="osd-chno"></span>
            <h2 id="player-title" class="osd-title">Playing</h2>
            <p id="player-status" class="osd-status">Connecting...</p>
          </div>
          <div class="osd-actions">
            <button id="btn-pl-drawer" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Channels</button>
            <button id="btn-pl-info" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Info</button>
            <button id="btn-pl-fav" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Save</button>
            <button id="btn-pl-aspect" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Fit</button>
            <button id="btn-pl-radio" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Radio</button>
            <button id="btn-pl-back" class="tv-btn tv-btn-primary" data-focus="true" type="button">Back</button>
          </div>
        </div>
        <div class="osd-bottom">
          <div class="osd-controls">
            <button id="btn-pl-recall" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Recall</button>
            <button id="btn-pl-prev" class="tv-btn tv-btn-secondary" data-focus="true" type="button">CH-</button>
            <button id="btn-pl-rw" class="tv-btn tv-btn-secondary" data-focus="true" type="button">-10s</button>
            <button id="btn-pl-toggle" class="tv-btn tv-btn-primary" data-focus="true" type="button">Pause</button>
            <button id="btn-pl-ff" class="tv-btn tv-btn-secondary" data-focus="true" type="button">+10s</button>
            <button id="btn-pl-next" class="tv-btn tv-btn-secondary" data-focus="true" type="button">CH+</button>
            <button id="btn-pl-speed" class="tv-btn tv-btn-secondary" data-focus="true" type="button">1x</button>
            <button id="btn-pl-loop" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Loop</button>
            <button id="btn-pl-sleep" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Sleep</button>
            <button id="btn-pl-level" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Level</button>
            <button id="btn-pl-mute" class="tv-btn tv-btn-secondary" data-focus="true" type="button">Mute</button>
          </div>
          <div id="player-time" class="osd-time">00:00 / LIVE</div>
        </div>
      </div>
    </div>

    <div id="pin-modal" class="pin-modal hidden">
      <div class="pin-box">
        <div id="pin-title" class="pin-title">Enter 4-digit Parental PIN</div>
        <div id="pin-display" class="pin-display">----</div>
        <div id="pin-pad" class="pin-pad"></div>
      </div>
    </div>
    <div id="digit-osd" class="digit-osd hidden"></div>
    <div id="night-dimmer" class="night-dimmer"></div>
    <div id="reminder-banner" class="reminder-banner hidden"></div>
    <div id="screensaver" class="screensaver hidden">
      <div id="ss-clock" class="ss-clock">--:--</div>
      <div id="ss-date" class="ss-date"></div>
    </div>
    <div id="toast" class="toast hidden" role="status"></div>
  </div>
  <script src="app.js"></script>
</body>
</html>
`;
}

export function generateTvStyleCss(config: WebOsAppConfig): string {
  const isFhd = config.resolution === '1920x1080';
  const s = isFhd ? 1.45 : 1;
  const px = (n: number) => `${Math.round(n * s)}px`;
  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#F26422';
  const bg = /^#[0-9a-fA-F]{6}$/.test(config.bgColor) ? config.bgColor : '#0E1014';

  /* Strict Chromium 68 CSS — zero flex gap, compositor-only transitions */
  return `* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background-color: ${bg}; color: #F4F5F7; font-family: "LG Smart UI", "Helvetica Neue", Arial, sans-serif; }
.hidden { display: none !important; }
.app-shell { position: relative; width: 100%; height: 100%; background-color: ${bg}; }
.lite-mode * { transition: none !important; }

.sidebar { position: absolute; top: 0; left: 0; bottom: 0; width: ${px(206)}; background: #090B0E; border-right: 1px solid rgba(255,255,255,0.08); padding: ${px(18)} ${px(14)}; overflow-y: auto; }
.sb-brand { margin-bottom: ${px(16)}; padding-left: ${px(6)}; }
.sb-mark { display: inline-block; vertical-align: middle; width: ${px(30)}; height: ${px(30)}; line-height: ${px(30)}; text-align: center; border-radius: ${px(8)}; background: ${accent}; color: #FFF; font-weight: 700; font-size: ${px(16)}; margin-right: ${px(9)}; }
.sb-name { display: inline-block; vertical-align: middle; font-size: ${px(16)}; font-weight: 700; color: #FFF; }
.sb-item { display: block; width: 100%; text-align: left; padding: ${px(8)} ${px(12)}; margin-bottom: ${px(3)}; border-radius: ${px(7)}; border: 2px solid transparent; background: transparent; color: #9BA3B4; font-size: ${px(14)}; font-weight: 600; cursor: pointer; }
.sb-item.is-active { background: #191D26; color: #FFF; }
.sb-item.is-focused, .sb-item:focus { outline: none; border-color: ${accent}; color: #FFF; background: #1F2532; }
.sb-footer { position: absolute; left: ${px(18)}; right: ${px(14)}; bottom: ${px(14)}; border-top: 1px solid rgba(255,255,255,0.06); padding-top: ${px(8)}; }
.sb-profile { font-size: ${px(11)}; color: ${accent}; font-weight: 700; }
.sb-clock { font-size: ${px(17)}; font-weight: 700; color: #D6DBE4; }
.sb-model { font-size: ${px(10)}; color: #7D8596; }

.content { position: absolute; top: 0; left: ${px(206)}; right: 0; bottom: 0; overflow-y: auto; padding: ${px(22)} ${px(28)} ${px(34)} ${px(28)}; }
.hero-banner { position: relative; overflow: hidden; padding: ${px(26)} ${px(28)}; border-radius: ${px(12)}; background: linear-gradient(120deg, #1B1F29 0%, #151821 60%, rgba(242,100,34,0.22) 100%); border: 1px solid rgba(255,255,255,0.09); margin-bottom: ${px(20)}; }
.hero-bg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.36; }
.hero-inner { position: relative; z-index: 2; }
.hero-kicker { font-size: ${px(12)}; font-weight: 600; color: ${accent}; margin-bottom: ${px(6)}; }
.hero-title { font-size: ${px(30)}; font-weight: 700; color: #FFF; margin-bottom: ${px(8)}; }
.hero-desc { font-size: ${px(14)}; color: #C5CBD8; margin-bottom: ${px(16)}; max-width: ${px(620)}; line-height: 1.45; }
.hero-actions .tv-btn { margin-right: ${px(10)}; }

.tv-btn { display: inline-block; font-size: ${px(13)}; font-weight: 600; padding: ${px(8)} ${px(16)}; border-radius: ${px(7)}; border: 2px solid transparent; cursor: pointer; }
.tv-btn-primary { background: ${accent}; color: #FFF; }
.tv-btn-secondary { background: #202531; color: #F4F5F7; border-color: rgba(255,255,255,0.12); }
.tv-btn.is-focused, .tv-btn:focus { outline: none; border-color: #FFF; transform: scale(1.03); }

.section-header { overflow: hidden; margin-bottom: ${px(10)}; margin-top: ${px(8)}; }
.section-title { float: left; font-size: ${px(17)}; font-weight: 700; color: #FFF; }
.section-meta { float: right; font-size: ${px(12)}; color: #8F96A6; }

.filter-bar { margin-bottom: ${px(14)}; font-size: 0; }
.filter-btn { display: inline-block; margin-right: ${px(6)}; margin-bottom: ${px(6)}; padding: ${px(6)} ${px(13)}; border-radius: ${px(6)}; border: 2px solid rgba(255,255,255,0.1); background: #161A22; color: #B4BAC6; font-size: ${px(12)}; font-weight: 600; cursor: pointer; }
.filter-btn.is-active { background: ${accent}; border-color: ${accent}; color: #FFF; }
.filter-btn.is-focused, .filter-btn:focus { outline: none; border-color: #FFF; }

.channel-grid { font-size: 0; margin-bottom: ${px(16)}; }
.channel-card { display: inline-block; vertical-align: top; width: 31.6%; margin-right: 2.5%; margin-bottom: ${px(12)}; padding: ${px(14)}; border-radius: ${px(10)}; background: #161A22; border: 2px solid rgba(255,255,255,0.08); text-align: left; color: #F4F5F7; cursor: pointer; }
.channel-card:nth-child(3n) { margin-right: 0; }
.channel-card.is-focused, .channel-card:focus { outline: none; background: #1F2533; border-color: ${accent}; transform: scale(1.02); }
.card-poster { width: 100%; height: ${px(88)}; object-fit: cover; border-radius: ${px(6)}; margin-bottom: ${px(8)}; background: #0E1014; }
.card-top { overflow: hidden; margin-bottom: ${px(6)}; }
.card-chno { float: left; font-size: ${px(11)}; font-weight: 700; color: ${accent}; }
.card-kind { float: right; font-size: ${px(11)}; color: #9BA3B4; }
.card-title { font-size: ${px(15)}; font-weight: 700; color: #FFF; margin-bottom: ${px(3)}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card-sub { font-size: ${px(11)}; color: #9AA3B5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card-progress { height: ${px(3)}; background: rgba(255,255,255,0.12); margin-top: ${px(8)}; border-radius: 9px; overflow: hidden; }
.card-progress-fill { height: 100%; background: ${accent}; }

.epg-row { padding: ${px(14)} ${px(16)}; border-radius: ${px(10)}; background: #161A22; border: 1px solid rgba(255,255,255,0.08); margin-bottom: ${px(10)}; overflow: hidden; }
.epg-left { float: left; width: 68%; }
.epg-right { float: right; text-align: right; }
.epg-ch { font-size: ${px(12)}; font-weight: 700; color: ${accent}; margin-bottom: ${px(3)}; }
.epg-title { font-size: ${px(15)}; font-weight: 700; color: #FFF; margin-bottom: ${px(3)}; }
.epg-next { font-size: ${px(12)}; color: #9BA3B4; }

.detail-panel { padding: ${px(24)}; border-radius: ${px(12)}; background: linear-gradient(120deg, #1B1F29, #141820); border: 1px solid rgba(255,255,255,0.1); margin-bottom: ${px(18)}; }
.detail-meta { font-size: ${px(12)}; color: ${accent}; font-weight: 600; margin-bottom: ${px(6)}; }
.detail-title { font-size: ${px(30)}; font-weight: 700; color: #FFF; margin-bottom: ${px(8)}; }
.detail-desc { font-size: ${px(14)}; color: #C5CBD8; line-height: 1.5; max-width: ${px(680)}; margin-bottom: ${px(16)}; }
.detail-actions .tv-btn { margin-right: ${px(8)}; margin-bottom: ${px(8)}; }

.tv-input, .tv-textarea { width: 100%; padding: ${px(10)} ${px(12)}; border-radius: ${px(7)}; border: 2px solid rgba(255,255,255,0.12); background: #0E1014; color: #FFF; font-size: ${px(13)}; margin-bottom: ${px(10)}; }
.tv-textarea { min-height: ${px(86)}; font-family: monospace; }
.panel-box { padding: ${px(16)}; border-radius: ${px(10)}; background: #161A22; border: 1px solid rgba(255,255,255,0.08); margin-bottom: ${px(14)}; }
.panel-box h3 { font-size: ${px(15)}; color: #FFF; margin-bottom: ${px(5)}; }
.panel-box p { font-size: ${px(12)}; color: #9BA3B4; margin-bottom: ${px(10)}; }

.search-input-box { padding: ${px(10)} ${px(14)}; border-radius: ${px(8)}; background: #161A22; border: 1px solid rgba(255,255,255,0.14); font-size: ${px(17)}; color: #FFF; margin-bottom: ${px(10)}; }
.tv-keyboard { margin-bottom: ${px(12)}; font-size: 0; }
.kb-key { display: inline-block; min-width: ${px(42)}; height: ${px(36)}; line-height: ${px(32)}; text-align: center; margin-right: ${px(5)}; margin-bottom: ${px(5)}; padding: 0 ${px(8)}; border-radius: ${px(5)}; border: 2px solid rgba(255,255,255,0.1); background: #161A22; color: #FFF; font-size: ${px(12)}; font-weight: 600; cursor: pointer; }
.kb-key.is-focused, .kb-key:focus { outline: none; border-color: ${accent}; background: #252C3B; }

.settings-row { overflow: hidden; padding: ${px(13)} ${px(16)}; background: #161A22; border: 1px solid rgba(255,255,255,0.08); border-radius: ${px(9)}; margin-bottom: ${px(8)}; }
.settings-label { float: left; padding-top: ${px(2)}; }
.settings-label strong { display: block; font-size: ${px(14)}; color: #FFF; }
.settings-label span { display: block; font-size: ${px(11)}; color: #8F96A6; }
.settings-action { float: right; }
.empty-state { padding: ${px(28)}; text-align: center; border-radius: ${px(10)}; background: #161A22; border: 1px solid rgba(255,255,255,0.08); color: #A5ACBC; font-size: ${px(14)}; }

.player-screen { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: #000; z-index: 30; }
.native-video { width: 100%; height: 100%; background: #000; }
.radio-screen { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: #050608; text-align: center; padding-top: ${px(210)}; }
.radio-clock { font-size: ${px(64)}; font-weight: 700; color: #FFF; }
.radio-title { font-size: ${px(24)}; color: ${accent}; margin-top: ${px(8)}; }
.radio-sub { font-size: ${px(13)}; color: #7D8596; margin-top: ${px(6)}; }
.player-drawer { position: absolute; top: 0; left: 0; bottom: 0; width: ${px(280)}; background: rgba(10,12,16,0.92); border-right: 1px solid rgba(255,255,255,0.12); padding: ${px(20)}; overflow-y: auto; z-index: 34; }
.drawer-head { font-size: ${px(16)}; font-weight: 700; color: #FFF; margin-bottom: ${px(12)}; }
.drawer-item { display: block; width: 100%; text-align: left; padding: ${px(10)} ${px(12)}; margin-bottom: ${px(6)}; border-radius: ${px(7)}; border: 1px solid rgba(255,255,255,0.08); background: #171B24; color: #FFF; font-size: ${px(13)}; cursor: pointer; }
.drawer-item.is-focused, .drawer-item:focus { outline: none; border-color: ${accent}; }
.player-info-box { position: absolute; top: ${px(86)}; right: ${px(28)}; padding: ${px(12)} ${px(16)}; border-radius: ${px(8)}; background: rgba(10,12,16,0.88); border: 1px solid rgba(255,255,255,0.16); font-family: monospace; font-size: ${px(12)}; color: #D7DCE5; line-height: 1.6; z-index: 34; }
.next-ep-banner { position: absolute; right: ${px(30)}; bottom: ${px(96)}; padding: ${px(14)} ${px(18)}; border-radius: ${px(10)}; background: rgba(20,24,32,0.94); border: 1px solid rgba(255,255,255,0.18); z-index: 35; font-size: ${px(14)}; }
.next-ep-banner .tv-btn { margin-left: ${px(8)}; }

.player-osd { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: linear-gradient(to bottom, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 64%, rgba(0,0,0,0.92) 100%); padding: ${px(22)} ${px(28)}; z-index: 32; }
.osd-top { overflow: hidden; }
.osd-meta { float: left; }
.osd-chno { font-size: ${px(11)}; color: ${accent}; font-weight: 700; }
.osd-title { font-size: ${px(22)}; color: #FFF; }
.osd-status { font-size: ${px(12)}; color: #C5CBD8; }
.osd-actions { float: right; }
.osd-actions .tv-btn { margin-left: ${px(5)}; padding: ${px(6)} ${px(12)}; font-size: ${px(12)}; }
.osd-bottom { position: absolute; left: ${px(28)}; right: ${px(28)}; bottom: ${px(20)}; overflow: hidden; }
.osd-controls { float: left; }
.osd-controls .tv-btn { margin-right: ${px(5)}; padding: ${px(6)} ${px(11)}; font-size: ${px(12)}; }
.osd-time { float: right; font-size: ${px(14)}; color: #E4E7EE; padding-top: ${px(8)}; }

.pin-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: rgba(4,5,8,0.88); z-index: 75; text-align: center; padding-top: ${px(130)}; }
.pin-box { display: inline-block; width: ${px(300)}; padding: ${px(24)}; border-radius: ${px(12)}; background: #161A22; border: 2px solid ${accent}; }
.pin-title { font-size: ${px(15)}; font-weight: 700; color: #FFF; margin-bottom: ${px(10)}; }
.pin-display { font-family: monospace; font-size: ${px(28)}; letter-spacing: ${px(8)}; color: ${accent}; padding: ${px(10)}; background: #0E1014; border-radius: ${px(8)}; margin-bottom: ${px(14)}; }
.pin-pad { font-size: 0; }
.pin-key { display: inline-block; width: 30%; margin: 1.5%; padding: ${px(10)} 0; border-radius: ${px(7)}; border: 2px solid rgba(255,255,255,0.1); background: #202531; color: #FFF; font-size: ${px(16)}; font-weight: 700; cursor: pointer; }
.pin-key.is-focused, .pin-key:focus { outline: none; border-color: ${accent}; }
.epg-prog { height: ${px(4)}; background: rgba(255,255,255,0.1); border-radius: 9px; overflow: hidden; margin-top: ${px(6)}; }
.epg-prog-fill { height: 100%; background: ${accent}; }
.recent-chips { margin-bottom: ${px(10)}; font-size: 0; }
.digit-osd { position: absolute; top: ${px(26)}; right: ${px(32)}; padding: ${px(10)} ${px(18)}; border-radius: ${px(8)}; background: rgba(15,18,24,0.92); border: 2px solid ${accent}; font-family: monospace; font-size: ${px(24)}; font-weight: 700; color: #FFF; z-index: 50; }
.night-dimmer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: #000; opacity: 0; pointer-events: none; z-index: 60; }
.reminder-banner { position: absolute; top: ${px(24)}; left: 50%; transform: translateX(-50%); padding: ${px(12)} ${px(18)}; border-radius: ${px(9)}; background: #1E2430; border: 2px solid ${accent}; color: #FFF; font-size: ${px(14)}; z-index: 65; }
.reminder-banner .tv-btn { margin-left: ${px(10)}; }
.screensaver { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: #040507; z-index: 80; }
.ss-clock { position: absolute; top: 38%; left: 40%; font-size: ${px(68)}; font-weight: 700; color: rgba(255,255,255,0.85); }
.ss-date { position: absolute; top: 53%; left: 40%; font-size: ${px(18)}; color: rgba(255,255,255,0.5); }
.toast { position: absolute; bottom: ${px(34)}; left: 50%; transform: translateX(-50%); padding: ${px(9)} ${px(18)}; border-radius: ${px(8)}; background: #1F2533; border: 1px solid rgba(255,255,255,0.16); color: #FFF; font-size: ${px(13)}; z-index: 90; }
`;
}

export function generateTvAppJs(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  epg?: EpgProgram[],
  profiles?: UserProfile[],
): string {
  const activeChannels = channels
    .filter((ch) => ch.enabled)
    .map((ch, idx) => ({
      id: ch.id,
      title: ch.title,
      subtitle: ch.subtitle,
      description: ch.description || ch.subtitle,
      category: ch.category,
      folder: ch.folder || '',
      kind: ch.kind,
      url: ch.url,
      backupUrl: ch.backupUrl || '',
      artworkKey: ch.artworkKey || 'hero',
      channelNumber: ch.channelNumber || idx + 1,
      year: ch.year || '',
      duration: ch.duration || (ch.isLive ? 'LIVE' : ''),
      isLive: Boolean(ch.isLive),
      pinned: Boolean(ch.pinned),
      hidden: Boolean(ch.hidden),
      locked: Boolean(ch.locked),
      seriesTitle: ch.seriesTitle || '',
      season: ch.season || 0,
      episode: ch.episode || 0,
    }));

  const runtime = {
    appId: sanitizeAppId(config.id),
    title: config.title.trim() || 'Toffee TV',
    launchMode: config.launchMode,
    language: config.language || 'en',
    aspectRatio: config.playerAspectRatio || 'contain',
    showChannelNumbers: config.showChannelNumbers !== false,
    dataSaver: Boolean(config.dataSaver),
    liteMode: Boolean(config.liteMode),
    nightDimmer: config.nightDimmer || 0,
    idleScreensaverMinutes: config.idleScreensaverMinutes || 0,
    parentalPin: config.parentalPin || '1234',
    autoRefreshM3uUrl: config.autoRefreshM3uUrl || '',
    autoRefreshEpgUrl: config.autoRefreshEpgUrl || '',
    syncIntervalMinutes: config.syncIntervalMinutes || 0,
    syncOnError: config.syncOnError !== false,
    subtitleStyle: config.subtitleStyle || { size: 'md', color: '#FFFFFF', bgOpacity: 50 },
    bundleOfflinePosters: config.bundleOfflinePosters,
    tvModel: LG_TV_PROFILE.model,
    firmware: LG_TV_PROFILE.firmware,
    i18n: TV_I18N,
    channels: activeChannels,
    epg: epg && epg.length ? epg : buildDefaultEpg(),
    profiles: profiles && profiles.length ? profiles : DEFAULT_PROFILES,
  };

  /* Final v4.1.0 strict ES5 engine for LG webOS 5 (Chromium 68) */
  return `/* Toffee TV v4.1.0 — Self-Contained LG webOS 5 App (ES5 / Chromium 68) */
(function () {
  "use strict";

  var CFG = ${safeJsonForScript(runtime)};
  var KEYS = { LEFT:37, UP:38, RIGHT:39, DOWN:40, OK:13, BACK:461, ESC:27, RED:403, GREEN:404, YELLOW:405, BLUE:406, PLAY:415, PAUSE:19, STOP:413, RW:412, FF:417, CH_UP:427, CH_DOWN:428 };

  var state = readStore("tv_v4_state", null) || {
    lang: CFG.language || "en",
    aspect: CFG.aspectRatio || "contain",
    dataSaver: CFG.dataSaver,
    liteMode: CFG.liteMode,
    nightDimmer: CFG.nightDimmer || 0,
    idleMin: CFG.idleScreensaverMinutes || 0,
    pin: CFG.parentalPin || "1234",
    autoM3u: CFG.autoRefreshM3uUrl || "",
    syncIntervalMin: CFG.syncIntervalMinutes || 0,
    syncOnError: CFG.syncOnError !== false,
    lastSyncAt: "",
    subStyle: CFG.subtitleStyle || { size: "md", color: "#FFFFFF", bgOpacity: 50 },
    volLevel: false,
    activeProfileId: CFG.profiles[0].id,
    profiles: CFG.profiles,
    imported: [],
    epg: CFG.epg,
    reminders: [],
    overrides: {}
  };
  if (!state.subStyle) state.subStyle = { size: "md", color: "#FFFFFF", bgOpacity: 50 };
  if (!state.overrides) state.overrides = {};
  if (typeof state.syncIntervalMin !== "number") state.syncIntervalMin = CFG.syncIntervalMinutes || 0;
  if (typeof state.syncOnError !== "boolean") state.syncOnError = CFG.syncOnError !== false;
  if (typeof state.lastSyncAt !== "string") state.lastSyncAt = "";
  var resyncTriedForError = false;

  var view = "home";
  var liveCat = "All";
  var searchQuery = "";
  var searchFilter = "All";
  var detailItem = null;
  var inPlayer = false;
  var currentItem = null;
  var lastChannelId = null;
  var usedBackup = false;
  var retries = 0;
  var speeds = [0.75, 1, 1.25, 1.5, 2];
  var speedIdx = 1;
  var sleepMinutes = 0;
  var sleepTimer = null;
  var nextEpTimer = null;
  var osdTimer = null;
  var toastTimer = null;
  var digitBuf = "";
  var digitTimer = null;
  var idleMs = 0;
  var drawerOpen = false;
  var infoOpen = false;
  var radioMode = false;
  var viewFocusMemory = {};
  var focusedEl = null;
  var pinUnlocked = false;
  var pinBuffer = "";
  var pinCallback = null;
  var lastResumeSave = 0;
  var audioCtx = null;
  var audioSource = null;
  var audioComp = null;

  var elNav = document.getElementById("sb-nav");
  var elView = document.getElementById("view-container");
  var elProfile = document.getElementById("sb-profile");
  var elClock = document.getElementById("sb-clock");
  var elPlayer = document.getElementById("player-screen");
  var elVideo = document.getElementById("native-video");
  var elRadio = document.getElementById("radio-screen");
  var elRadioClock = document.getElementById("radio-clock");
  var elRadioTitle = document.getElementById("radio-title");
  var elDrawer = document.getElementById("player-drawer");
  var elDrawerList = document.getElementById("drawer-list");
  var elInfoBox = document.getElementById("player-info-box");
  var elNextBanner = document.getElementById("next-ep-banner");
  var elNextText = document.getElementById("next-ep-text");
  var elOsd = document.getElementById("player-osd");
  var elPCh = document.getElementById("player-chno");
  var elPTitle = document.getElementById("player-title");
  var elPStatus = document.getElementById("player-status");
  var elPTime = document.getElementById("player-time");
  var elPinModal = document.getElementById("pin-modal");
  var elPinDisplay = document.getElementById("pin-display");
  var elPinPad = document.getElementById("pin-pad");
  var elDigit = document.getElementById("digit-osd");
  var elDimmer = document.getElementById("night-dimmer");
  var elRemBanner = document.getElementById("reminder-banner");
  var elSS = document.getElementById("screensaver");
  var elSSClock = document.getElementById("ss-clock");
  var elSSDate = document.getElementById("ss-date");
  var elToast = document.getElementById("toast");

  function esc(s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function t(k) { var dict = CFG.i18n[state.lang] || CFG.i18n.en; return dict[k] || CFG.i18n.en[k] || k; }
  function readStore(k, fb) { try { var r = window.localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } }
  function saveState() { try { window.localStorage.setItem("tv_v4_state", JSON.stringify(state)); } catch (e) {} }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function fmtTime(sec) { var s = Math.max(0, Math.floor(sec || 0)); return pad(Math.floor(s / 60)) + ":" + pad(s % 60); }
  function storageKb() {
    var bytes = 0;
    try { for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); bytes += (k.length + (window.localStorage.getItem(k) || "").length) * 2; } } catch (e) {}
    return (bytes / 1024).toFixed(1) + " KB";
  }
  function showToast(msg) {
    elToast.textContent = msg; elToast.className = "toast";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.className = "toast hidden"; }, 2500);
  }
  function activeProfile() {
    for (var i = 0; i < state.profiles.length; i++) if (state.profiles[i].id === state.activeProfileId) return state.profiles[i];
    return state.profiles[0];
  }
  function allChannels() {
    var prof = activeProfile();
    var merged = CFG.channels.concat(state.imported);
    var out = [];
    for (var i = 0; i < merged.length; i++) {
      var c = merged[i];
      var ov = state.overrides[c.id] || {};
      var item = {};
      for (var k in c) item[k] = c[k];
      if (ov.title) item.title = ov.title;
      if (ov.url) item.url = ov.url;
      if (ov.backupUrl) item.backupUrl = ov.backupUrl;
      if (typeof ov.hidden === "boolean") item.hidden = ov.hidden;
      if (typeof ov.pinned === "boolean") item.pinned = ov.pinned;
      if (item.hidden) continue;
      if (prof.isKids && item.category !== "Kids" && item.locked) continue;
      out.push(item);
    }
    return out;
  }
  function updateClockAndReminders() {
    var d = new Date();
    var hhmm = pad(d.getHours()) + ":" + pad(d.getMinutes());
    elClock.textContent = hhmm;
    elRadioClock.textContent = hhmm;
    elSSClock.textContent = hhmm;
    elSSDate.textContent = d.toDateString();
    elProfile.textContent = activeProfile().name;
    elDimmer.style.opacity = String((state.nightDimmer || 0) / 100);

    var now = d.getTime();
    for (var i = 0; i < state.reminders.length; i++) {
      var rem = state.reminders[i];
      if (rem.start <= now + 60000 && rem.start >= now - 120000) {
        (function (r) {
          elRemBanner.innerHTML = "";
          var sp = document.createElement("span"); sp.textContent = t("upNext") + ": " + r.programTitle;
          var btn = document.createElement("button"); btn.type = "button"; btn.className = "tv-btn tv-btn-primary"; btn.textContent = t("tuneNow");
          btn.addEventListener("click", function () {
            elRemBanner.className = "reminder-banner hidden";
            var list = allChannels();
            for (var j = 0; j < list.length; j++) if (list[j].id === r.channelId) openPlayer(list[j], 0);
          });
          elRemBanner.appendChild(sp); elRemBanner.appendChild(btn); elRemBanner.className = "reminder-banner";
          state.reminders.splice(i, 1); saveState();
        })(rem);
        break;
      }
    }
  }
  function normalizeGithubRawUrl(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    if (/^[a-zA-Z0-9_.-]+\\/[a-zA-Z0-9_.-]+\\/.+/.test(s) && s.indexOf("http") !== 0) {
      return "https://raw.githubusercontent.com/" + s.replace(/^\\/+/, "");
    }
    var bm = s.match(/^https?:\\/\\/github\\.com\\/([^\\/]+)\\/([^\\/]+)\\/blob\\/(.+)$/i);
    if (bm) return "https://raw.githubusercontent.com/" + bm[1] + "/" + bm[2] + "/" + bm[3];
    var rm = s.match(/^https?:\\/\\/github\\.com\\/([^\\/]+)\\/([^\\/]+)\\/raw\\/(.+)$/i);
    if (rm) return "https://raw.githubusercontent.com/" + rm[1] + "/" + rm[2] + "/" + rm[3];
    var gm = s.match(/^https?:\\/\\/gist\\.github\\.com\\/([^\\/]+)\\/([a-f0-9]+)\\/?$/i);
    if (gm) return "https://gist.githubusercontent.com/" + gm[1] + "/" + gm[2] + "/raw";
    return s;
  }
  function applyTokenToUrl(rawUrl, tok) {
    var clean = String(tok || "").trim().replace(/^[?&]/, "");
    if (!clean) return rawUrl;
    var parts = rawUrl.split("?");
    var base = parts[0];
    var qs = parts[1] || "";
    var pair = clean.indexOf("=") >= 0 ? clean : ("token=" + encodeURIComponent(clean));
    var tKey = pair.split("=")[0].toLowerCase();
    if (!qs) return base + "?" + pair;
    var arr = qs.split("&"), out = [], replaced = false;
    for (var i = 0; i < arr.length; i++) {
      if (!arr[i]) continue;
      if (arr[i].split("=")[0].toLowerCase() === tKey) { out.push(pair); replaced = true; }
      else out.push(arr[i]);
    }
    if (!replaced) out.push(pair);
    return base + "?" + out.join("&");
  }
  function safePlay(vid) {
    try {
      var pr = vid.play();
      if (pr && typeof pr["catch"] === "function") pr["catch"](function () {});
    } catch (e) {}
  }
  function parseM3u(text) {
    var lines = text.replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n").split("\\n");
    var out = [], pending = null, num = allChannels().length + 1;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf("#EXTINF") === 0) { pending = line; continue; }
      if (line.indexOf("#") === 0) continue;
      if (line.indexOf("http") !== 0) { pending = null; continue; }
      var title = "Channel " + num, group = "Live TV", tvgId = "";
      if (pending) {
        var comma = pending.indexOf(",");
        if (comma >= 0) title = pending.slice(comma + 1).trim() || title;
        var gm = pending.match(/group-title="([^"]*)"/i);
        if (gm && gm[1]) group = gm[1];
        var im = pending.match(/tvg-id="([^"]*)"/i);
        if (im && im[1]) tvgId = im[1].trim();
      }
      var gl = group.toLowerCase();
      var cat = gl.indexOf("sport") >= 0 ? "Sports" : gl.indexOf("movie") >= 0 ? "Movies" : gl.indexOf("news") >= 0 ? "News" : gl.indexOf("kid") >= 0 ? "Kids" : "Live TV";
      var basePath = line.toLowerCase().split("?")[0];
      var kind = (basePath.indexOf(".mp4") >= 0 || basePath.indexOf(".webm") >= 0) ? "mp4" : "hls";
      var stableId = tvgId || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || ("m3u-" + num);
      out.push({ id: stableId, title: title, subtitle: group + " · " + kind.toUpperCase(), description: group, category: cat, folder: group, kind: kind, url: line, backupUrl: "", artworkKey: cat === "Sports" ? "sports" : cat === "Movies" ? "movies" : "news", channelNumber: num, duration: cat === "Movies" ? "" : "LIVE", isLive: cat !== "Movies" });
      num += 1; pending = null;
    }
    return out;
  }
  function mergeSynced(incoming) {
    var updated = 0, added = 0;
    for (var i = 0; i < incoming.length; i++) {
      var inc = incoming[i];
      if (!inc || !inc.url || inc.url.indexOf("http") !== 0) continue;
      var matched = null;
      var incTitle = String(inc.title || "").toLowerCase();
      for (var j = 0; j < CFG.channels.length; j++) {
        if (CFG.channels[j].id === inc.id || CFG.channels[j].title.toLowerCase() === incTitle) { matched = CFG.channels[j]; break; }
      }
      if (!matched) {
        for (var k = 0; k < state.imported.length; k++) {
          if (state.imported[k].id === inc.id || state.imported[k].title.toLowerCase() === incTitle) { matched = state.imported[k]; break; }
        }
      }
      if (matched) {
        if (matched.url !== inc.url) updated += 1;
        matched.url = inc.url;
        if (inc.backupUrl) matched.backupUrl = inc.backupUrl;
        state.overrides[matched.id] = state.overrides[matched.id] || {};
        state.overrides[matched.id].url = inc.url;
        if (inc.backupUrl) state.overrides[matched.id].backupUrl = inc.backupUrl;
      } else {
        state.imported.push(inc);
        added += 1;
      }
    }
    return { updated: updated, added: added };
  }
  function syncRemoteGithub(onDone) {
    var rawUrl = normalizeGithubRawUrl(state.autoM3u);
    if (!rawUrl || rawUrl.indexOf("http") !== 0) { if (onDone) onDone(false); return; }
    try {
      var sep = rawUrl.indexOf("?") >= 0 ? "&" : "?";
      var xhr = new XMLHttpRequest();
      xhr.open("GET", rawUrl + sep + "_sync=" + (new Date().getTime()), true);
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { if (onDone) onDone(false); return; }
        var txt = String(xhr.responseText || "").trim();
        var incoming = [];
        try {
          if (txt.charAt(0) === "{" || txt.charAt(0) === "[") {
            var parsed = JSON.parse(txt);
            if (parsed && parsed.length) incoming = parsed;
            else if (parsed) {
              var gTok = parsed.streamToken || parsed.token || "";
              if (parsed.channels && parsed.channels.length) {
                for (var c = 0; c < parsed.channels.length; c++) {
                  var ch = parsed.channels[c];
                  if (!ch || !ch.url) continue;
                  var copy = {};
                  for (var ck in ch) copy[ck] = ch[ck];
                  if (gTok) copy.url = applyTokenToUrl(copy.url, gTok);
                  if (gTok && copy.backupUrl) copy.backupUrl = applyTokenToUrl(copy.backupUrl, gTok);
                  incoming.push(copy);
                }
              } else if (gTok) {
                var all = allChannels();
                for (var a = 0; a < all.length; a++) {
                  incoming.push({ id: all[a].id, title: all[a].title, url: applyTokenToUrl(all[a].url, gTok), backupUrl: all[a].backupUrl ? applyTokenToUrl(all[a].backupUrl, gTok) : "" });
                }
              }
              if (parsed.epg && parsed.epg.length) state.epg = parsed.epg;
            }
          } else {
            incoming = parseM3u(txt);
          }
        } catch (e) { if (onDone) onDone(false); return; }
        if (!incoming.length) { if (onDone) onDone(false); return; }
        var stats = mergeSynced(incoming);
        state.lastSyncAt = new Date().toLocaleTimeString();
        saveState();
        if (!inPlayer) renderView();
        showToast("Synced GitHub: " + stats.updated + " updated, " + stats.added + " added");
        if (onDone) onDone(true);
      };
      xhr.onerror = function () { if (onDone) onDone(false); };
      xhr.send();
    } catch (e) { if (onDone) onDone(false); }
  }
  function mergeDuplicates() {
    var seen = {}, keep = [], removed = 0;
    for (var i = 0; i < state.imported.length; i++) {
      var key = state.imported[i].url.toLowerCase();
      if (seen[key]) removed += 1; else { seen[key] = true; keep.push(state.imported[i]); }
    }
    state.imported = keep; saveState(); showToast("Merged " + removed + " duplicate(s)");
  }

  function renderSidebar() {
    var items = [
      ["home", t("home")], ["live", t("liveTv")], ["epg", t("guide")], ["sports", t("sports")],
      ["movies", t("movies")], ["search", t("search")], ["favorites", t("myList")],
      ["playlists", t("playlists")], ["profiles", t("profiles")], ["settings", t("settings")]
    ];
    elNav.innerHTML = "";
    for (var i = 0; i < items.length; i++) {
      (function (pair) {
        var b = document.createElement("button"); b.type = "button";
        b.className = "sb-item" + (view === pair[0] ? " is-active" : "");
        b.setAttribute("data-focus", "true"); b.textContent = pair[1];
        b.addEventListener("click", function () { view = pair[0]; renderView(); });
        elNav.appendChild(b);
      })(items[i]);
    }
  }

  function isFav(id) { return activeProfile().favorites.indexOf(id) >= 0; }
  function toggleFav(id) {
    var f = activeProfile().favorites, idx = f.indexOf(id);
    if (idx >= 0) { f.splice(idx, 1); showToast("Removed from My List"); }
    else { f.unshift(id); showToast("Saved to My List"); }
    saveState();
    document.getElementById("btn-pl-fav").textContent = currentItem && isFav(currentItem.id) ? t("saved") : t("saveToList");
    if (view === "favorites" || view === "detail") renderView();
  }
  function openPinModal(onOk) {
    pinBuffer = ""; pinCallback = onOk;
    document.getElementById("pin-title").textContent = t("pinRequired");
    elPinDisplay.textContent = "----";
    elPinPad.innerHTML = "";
    var keys = ["1","2","3","4","5","6","7","8","9","CLR","0","X"];
    for (var i = 0; i < keys.length; i++) (function (k) {
      var b = document.createElement("button"); b.type = "button"; b.className = "pin-key"; b.setAttribute("data-focus", "true"); b.textContent = k;
      b.addEventListener("click", function () {
        if (k === "CLR") pinBuffer = "";
        else if (k === "X") { elPinModal.className = "pin-modal hidden"; pinCallback = null; return; }
        else if (pinBuffer.length < 4) pinBuffer += k;
        elPinDisplay.textContent = (pinBuffer.replace(/./g, "*") + "----").slice(0, 4);
        if (pinBuffer.length === 4) {
          if (pinBuffer === state.pin) {
            pinUnlocked = true; elPinModal.className = "pin-modal hidden";
            var cb = pinCallback; pinCallback = null;
            if (cb) cb();
          } else {
            showToast("Wrong PIN"); pinBuffer = ""; elPinDisplay.textContent = "----";
          }
        }
      });
      elPinPad.appendChild(b);
    })(keys[i]);
    elPinModal.className = "pin-modal";
  }
  function checkPinAndOpen(item, startAt) {
    if (item.locked && !pinUnlocked) {
      openPinModal(function () { openPlayer(item, startAt); });
      return;
    }
    openPlayer(item, startAt);
  }
  function applyVolumeLeveling() {
    if (!state.volLevel) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx || audioCtx) return;
      audioCtx = new Ctx();
      audioSource = audioCtx.createMediaElementSource(elVideo);
      audioComp = audioCtx.createDynamicsCompressor();
      audioComp.threshold.value = -24; audioComp.ratio.value = 6;
      audioSource.connect(audioComp); audioComp.connect(audioCtx.destination);
    } catch (e) {}
  }
  function openPlayer(item, startAt) {
    if (currentItem && currentItem.id !== item.id) lastChannelId = currentItem.id;
    currentItem = item; usedBackup = false; retries = 0; resyncTriedForError = false; inPlayer = true; drawerOpen = false; infoOpen = false;
    elDrawer.className = "player-drawer hidden"; elInfoBox.className = "player-info-box hidden"; elNextBanner.className = "next-ep-banner hidden";
    var prof = activeProfile();
    var hIdx = prof.history.indexOf(item.id);
    if (hIdx >= 0) prof.history.splice(hIdx, 1);
    prof.history.unshift(item.id); saveState();
    elPlayer.className = "player-screen";
    elPCh.textContent = CFG.showChannelNumbers ? ("CH " + pad(item.channelNumber || 1)) : item.category;
    elPTitle.textContent = item.title;
    elRadioTitle.textContent = item.title;
    elPStatus.textContent = state.dataSaver ? "Connecting (Data Saver)" : "Connecting...";
    document.getElementById("btn-pl-fav").textContent = isFav(item.id) ? t("saved") : t("saveToList");
    document.getElementById("btn-pl-aspect").textContent = t("aspect") + ": " + state.aspect;
    document.getElementById("btn-pl-level").textContent = state.volLevel ? "Level ON" : "Level";
    elVideo.style.objectFit = state.aspect;
    elVideo.playbackRate = speeds[speedIdx];
    elVideo.src = item.url;
    elVideo.load();
    applyVolumeLeveling();
    if (startAt && startAt > 5) { try { elVideo.currentTime = startAt; } catch (e) {} }
    var p = elVideo.play();
    if (p && typeof p.then === "function") p.then(function () { elPStatus.textContent = item.isLive ? "LIVE" : "Playing"; document.getElementById("btn-pl-toggle").textContent = t("pause"); })["catch"](function () { elPStatus.textContent = "Press Play"; });
    showOsd();
  }
  function closePlayer() {
    saveState();
    inPlayer = false; drawerOpen = false; infoOpen = false; radioMode = false;
    if (nextEpTimer) clearInterval(nextEpTimer);
    elVideo.pause(); elVideo.removeAttribute("src"); elVideo.load();
    elRadio.className = "radio-screen hidden";
    elPlayer.className = "player-screen hidden";
    renderView();
  }
  function showOsd() {
    elOsd.className = "player-osd";
    if (osdTimer) clearTimeout(osdTimer);
    osdTimer = setTimeout(function () { if (inPlayer && !drawerOpen && !elVideo.paused) elOsd.className = "player-osd hidden"; }, 4500);
  }
  function zap(delta) {
    var list = allChannels(); if (!list.length) return;
    var idx = 0;
    for (var i = 0; i < list.length; i++) if (currentItem && list[i].id === currentItem.id) { idx = i; break; }
    openPlayer(list[(idx + delta + list.length) % list.length], 0);
  }
  function renderDrawer() {
    elDrawerList.innerHTML = "";
    var list = allChannels();
    for (var i = 0; i < list.length; i++) {
      (function (ch) {
        var b = document.createElement("button"); b.type = "button"; b.className = "drawer-item"; b.setAttribute("data-focus", "true");
        b.textContent = "CH " + pad(ch.channelNumber || 1) + " · " + ch.title;
        b.addEventListener("click", function () { openPlayer(ch, 0); });
        elDrawerList.appendChild(b);
      })(list[i]);
    }
  }
  function renderInfo() {
    if (!currentItem) return;
    elInfoBox.innerHTML =
      "URL: " + (usedBackup ? "BACKUP" : "PRIMARY") + "<br>" +
      "Res: " + (elVideo.videoWidth || "?") + "x" + (elVideo.videoHeight || "?") + "<br>" +
      "Type: " + currentItem.kind.toUpperCase() + "<br>" +
      "Speed: " + speeds[speedIdx] + "x<br>" +
      "Data Saver: " + (state.dataSaver ? "ON" : "OFF");
  }

  function makeCard(item) {
    var b = document.createElement("button"); b.type = "button"; b.className = "channel-card"; b.setAttribute("data-focus", "true");
    if (CFG.bundleOfflinePosters && !state.liteMode) {
      var img = document.createElement("img"); img.className = "card-poster";
      img.src = "./assets/poster_" + (item.artworkKey || "hero") + ".jpg";
      img.alt = item.title; img.onerror = function () { this.style.display = "none"; };
      b.appendChild(img);
    }
    var top = document.createElement("div"); top.className = "card-top";
    var chno = document.createElement("span"); chno.className = "card-chno";
    chno.textContent = (item.pinned ? "PIN · " : "") + (CFG.showChannelNumbers ? ("CH " + pad(item.channelNumber || 1)) : item.category);
    var kind = document.createElement("span"); kind.className = "card-kind";
    kind.textContent = (isFav(item.id) ? "★ " : "") + (activeProfile().watchedIds.indexOf(item.id) >= 0 ? "✓ " : "") + (item.duration || item.kind.toUpperCase());
    top.appendChild(chno); top.appendChild(kind);
    var ti = document.createElement("div"); ti.className = "card-title"; ti.textContent = item.title;
    var su = document.createElement("div"); su.className = "card-sub"; su.textContent = item.subtitle;
    b.appendChild(top); b.appendChild(ti); b.appendChild(su);
    var resumeSec = activeProfile().resumePositions[item.id] || 0;
    if (resumeSec > 10) {
      var prog = document.createElement("div"); prog.className = "card-progress";
      var fill = document.createElement("div"); fill.className = "card-progress-fill"; fill.style.width = "42%";
      prog.appendChild(fill); b.appendChild(prog);
    }
    b.addEventListener("click", function () {
      if (item.category === "Movies" || item.category === "Drama" || item.category === "Kids" || item.seriesTitle) {
        detailItem = item; view = "detail"; renderView();
      } else checkPinAndOpen(item, resumeSec);
    });
    return b;
  }
  function appendSection(title, meta, items) {
    var head = document.createElement("div"); head.className = "section-header";
    var h = document.createElement("h3"); h.className = "section-title"; h.textContent = title;
    var m = document.createElement("span"); m.className = "section-meta"; m.textContent = meta;
    head.appendChild(h); head.appendChild(m); elView.appendChild(head);
    if (!items.length) { var em = document.createElement("div"); em.className = "empty-state"; em.textContent = t("noItems"); elView.appendChild(em); return; }
    var g = document.createElement("div"); g.className = "channel-grid";
    var max = state.liteMode ? Math.min(items.length, 6) : items.length;
    for (var i = 0; i < max; i++) g.appendChild(makeCard(items[i]));
    elView.appendChild(g);
  }

  function renderHome() {
    var list = allChannels();
    var feat = list[0];
    if (feat) {
      var hero = document.createElement("div"); hero.className = "hero-banner";
      if (CFG.bundleOfflinePosters) {
        var hImg = document.createElement("img"); hImg.className = "hero-bg";
        hImg.src = "./assets/poster_" + esc(feat.artworkKey || "hero") + ".jpg";
        hImg.alt = ""; hImg.onerror = function () { this.style.display = "none"; };
        hero.appendChild(hImg);
      }
      var hInner = document.createElement("div"); hInner.className = "hero-inner";
      hInner.innerHTML = '<div class="hero-kicker">' + esc(feat.category) + '</div><h1 class="hero-title">' + esc(feat.title) + '</h1><p class="hero-desc">' + esc(feat.description) + '</p><div class="hero-actions"></div>';
      hero.appendChild(hInner);
      var acts = hInner.querySelector(".hero-actions");
      var pb = document.createElement("button"); pb.type = "button"; pb.className = "tv-btn tv-btn-primary"; pb.setAttribute("data-focus", "true"); pb.textContent = t("watchNow");
      pb.addEventListener("click", function () { openPlayer(feat, 0); });
      var lb = document.createElement("button"); lb.type = "button"; lb.className = "tv-btn tv-btn-secondary"; lb.setAttribute("data-focus", "true"); lb.textContent = isFav(feat.id) ? t("saved") : t("saveToList");
      lb.addEventListener("click", function () { toggleFav(feat.id); renderView(); });
      acts.appendChild(pb); acts.appendChild(lb); elView.appendChild(hero);
    }
    var pinned = list.filter(function (c) { return c.pinned; });
    if (pinned.length) appendSection(t("pinnedFavorites"), pinned.length + "", pinned);
    var hist = activeProfile().history, rec = [];
    for (var r = 0; r < hist.length && rec.length < 3; r++) for (var k = 0; k < list.length; k++) if (list[k].id === hist[r]) rec.push(list[k]);
    if (rec.length) appendSection(t("continueWatching"), rec.length + "", rec);
    appendSection(t("liveChannels"), list.length + "", list);
  }

  function renderEpg() {
    var now = Date.now(), list = allChannels();
    for (var i = 0; i < list.length; i++) {
      var ch = list[i], cur = null, nxt = null;
      for (var p = 0; p < state.epg.length; p++) {
        var pr = state.epg[p];
        if (pr.channelId !== ch.id) continue;
        if (pr.start <= now && pr.end >= now) cur = pr;
        else if (pr.start > now && (!nxt || pr.start < nxt.start)) nxt = pr;
      }
      if (!cur && !nxt) continue;
      (function (channel, curP, nxtP) {
        var pct = 0;
        if (curP && curP.end > curP.start) pct = Math.max(5, Math.min(100, Math.round(((now - curP.start) / (curP.end - curP.start)) * 100)));
        var row = document.createElement("div"); row.className = "epg-row";
        row.innerHTML = '<div class="epg-left"><div class="epg-ch">CH ' + pad(channel.channelNumber || 1) + ' · ' + esc(channel.title) + '</div><div class="epg-title">' + esc(t("nowPlaying")) + ': ' + esc(curP ? curP.title : "Live Broadcast") + '</div><div class="epg-next">' + esc(t("upNext")) + ': ' + esc(nxtP ? nxtP.title : "Continuous") + '</div>' + (curP ? '<div class="epg-prog"><div class="epg-prog-fill" style="width:' + pct + '%"></div></div>' : '') + '</div><div class="epg-right"></div>';
        var right = row.querySelector(".epg-right");
        var watch = document.createElement("button"); watch.type = "button"; watch.className = "tv-btn tv-btn-primary"; watch.setAttribute("data-focus", "true"); watch.textContent = t("tuneNow");
        watch.addEventListener("click", function () { openPlayer(channel, 0); });
        right.appendChild(watch);
        if (nxtP) {
          var rem = document.createElement("button"); rem.type = "button"; rem.className = "tv-btn tv-btn-secondary"; rem.style.marginLeft = "6px"; rem.setAttribute("data-focus", "true"); rem.textContent = t("remindMe");
          rem.addEventListener("click", function () { state.reminders.push({ id: "rm-" + new Date().getTime(), channelId: channel.id, programTitle: nxtP.title, start: nxtP.start }); saveState(); showToast(t("reminded")); });
          right.appendChild(rem);
        }
        elView.appendChild(row);
      })(ch, cur, nxt);
    }
  }

  function renderDetail() {
    if (!detailItem) { view = "home"; renderHome(); return; }
    var resume = activeProfile().resumePositions[detailItem.id] || 0;
    var box = document.createElement("div"); box.className = "detail-panel";
    box.innerHTML = '<div class="detail-meta">' + esc(detailItem.category) + (detailItem.year ? " · " + esc(detailItem.year) : "") + (detailItem.duration ? " · " + esc(detailItem.duration) : "") + '</div><h1 class="detail-title">' + esc(detailItem.title) + '</h1><p class="detail-desc">' + esc(detailItem.description) + '</p><div class="detail-actions"></div>';
    var acts = box.querySelector(".detail-actions");
    if (resume > 10) {
      var rb = document.createElement("button"); rb.type = "button"; rb.className = "tv-btn tv-btn-primary"; rb.setAttribute("data-focus", "true"); rb.textContent = t("resumeFrom") + " " + fmtTime(resume);
      rb.addEventListener("click", function () { openPlayer(detailItem, resume); });
      acts.appendChild(rb);
    }
    var pb = document.createElement("button"); pb.type = "button"; pb.className = "tv-btn " + (resume > 10 ? "tv-btn-secondary" : "tv-btn-primary"); pb.setAttribute("data-focus", "true"); pb.textContent = resume > 10 ? t("startOver") : t("watchNow");
    pb.addEventListener("click", function () { openPlayer(detailItem, 0); }); acts.appendChild(pb);
    var pinB = document.createElement("button"); pinB.type = "button"; pinB.className = "tv-btn tv-btn-secondary"; pinB.setAttribute("data-focus", "true"); pinB.textContent = detailItem.pinned ? "Unpin" : t("pinChannel");
    pinB.addEventListener("click", function () { state.overrides[detailItem.id] = state.overrides[detailItem.id] || {}; state.overrides[detailItem.id].pinned = !detailItem.pinned; saveState(); detailItem.pinned = !detailItem.pinned; renderView(); }); acts.appendChild(pinB);
    var bk = document.createElement("button"); bk.type = "button"; bk.className = "tv-btn tv-btn-secondary"; bk.setAttribute("data-focus", "true"); bk.textContent = t("back");
    bk.addEventListener("click", function () { view = "movies"; renderView(); }); acts.appendChild(bk);
    elView.appendChild(box);
    if (detailItem.seriesTitle) {
      var eps = allChannels().filter(function (c) { return c.seriesTitle === detailItem.seriesTitle; });
      appendSection(detailItem.seriesTitle + " · " + t("episodes"), eps.length + "", eps);
    }
  }

  function renderLive() {
    var cats = ["All", "Live TV", "News", "Sports", "Movies", "Drama", "Kids", "Custom"];
    var bar = document.createElement("div"); bar.className = "filter-bar";
    for (var i = 0; i < cats.length; i++) (function (c) {
      var b = document.createElement("button"); b.type = "button"; b.className = "filter-btn" + (liveCat === c ? " is-active" : ""); b.setAttribute("data-focus", "true"); b.textContent = c;
      b.addEventListener("click", function () { liveCat = c; renderView(); }); bar.appendChild(b);
    })(cats[i]);
    elView.appendChild(bar);
    appendSection(liveCat === "All" ? t("liveTv") : liveCat, "", allChannels().filter(function (c) { return liveCat === "All" || c.category === liveCat; }));
  }

  function renderSearch() {
    var box = document.createElement("div"); box.className = "search-input-box"; box.textContent = searchQuery || t("searchPlaceholder"); elView.appendChild(box);
    var keys = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split(""); keys.push("SPACE", "DEL", "CLEAR");
    var kb = document.createElement("div"); kb.className = "tv-keyboard";
    for (var i = 0; i < keys.length; i++) (function (k) {
      var btn = document.createElement("button"); btn.type = "button"; btn.className = "kb-key"; btn.setAttribute("data-focus", "true"); btn.textContent = k;
      btn.addEventListener("click", function () {
        if (k === "SPACE") searchQuery += " "; else if (k === "DEL") searchQuery = searchQuery.slice(0, -1); else if (k === "CLEAR") searchQuery = ""; else searchQuery += k.toLowerCase();
        if (searchQuery.length >= 3 && activeProfile().recentSearches.indexOf(searchQuery) < 0) { activeProfile().recentSearches.unshift(searchQuery); if (activeProfile().recentSearches.length > 6) activeProfile().recentSearches.pop(); saveState(); }
        renderView();
      }); kb.appendChild(btn);
    })(keys[i]);
    elView.appendChild(kb);
    var recents = activeProfile().recentSearches || [];
    if (recents.length) {
      var rc = document.createElement("div"); rc.className = "recent-chips";
      recents.forEach(function (term) {
        var chip = document.createElement("button"); chip.type = "button"; chip.className = "filter-btn"; chip.setAttribute("data-focus", "true"); chip.textContent = term;
        chip.addEventListener("click", function () { searchQuery = term; renderView(); }); rc.appendChild(chip);
      });
      elView.appendChild(rc);
    }
    var fbar = document.createElement("div"); fbar.className = "filter-bar";
    ["All", "Live", "VOD", "Saved"].forEach(function (f) {
      var b = document.createElement("button"); b.type = "button"; b.className = "filter-btn" + (searchFilter === f ? " is-active" : ""); b.setAttribute("data-focus", "true"); b.textContent = f;
      b.addEventListener("click", function () { searchFilter = f; renderView(); }); fbar.appendChild(b);
    }); elView.appendChild(fbar);
    var q = searchQuery.trim().toLowerCase();
    var m = allChannels().filter(function (c) {
      var mq = !q || c.title.toLowerCase().indexOf(q) >= 0 || c.category.toLowerCase().indexOf(q) >= 0;
      var mf = searchFilter === "All" || (searchFilter === "Live" && c.isLive) || (searchFilter === "VOD" && !c.isLive) || (searchFilter === "Saved" && isFav(c.id));
      return mq && mf;
    });
    appendSection("Results", m.length + "", m);
  }

  function renderPlaylists() {
    var g = document.createElement("div"); g.className = "panel-box"; g.innerHTML = "<h3>GitHub Auto-Sync (Playlists &amp; Tokens)</h3><p>Enter a GitHub raw/blob URL or owner/repo/branch/file.</p>";
    var gi = document.createElement("input"); gi.className = "tv-input"; gi.value = state.autoM3u || ""; gi.placeholder = "user/repo/main/playlist.m3u or manifest.json";
    var gb = document.createElement("button"); gb.className = "tv-btn tv-btn-primary"; gb.setAttribute("data-focus", "true"); gb.textContent = "Save & Sync Now";
    gb.addEventListener("click", function () { state.autoM3u = gi.value.trim(); saveState(); syncRemoteGithub(); });
    g.appendChild(gi); g.appendChild(gb); elView.appendChild(g);

    var q = document.createElement("div"); q.className = "panel-box"; q.innerHTML = "<h3>Play Stream URL Directly</h3><p>Enter any .m3u8 or .mp4 URL.</p>";
    var qi = document.createElement("input"); qi.className = "tv-input"; qi.placeholder = "https://example.com/stream.m3u8";
    var qb = document.createElement("button"); qb.className = "tv-btn tv-btn-primary"; qb.setAttribute("data-focus", "true"); qb.textContent = t("watchNow");
    qb.addEventListener("click", function () { if (qi.value.indexOf("http") === 0) openPlayer({ id: "q-" + new Date().getTime(), title: "Custom Stream", subtitle: qi.value, category: "Custom", kind: qi.value.indexOf(".mp4") >= 0 ? "mp4" : "hls", url: qi.value, channelNumber: 99, isLive: true, duration: "LIVE" }, 0); });
    q.appendChild(qi); q.appendChild(qb); elView.appendChild(q);

    var p = document.createElement("div"); p.className = "panel-box"; p.innerHTML = "<h3>Paste #EXTM3U Playlist</h3><p>Import channels directly inside TV.</p>";
    var ta = document.createElement("textarea"); ta.className = "tv-textarea";
    var pb = document.createElement("button"); pb.className = "tv-btn tv-btn-secondary"; pb.setAttribute("data-focus", "true"); pb.textContent = "Import";
    pb.addEventListener("click", function () { var r = parseM3u(ta.value); var st = mergeSynced(r); saveState(); showToast("Updated " + st.updated + ", added " + st.added); renderView(); });
    var mb = document.createElement("button"); mb.className = "tv-btn tv-btn-secondary"; mb.style.marginLeft = "8px"; mb.setAttribute("data-focus", "true"); mb.textContent = "Merge Duplicates";
    mb.addEventListener("click", mergeDuplicates);
    p.appendChild(ta); p.appendChild(pb); p.appendChild(mb); elView.appendChild(p);
  }

  function renderProfiles() {
    for (var i = 0; i < state.profiles.length; i++) (function (pr) {
      var r = document.createElement("div"); r.className = "settings-row";
      r.innerHTML = '<div class="settings-label"><strong>' + esc(pr.name) + (pr.isKids ? " (Kids Safe)" : "") + '</strong><span>' + pr.favorites.length + ' saved · ' + pr.history.length + ' recent</span></div><div class="settings-action"></div>';
      var b = document.createElement("button"); b.className = "tv-btn " + (pr.id === state.activeProfileId ? "tv-btn-primary" : "tv-btn-secondary"); b.setAttribute("data-focus", "true"); b.textContent = pr.id === state.activeProfileId ? "Active" : "Switch";
      b.addEventListener("click", function () { state.activeProfileId = pr.id; saveState(); showToast("Profile: " + pr.name); renderView(); });
      r.querySelector(".settings-action").appendChild(b); elView.appendChild(r);
    })(state.profiles[i]);
  }

  function renderSettings() {
    function row(title, desc, btnLabel, fn) {
      var r = document.createElement("div"); r.className = "settings-row";
      r.innerHTML = '<div class="settings-label"><strong>' + esc(title) + '</strong><span>' + esc(desc) + '</span></div><div class="settings-action"></div>';
      var b = document.createElement("button"); b.type = "button"; b.className = "tv-btn tv-btn-secondary"; b.setAttribute("data-focus", "true"); b.textContent = btnLabel;
      b.addEventListener("click", fn); r.querySelector(".settings-action").appendChild(b); elView.appendChild(r);
    }
    row(t("language"), "English / বাংলা", state.lang === "bn" ? "বাংলা" : "English", function () { state.lang = state.lang === "en" ? "bn" : "en"; saveState(); renderView(); });
    row("GitHub Auto-Sync", state.autoM3u ? (state.lastSyncAt ? "Last sync: " + state.lastSyncAt : "Configured") : "Not set", "Sync Now", function () { syncRemoteGithub(); });
    row(t("dataSaver"), "Cap HLS bandwidth on slower Wi-Fi", state.dataSaver ? "ON" : "OFF", function () { state.dataSaver = !state.dataSaver; saveState(); renderView(); });
    row(t("liteMode"), "Lightweight mode for M3R_DVB_EU quad-core", state.liteMode ? "ON" : "OFF", function () { state.liteMode = !state.liteMode; document.body.className = state.liteMode ? "lite-mode" : ""; saveState(); renderView(); });
    row(t("nightMode"), "Dim screen for dark rooms", state.nightDimmer + "%", function () { var o = [0, 20, 40]; state.nightDimmer = o[(o.indexOf(state.nightDimmer) + 1) % o.length]; updateClockAndReminders(); saveState(); renderView(); });
    row(t("screensaver"), "Idle clock dimmer", state.idleMin ? state.idleMin + " min" : "OFF", function () { var o = [0, 1, 5, 10]; state.idleMin = o[(o.indexOf(state.idleMin) + 1) % o.length]; saveState(); renderView(); });
    row(t("aspect"), "Default video scaling", state.aspect, function () { var o = ["contain", "cover", "fill"]; state.aspect = o[(o.indexOf(state.aspect) + 1) % o.length]; saveState(); renderView(); });
    row(t("storageUsed"), "Playlists, history, EPG & settings", storageKb(), function () { showToast("Storage: " + storageKb()); });
    row(t("subtitles"), "Style: " + state.subStyle.size.toUpperCase() + " / " + state.subStyle.color, "Cycle", function () {
      var sz = ["sm", "md", "lg"]; state.subStyle.size = sz[(sz.indexOf(state.subStyle.size) + 1) % sz.length];
      state.subStyle.color = state.subStyle.color === "#FFFFFF" ? "#FFD54F" : "#FFFFFF";
      saveState(); renderView();
    });
    row("Volume Leveling", "Soft Web Audio compression for loud ads", state.volLevel ? "ON" : "OFF", function () { state.volLevel = !state.volLevel; saveState(); renderView(); });
    row("Device Info", CFG.tvModel + " · Firmware " + CFG.firmware + " · v4.1.0", "OK", function () { showToast(CFG.appId); });
  }

  function renderView() {
    elView.innerHTML = ""; renderSidebar();
    if (view === "home") renderHome();
    else if (view === "live") renderLive();
    else if (view === "epg") renderEpg();
    else if (view === "sports") appendSection(t("sports"), "", allChannels().filter(function (c) { return c.category === "Sports"; }));
    else if (view === "movies") appendSection(t("movies"), "", allChannels().filter(function (c) { return c.category === "Movies" || c.category === "Drama" || c.category === "Kids"; }));
    else if (view === "detail") renderDetail();
    else if (view === "search") renderSearch();
    else if (view === "favorites") appendSection(t("myList"), "", allChannels().filter(function (c) { return isFav(c.id); }));
    else if (view === "playlists") renderPlaylists();
    else if (view === "profiles") renderProfiles();
    else if (view === "settings") renderSettings();
    var savedLabel = viewFocusMemory[view];
    var fList = getFocusables();
    if (savedLabel && fList.length) {
      for (var fi = 0; fi < fList.length; fi++) {
        if (fList[fi].textContent === savedLabel) { setFocus(fList[fi]); return; }
      }
    }
    if (fList.length) focusedEl = fList[0];
  }

  /* True 2D Spatial D-Pad Navigation */
  function getFocusables() {
    var root = elPinModal.className.indexOf("hidden") < 0 ? elPinModal : (inPlayer ? elPlayer : document.getElementById("app"));
    var nodes = root.querySelectorAll("[data-focus='true']");
    var arr = [];
    for (var i = 0; i < nodes.length; i++) if (nodes[i].offsetParent !== null) arr.push(nodes[i]);
    return arr;
  }
  function findSpatial(dir) {
    var list = getFocusables();
    if (!list.length) return null;
    if (!focusedEl || list.indexOf(focusedEl) < 0) return list[0];
    var r = focusedEl.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var best = null, bestScore = 1e9;
    for (var i = 0; i < list.length; i++) {
      var cand = list[i]; if (cand === focusedEl) continue;
      var cr = cand.getBoundingClientRect();
      var dx = (cr.left + cr.width / 2) - cx, dy = (cr.top + cr.height / 2) - cy;
      if (dir === "left" && dx >= -4) continue;
      if (dir === "right" && dx <= 4) continue;
      if (dir === "up" && dy >= -4) continue;
      if (dir === "down" && dy <= 4) continue;
      var primary = (dir === "left" || dir === "right") ? Math.abs(dx) : Math.abs(dy);
      var cross = (dir === "left" || dir === "right") ? Math.abs(dy) : Math.abs(dx);
      var score = primary + cross * 2.4;
      if (score < bestScore) { bestScore = score; best = cand; }
    }
    return best || focusedEl;
  }
  function setFocus(el) {
    if (!el) return;
    if (focusedEl) focusedEl.className = focusedEl.className.replace(/\\s*is-focused/g, "");
    focusedEl = el;
    el.className = el.className + " is-focused";
    if (!inPlayer && el.textContent) viewFocusMemory[view] = el.textContent;
    el.focus();
  }

  /* Player controls */
  document.getElementById("btn-pl-back").addEventListener("click", closePlayer);
  document.getElementById("btn-pl-fav").addEventListener("click", function () { if (currentItem) toggleFav(currentItem.id); });
  document.getElementById("btn-pl-drawer").addEventListener("click", function () { drawerOpen = !drawerOpen; if (drawerOpen) { renderDrawer(); elDrawer.className = "player-drawer"; } else elDrawer.className = "player-drawer hidden"; showOsd(); });
  document.getElementById("btn-pl-info").addEventListener("click", function () { infoOpen = !infoOpen; if (infoOpen) { renderInfo(); elInfoBox.className = "player-info-box"; } else elInfoBox.className = "player-info-box hidden"; showOsd(); });
  document.getElementById("btn-pl-radio").addEventListener("click", function () { radioMode = !radioMode; elRadio.className = radioMode ? "radio-screen" : "radio-screen hidden"; });
  document.getElementById("btn-pl-recall").addEventListener("click", function () { if (!lastChannelId) return; var l = allChannels(); for (var i = 0; i < l.length; i++) if (l[i].id === lastChannelId) openPlayer(l[i], 0); });
  document.getElementById("btn-pl-aspect").addEventListener("click", function () { var o = ["contain", "cover", "fill"]; state.aspect = o[(o.indexOf(state.aspect) + 1) % o.length]; elVideo.style.objectFit = state.aspect; this.textContent = t("aspect") + ": " + state.aspect; saveState(); });
  document.getElementById("btn-pl-speed").addEventListener("click", function () { speedIdx = (speedIdx + 1) % speeds.length; elVideo.playbackRate = speeds[speedIdx]; this.textContent = speeds[speedIdx] + "x"; });
  document.getElementById("btn-pl-loop").addEventListener("click", function () { elVideo.loop = !elVideo.loop; this.textContent = elVideo.loop ? "Loop ON" : "Loop"; });
  document.getElementById("btn-pl-sleep").addEventListener("click", function () { var o = [0, 15, 30, 60, 90]; sleepMinutes = o[(o.indexOf(sleepMinutes) + 1) % o.length]; if (sleepTimer) clearTimeout(sleepTimer); this.textContent = sleepMinutes ? ("Sleep " + sleepMinutes + "m") : "Sleep"; if (sleepMinutes) sleepTimer = setTimeout(closePlayer, sleepMinutes * 60000); });
  document.getElementById("btn-pl-level").addEventListener("click", function () { state.volLevel = !state.volLevel; if (state.volLevel) applyVolumeLeveling(); this.textContent = state.volLevel ? "Level ON" : "Level"; saveState(); });
  document.getElementById("btn-pl-mute").addEventListener("click", function () { elVideo.muted = !elVideo.muted; this.textContent = elVideo.muted ? t("unmute") : t("mute"); });
  document.getElementById("btn-pl-prev").addEventListener("click", function () { zap(-1); });
  document.getElementById("btn-pl-next").addEventListener("click", function () { zap(1); });
  document.getElementById("btn-pl-rw").addEventListener("click", function () { elVideo.currentTime = Math.max(0, elVideo.currentTime - 10); });
  document.getElementById("btn-pl-ff").addEventListener("click", function () { elVideo.currentTime += 10; });
  document.getElementById("btn-pl-toggle").addEventListener("click", function () { if (elVideo.paused) { safePlay(elVideo); this.textContent = t("pause"); } else { elVideo.pause(); this.textContent = t("play"); } });
  document.getElementById("btn-next-ep-cancel").addEventListener("click", function () { if (nextEpTimer) clearInterval(nextEpTimer); elNextBanner.className = "next-ep-banner hidden"; });

  elVideo.addEventListener("timeupdate", function () {
    var c = Math.floor(elVideo.currentTime || 0), d = isFinite(elVideo.duration) ? Math.floor(elVideo.duration) : 0;
    elPTime.textContent = fmtTime(c) + " / " + (d ? fmtTime(d) : "LIVE");
    if (currentItem && !currentItem.isLive && c > 5) {
      activeProfile().resumePositions[currentItem.id] = c;
      var nowMs = Date.now();
      if (nowMs - lastResumeSave > 10000) { lastResumeSave = nowMs; saveState(); }
    }
  });
  elVideo.addEventListener("ended", function () {
    if (!currentItem) return;
    if (activeProfile().watchedIds.indexOf(currentItem.id) < 0) activeProfile().watchedIds.push(currentItem.id);
    saveState();
    if (currentItem.seriesTitle) {
      var list = allChannels(), nextEp = null;
      for (var i = 0; i < list.length; i++) if (list[i].seriesTitle === currentItem.seriesTitle && list[i].episode === currentItem.episode + 1) nextEp = list[i];
      if (nextEp) {
        var left = 10; elNextText.textContent = t("nextEpisode") + " " + left + "s"; elNextBanner.className = "next-ep-banner";
        document.getElementById("btn-next-ep-now").onclick = function () { clearInterval(nextEpTimer); openPlayer(nextEp, 0); };
        nextEpTimer = setInterval(function () { left -= 1; elNextText.textContent = t("nextEpisode") + " " + left + "s"; if (left <= 0) { clearInterval(nextEpTimer); openPlayer(nextEp, 0); } }, 1000);
      }
    }
  });
  elVideo.addEventListener("error", function () {
    if (currentItem && state.syncOnError && state.autoM3u && !resyncTriedForError) {
      resyncTriedForError = true;
      elPStatus.textContent = "Refreshing token from GitHub...";
      syncRemoteGithub(function (ok) {
        if (!inPlayer || !currentItem) return;
        if (ok) {
          var l = allChannels();
          for (var i = 0; i < l.length; i++) {
            if (l[i].id === currentItem.id) { currentItem = l[i]; elVideo.src = l[i].url; elVideo.load(); safePlay(elVideo); return; }
          }
        }
        if (currentItem.backupUrl && !usedBackup) {
          usedBackup = true; elVideo.src = currentItem.backupUrl; elVideo.load(); safePlay(elVideo);
        } else { elPStatus.textContent = "Stream offline."; }
      });
      return;
    }
    if (currentItem && currentItem.backupUrl && !usedBackup) {
      usedBackup = true; elPStatus.textContent = "Switching to backup stream...";
      elVideo.src = currentItem.backupUrl; elVideo.load(); safePlay(elVideo);
      showToast("Primary failed — backup active");
    } else if (retries < 1 && currentItem) {
      retries += 1; elPStatus.textContent = "Retrying stream...";
      setTimeout(function () { if (inPlayer && currentItem) { elVideo.load(); safePlay(elVideo); } }, 2000);
    } else {
      elPStatus.textContent = "Stream offline.";
    }
  });

  document.addEventListener("keydown", function (e) {
    idleMs = 0; elSS.className = "screensaver hidden";
    var code = e.keyCode || e.which;
    if (inPlayer) showOsd();
    /* 0-9 Direct Channel Tuning or PIN Modal */
    if (code >= 48 && code <= 57 && (!document.activeElement || (document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA"))) {
      if (elPinModal.className.indexOf("hidden") < 0) {
        var digit = String(code - 48);
        if (pinBuffer.length < 4) pinBuffer += digit;
        elPinDisplay.textContent = (pinBuffer.replace(/./g, "*") + "----").slice(0, 4);
        if (pinBuffer.length === 4) {
          if (pinBuffer === state.pin) {
            pinUnlocked = true; elPinModal.className = "pin-modal hidden";
            var cbOk = pinCallback; pinCallback = null;
            if (cbOk) cbOk();
          } else {
            showToast("Wrong PIN"); pinBuffer = ""; elPinDisplay.textContent = "----";
          }
        }
        return;
      }
      digitBuf += String(code - 48); elDigit.textContent = "CH " + digitBuf; elDigit.className = "digit-osd";
      if (digitTimer) clearTimeout(digitTimer);
      digitTimer = setTimeout(function () {
        var targetNum = parseInt(digitBuf, 10); digitBuf = ""; elDigit.className = "digit-osd hidden";
        var list = allChannels(); for (var i = 0; i < list.length; i++) if (list[i].channelNumber === targetNum) { openPlayer(list[i], 0); return; }
        showToast("Channel " + targetNum + " not found");
      }, 1200);
      return;
    }
    if (code === KEYS.BACK || code === KEYS.ESC) { e.preventDefault(); if (elPinModal.className.indexOf("hidden") < 0) { elPinModal.className = "pin-modal hidden"; pinCallback = null; } else if (drawerOpen) { drawerOpen = false; elDrawer.className = "player-drawer hidden"; } else if (inPlayer) closePlayer(); else if (view !== "home") { view = "home"; renderView(); } else if (window.webOS && window.webOS.platformBack) window.webOS.platformBack(); return; }
    if (code === KEYS.RED) { e.preventDefault(); if (inPlayer) closePlayer(); view = "home"; renderView(); return; }
    if (code === KEYS.GREEN) { e.preventDefault(); if (inPlayer) closePlayer(); view = "live"; renderView(); return; }
    if (code === KEYS.YELLOW) { e.preventDefault(); if (inPlayer && currentItem) toggleFav(currentItem.id); else { view = "favorites"; renderView(); } return; }
    if (code === KEYS.BLUE) { e.preventDefault(); if (inPlayer) { drawerOpen = !drawerOpen; if (drawerOpen) { renderDrawer(); elDrawer.className = "player-drawer"; } else elDrawer.className = "player-drawer hidden"; } else { view = "epg"; renderView(); } return; }
    if (inPlayer) {
      if (code === KEYS.CH_UP) { e.preventDefault(); zap(1); return; }
      if (code === KEYS.CH_DOWN) { e.preventDefault(); zap(-1); return; }
      if (code === KEYS.PLAY) { safePlay(elVideo); return; }
      if (code === KEYS.PAUSE) { elVideo.pause(); return; }
      if (code === KEYS.STOP) { closePlayer(); return; }
      if (code === KEYS.RW) { elVideo.currentTime = Math.max(0, elVideo.currentTime - 10); return; }
      if (code === KEYS.FF) { elVideo.currentTime += 10; return; }
    }
    if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) return;
    if (code === KEYS.LEFT) { e.preventDefault(); setFocus(findSpatial("left")); }
    else if (code === KEYS.RIGHT) { e.preventDefault(); setFocus(findSpatial("right")); }
    else if (code === KEYS.UP) { e.preventDefault(); setFocus(findSpatial("up")); }
    else if (code === KEYS.DOWN) { e.preventDefault(); setFocus(findSpatial("down")); }
    else if (code === KEYS.OK && focusedEl) { e.preventDefault(); focusedEl.click(); }
  });

  /* Auto-sync GitHub playlists & rotated tokens on boot + interval */
  if (state.autoM3u) {
    syncRemoteGithub();
    if (state.syncIntervalMin > 0) {
      setInterval(syncRemoteGithub, state.syncIntervalMin * 60000);
    }
  }

  updateClockAndReminders();
  setInterval(updateClockAndReminders, 15000);
  setInterval(function () {
    idleMs += 10000;
    if (state.idleMin > 0 && (!inPlayer || elVideo.paused) && idleMs >= state.idleMin * 60000) {
      elSS.className = "screensaver";
    }
  }, 10000);

  view = CFG.launchMode === "live" ? "live" : (CFG.launchMode === "movies" ? "movies" : (CFG.launchMode === "epg" ? "epg" : "home"));
  renderView();
})();
`;
}

export function generateReadmeMd(config: WebOsAppConfig): string {
  const ipkName = getIpkFilename(config);
  return `# ${config.title} v4.1.0 — Final LG webOS 5 OTT App

Target: **${LG_TV_PROFILE.brand} ${LG_TV_PROFILE.model}** · ${LG_TV_PROFILE.webOsVersion} · SDK ${LG_TV_PROFILE.sdkVersion} · Firmware ${LG_TV_PROFILE.firmware}

All 29 Smart TV features are built in with zero external browser redirects:
- 2D Spatial D-Pad navigation + Focus Memory + 0-9 number tuning + Translucent Channel Drawer
- Full Broadcast Player: Failover Backup URLs, Auto-Retry, Resume Timestamps, Speed (0.75x-2x), Loop, Sleep Timer, Radio Mode, Diagnostics Info, Recall Last Channel
- Series & Episodes browser with Auto-Play Next Episode countdown
- Live EPG TV Guide + Show Reminders
- Household Profiles (Family / Kids / Guest) + 4-digit Parental PIN lock
- Bilingual English / বাংলা UI, Night Dimmer, Idle Screensaver, Data Saver, Lite Mode, Storage Meter
- Bundled offline category posters + Custom Branding PNG/JPG support
- Built-in M3U playlist paste, Auto-Refresh URL, and Duplicate Merger

Install \`${ipkName}\` via **webOS Dev Manager** or \`ares-install --device mytv ${ipkName}\`.
`;
}

export function buildGeneratedTextFiles(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  epg?: EpgProgram[],
  profiles?: UserProfile[],
): GeneratedTextFile[] {
  const appInfo = generateAppInfoJson(config);
  const indexHtml = generateTvIndexHtml(config);
  const styleCss = generateTvStyleCss(config);
  const appJs = generateTvAppJs(config, channels, epg, profiles);
  const readme = generateReadmeMd(config);
  const estimatedKb = Math.ceil((appInfo.length + indexHtml.length + styleCss.length + appJs.length) / 1024) + 128;
  const control = generateControlFile(config, estimatedKb);

  return [
    { path: 'appinfo.json', label: 'appinfo.json', language: 'json', content: appInfo, description: 'LG webOS 5 app manifest.' },
    { path: 'index.html', label: 'index.html', language: 'html', content: indexHtml, description: 'Complete TV shell with drawer, screensaver, night dimmer, reminders, and player.' },
    { path: 'style.css', label: 'style.css', language: 'css', content: styleCss, description: 'Chromium 68-safe TV styling with Lite Mode.' },
    { path: 'app.js', label: 'app.js', language: 'javascript', content: appJs, description: 'Full ES5 engine implementing all 29 features with zero external redirects.' },
    { path: 'control', label: 'control (ipk meta)', language: 'text', content: control, description: 'Debian package control file.' },
    { path: 'README-INSTALL.md', label: 'README-INSTALL.md', language: 'markdown', content: readme, description: 'Install guide for LG 32LM636BPTB.' },
  ];
}
