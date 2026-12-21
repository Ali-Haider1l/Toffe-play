export type ActiveTab = 'preview' | 'builder' | 'android' | 'channels' | 'guide';

export type LaunchMode = 'hub' | 'live' | 'movies' | 'epg';

export type TvResolution = '1280x720' | '1920x1080';

export type PlayerAspectRatio = 'contain' | 'cover' | 'fill';

export type AppLanguage = 'en' | 'bn';

export type ChannelCategory =
  | 'Live TV'
  | 'Sports'
  | 'Movies'
  | 'Drama'
  | 'News'
  | 'Entertainment'
  | 'Music'
  | 'Kids'
  | 'Custom';

export type ChannelKind = 'hls' | 'mp4';

export type StreamHealthStatus = 'untested' | 'checking' | 'online' | 'cors' | 'offline';

export interface TvHardwareProfile {
  brand: string;
  model: string;
  productCode: string;
  webOsVersion: string;
  sdkVersion: string;
  firmware: string;
  boardType: string;
  chromiumVersion: string;
  nativePanel: string;
  recommendedResolution: TvResolution;
  hdrSupport: string;
}

export interface StreamChannel {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  category: ChannelCategory;
  folder?: string;
  kind: ChannelKind;
  url: string;
  backupUrl?: string;
  subtitleUrl?: string;
  artworkKey?: 'hero' | 'sports' | 'movies' | 'news' | 'kids';
  logoUrl?: string;
  channelNumber?: number;
  year?: string;
  duration?: string;
  isLive?: boolean;
  featured?: boolean;
  pinned?: boolean;
  hidden?: boolean;
  locked?: boolean;
  seriesTitle?: string;
  season?: number;
  episode?: number;
  enabled: boolean;
}

export interface EpgProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  start: number; // epoch ms
  end: number;   // epoch ms
}

export interface ReminderItem {
  id: string;
  channelId: string;
  programTitle: string;
  start: number;
}

export interface UserProfile {
  id: string;
  name: string;
  isKids: boolean;
  accent: string;
  favorites: string[];
  history: string[];
  resumePositions: Record<string, number>;
  watchedIds: string[];
  recentSearches: string[];
}

export interface SubtitleStyle {
  size: 'sm' | 'md' | 'lg';
  color: '#FFFFFF' | '#FFD54F';
  bgOpacity: 0 | 50 | 85;
}

export interface CustomBranding {
  logoDataUrl?: string;
  splashDataUrl?: string;
}

export interface WebOsAppConfig {
  id: string;
  title: string;
  version: string;
  vendor: string;
  description: string;
  launchMode: LaunchMode;
  resolution: TvResolution;
  playerAspectRatio: PlayerAspectRatio;
  showChannelNumbers: boolean;
  language: AppLanguage;
  dataSaver: boolean;
  liteMode: boolean;
  nightDimmer: 0 | 20 | 40;
  idleScreensaverMinutes: 0 | 1 | 5 | 10;
  parentalPin: string;
  autoRefreshM3uUrl: string;
  autoRefreshEpgUrl?: string;
  syncIntervalMinutes: 0 | 15 | 30 | 60 | 360;
  syncOnError: boolean;
  lastSyncAt?: string;
  lastSyncNote?: string;
  subtitleStyle: SubtitleStyle;
  bundleOfflinePosters: boolean;
  accentColor: string;
  bgColor: string;
  disableBackHistoryAPI: boolean;
  handlesRelaunch: boolean;
  supportQuickStart: boolean;
}

export interface RemoteManifestPayload {
  channels?: Partial<StreamChannel>[];
  epg?: EpgProgram[];
  token?: string;
  streamToken?: string;
  updatedAt?: string;
}

export interface AppBackupBundle {
  schemaVersion: 4;
  exportedAt: string;
  config: WebOsAppConfig;
  channels: StreamChannel[];
  epg: EpgProgram[];
  profiles: UserProfile[];
  reminders: ReminderItem[];
}

export interface GeneratedTextFile {
  path: string;
  label: string;
  language: 'json' | 'html' | 'css' | 'javascript' | 'text' | 'markdown';
  content: string;
  description: string;
}
