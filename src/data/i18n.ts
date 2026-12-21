import type { AppLanguage } from '../types/webos';

export interface TvStrings {
  home: string;
  liveTv: string;
  guide: string;
  sports: string;
  movies: string;
  search: string;
  myList: string;
  playlists: string;
  profiles: string;
  settings: string;
  watchNow: string;
  resumeFrom: string;
  startOver: string;
  saveToList: string;
  saved: string;
  continueWatching: string;
  liveChannels: string;
  pinnedFavorites: string;
  nowPlaying: string;
  upNext: string;
  remindMe: string;
  reminded: string;
  tuneNow: string;
  channelDrawer: string;
  back: string;
  play: string;
  pause: string;
  mute: string;
  unmute: string;
  aspect: string;
  speed: string;
  repeat: string;
  radioMode: string;
  subtitles: string;
  audio: string;
  quality: string;
  info: string;
  sleepTimer: string;
  lastChannel: string;
  nextEpisode: string;
  noItems: string;
  searchPlaceholder: string;
  recentSearches: string;
  pinRequired: string;
  unlock: string;
  clear: string;
  language: string;
  dataSaver: string;
  liteMode: string;
  nightMode: string;
  screensaver: string;
  storageUsed: string;
  autoRefresh: string;
  editChannel: string;
  hideChannel: string;
  pinChannel: string;
  delete: string;
  episodes: string;
  watched: string;
  backupRestore: string;
}

export const TV_I18N: Record<AppLanguage, TvStrings> = {
  en: {
    home: 'Home',
    liveTv: 'Live TV',
    guide: 'TV Guide',
    sports: 'Sports',
    movies: 'Movies',
    search: 'Search',
    myList: 'My List',
    playlists: 'Playlists',
    profiles: 'Profiles',
    settings: 'Settings',
    watchNow: 'Watch Now',
    resumeFrom: 'Resume',
    startOver: 'Start Over',
    saveToList: 'My List',
    saved: 'Saved',
    continueWatching: 'Continue Watching',
    liveChannels: 'Live TV & Movies',
    pinnedFavorites: 'Pinned Channels',
    nowPlaying: 'Now',
    upNext: 'Next',
    remindMe: 'Remind Me',
    reminded: 'Reminder Set',
    tuneNow: 'Tune Now',
    channelDrawer: 'Channels',
    back: 'Back',
    play: 'Play',
    pause: 'Pause',
    mute: 'Mute',
    unmute: 'Unmute',
    aspect: 'Fit',
    speed: 'Speed',
    repeat: 'Loop',
    radioMode: 'Radio',
    subtitles: 'CC',
    audio: 'Audio',
    quality: 'Quality',
    info: 'Info',
    sleepTimer: 'Sleep',
    lastChannel: 'Recall',
    nextEpisode: 'Next episode in',
    noItems: 'No items here yet.',
    searchPlaceholder: 'Type or use remote keyboard...',
    recentSearches: 'Recent Searches',
    pinRequired: 'Enter 4-digit Parental PIN',
    unlock: 'Unlock',
    clear: 'Clear',
    language: 'Language',
    dataSaver: 'Data Saver (480p max)',
    liteMode: 'Lite Performance Mode',
    nightMode: 'Night Dimmer',
    screensaver: 'Idle Screensaver',
    storageUsed: 'Local Storage Used',
    autoRefresh: 'Auto-Refresh M3U URL',
    editChannel: 'Edit',
    hideChannel: 'Hide',
    pinChannel: 'Pin',
    delete: 'Delete',
    episodes: 'Episodes',
    watched: 'Watched',
    backupRestore: 'Backup / Restore',
  },
  bn: {
    home: 'হোম',
    liveTv: 'লাইভ টিভি',
    guide: 'টিভি গাইড',
    sports: 'স্পোর্টস',
    movies: 'মুভি',
    search: 'খুঁজুন',
    myList: 'আমার তালিকা',
    playlists: 'প্লেলিস্ট',
    profiles: 'প্রোফাইল',
    settings: 'সেটিংস',
    watchNow: 'এখনই দেখুন',
    resumeFrom: 'আবার চালান',
    startOver: 'শুরু থেকে',
    saveToList: 'সেভ করুন',
    saved: 'সেভ করা',
    continueWatching: 'আগের দেখা',
    liveChannels: 'লাইভ টিভি ও মুভি',
    pinnedFavorites: 'পিন করা চ্যানেল',
    nowPlaying: 'চলছে',
    upNext: 'এরপর',
    remindMe: 'মনে করান',
    reminded: 'সেট করা হয়েছে',
    tuneNow: 'চালু করুন',
    channelDrawer: 'চ্যানেল',
    back: 'ফিরুন',
    play: 'চালান',
    pause: 'থামান',
    mute: 'নিঃশব্দ',
    unmute: 'শব্দ চালু',
    aspect: 'মাপ',
    speed: 'গতি',
    repeat: 'লুপ',
    radioMode: 'রেডিও',
    subtitles: 'সাবটাইটেল',
    audio: 'অডিও',
    quality: 'মান',
    info: 'তথ্য',
    sleepTimer: 'স্লিপ',
    lastChannel: 'আগের চ্যানেল',
    nextEpisode: 'পরবর্তী পর্ব',
    noItems: 'এখনও কোনো আইটেম নেই।',
    searchPlaceholder: 'টাইপ করুন বা রিমোট কিবোর্ড ব্যবহার করুন...',
    recentSearches: 'সাম্প্রতিক খোঁজ',
    pinRequired: '৪ সংখ্যার পিন দিন',
    unlock: 'খুলুন',
    clear: 'মুছুন',
    language: 'ভাষা',
    dataSaver: 'ডেটা সেভার (সর্বোচ্চ ৪৮০p)',
    liteMode: 'লাইট পারফরম্যান্স মোড',
    nightMode: 'নাইট ডিমার',
    screensaver: 'স্ক্রিনসেভার',
    storageUsed: 'ব্যবহৃত স্টোরেজ',
    autoRefresh: 'অটো-রিফ্রেশ M3U লিংক',
    editChannel: 'সম্পাদনা',
    hideChannel: 'লুকান',
    pinChannel: 'পিন',
    delete: 'মুছুন',
    episodes: 'পর্বসমূহ',
    watched: 'দেখা হয়েছে',
    backupRestore: 'ব্যাকআপ / রিস্টোর',
  },
};
