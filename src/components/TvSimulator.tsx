import { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Bell,
  Bookmark,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerUpLeft,
  Download,
  EyeOff,
  Film,
  Home,
  Info,
  Languages,
  ListPlus,
  Lock,
  Moon,
  Pause,
  Pin,
  Play,
  Radio,
  Repeat,
  RotateCcw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Subtitles,
  Trophy,
  Tv,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ARTWORK_ASSETS, LG_TV_PROFILE } from '../data/defaults';
import { TV_I18N } from '../data/i18n';
import type {
  ChannelCategory,
  CustomBranding,
  EpgProgram,
  PlayerAspectRatio,
  ReminderItem,
  StreamChannel,
  SubtitleStyle,
  UserProfile,
  WebOsAppConfig,
} from '../types/webos';
import {
  estimateStorageBytes,
  mergeDuplicateChannels,
  parseM3uPlaylist,
  srtToWebVtt,
} from '../utils/parsers';
import { getIpkFilename } from '../utils/webosTemplates';

interface TvSimulatorProps {
  config: WebOsAppConfig;
  channels: StreamChannel[];
  profiles: UserProfile[];
  activeProfile: UserProfile;
  epg: EpgProgram[];
  reminders: ReminderItem[];
  branding: CustomBranding;
  onToggleFavorite: (id: string) => void;
  onRecordHistory: (id: string) => void;
  onSaveResume: (id: string, seconds: number) => void;
  onMarkWatched: (id: string) => void;
  onAddRecentSearch: (term: string) => void;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (name: string, isKids: boolean) => void;
  onClearProfileData: (kind: 'favorites' | 'history') => void;
  onAddChannels: (items: StreamChannel[]) => void;
  onUpdateChannel: (id: string, patch: Partial<StreamChannel>) => void;
  onDeleteChannel: (id: string) => void;
  onReplaceChannels: (next: StreamChannel[]) => void;
  onAddReminder: (item: ReminderItem) => void;
  onRemoveReminder: (id: string) => void;
  onChangeConfig: (next: WebOsAppConfig) => void;
  onGithubSync: (urlOverride?: string, epgOverride?: string, silent?: boolean) => Promise<StreamChannel[] | null>;
  isSyncing: boolean;
  onDownloadIpk: () => void;
  onGoToGuide: () => void;
  onGoToBuilder: () => void;
  isBuilding: boolean;
  previewChannelId?: string | null;
  onClearPreviewChannel?: () => void;
}

type TvNavView =
  | 'home'
  | 'live'
  | 'epg'
  | 'sports'
  | 'movies'
  | 'search'
  | 'favorites'
  | 'playlists'
  | 'profiles'
  | 'settings'
  | 'detail';

const LIVE_CATEGORIES: ('All' | ChannelCategory)[] = [
  'All',
  'Live TV',
  'News',
  'Sports',
  'Movies',
  'Drama',
  'Kids',
  'Music',
  'Custom',
];

const KEYBOARD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [0, 15, 30, 60, 90];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function getArtworkUrl(key?: StreamChannel['artworkKey']): string {
  if (!key) return ARTWORK_ASSETS.hero;
  return ARTWORK_ASSETS[key] || ARTWORK_ASSETS.hero;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.floor(sec);
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

function formatClockTime(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TvSimulator({
  config,
  channels,
  profiles,
  activeProfile,
  epg,
  reminders,
  branding,
  onToggleFavorite,
  onRecordHistory,
  onSaveResume,
  onMarkWatched,
  onAddRecentSearch,
  onSwitchProfile,
  onCreateProfile,
  onClearProfileData,
  onAddChannels,
  onUpdateChannel,
  onDeleteChannel,
  onReplaceChannels,
  onAddReminder,
  onRemoveReminder,
  onChangeConfig,
  onGithubSync,
  isSyncing,
  onDownloadIpk,
  onGoToGuide,
  onGoToBuilder,
  isBuilding,
  previewChannelId,
  onClearPreviewChannel,
}: TvSimulatorProps) {
  const t = TV_I18N[config.language || 'en'];

  const visibleChannels = useMemo(() => {
    return channels.filter((c) => {
      if (!c.enabled || c.hidden) return false;
      if (activeProfile.isKids && c.locked && c.category !== 'Kids') return false;
      return true;
    });
  }, [channels, activeProfile.isKids]);

  const featuredChannels = useMemo(() => {
    const f = visibleChannels.filter((c) => c.featured);
    return f.length ? f : visibleChannels.slice(0, 4);
  }, [visibleChannels]);

  const sidebarItems = useMemo(
    () => [
      { id: 'home' as const, label: t.home, icon: Home },
      { id: 'live' as const, label: t.liveTv, icon: Tv },
      { id: 'epg' as const, label: t.guide, icon: CalendarClock },
      { id: 'sports' as const, label: t.sports, icon: Trophy },
      { id: 'movies' as const, label: t.movies, icon: Film },
      { id: 'search' as const, label: t.search, icon: Search },
      { id: 'favorites' as const, label: t.myList, icon: Bookmark },
      { id: 'playlists' as const, label: t.playlists, icon: ListPlus },
      { id: 'profiles' as const, label: t.profiles, icon: Users },
      { id: 'settings' as const, label: t.settings, icon: Settings },
    ],
    [t],
  );

  const [view, setView] = useState<TvNavView>(
    config.launchMode === 'live'
      ? 'live'
      : config.launchMode === 'movies'
        ? 'movies'
        : config.launchMode === 'epg'
          ? 'epg'
          : 'home',
  );
  const [liveCategory, setLiveCategory] = useState<'All' | ChannelCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<'All' | 'Live' | 'VOD' | 'Saved'>('All');
  const [heroIndex, setHeroIndex] = useState(0);
  const [detailChannel, setDetailChannel] = useState<StreamChannel | null>(null);
  const [playingChannel, setPlayingChannel] = useState<StreamChannel | null>(null);
  const [lastChannelId, setLastChannelId] = useState<string | null>(null);
  const [pendingStartAt, setPendingStartAt] = useState(0);
  const [usedBackup, setUsedBackup] = useState(false);

  // Player controls state
  const [aspectMode, setAspectMode] = useState<PlayerAspectRatio>(config.playerAspectRatio || 'contain');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playerStatus, setPlayerStatus] = useState('Connecting...');
  const [isBuffering, setIsBuffering] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [radioMode, setRadioMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [volLevel, setVolLevel] = useState(false);
  const [qualities, setQualities] = useState<{ index: number; label: string }[]>([]);
  const [selectedQuality, setSelectedQuality] = useState(-1);
  const [audioTracks, setAudioTracks] = useState<{ index: number; label: string }[]>([]);
  const [selectedAudio, setSelectedAudio] = useState(-1);
  const [subtitleBlobUrl, setSubtitleBlobUrl] = useState<string | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [diagStats, setDiagStats] = useState({ res: '—', bitrate: '—', buffer: '0s' });
  const [nextEpCandidate, setNextEpCandidate] = useState<StreamChannel | null>(null);
  const [nextEpCountdown, setNextEpCountdown] = useState(0);

  // PIN modal
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinTarget, setPinTarget] = useState<{ ch: StreamChannel; startAt: number } | null>(null);
  const [pinEntry, setPinEntry] = useState('');

  // Keypad, Reminders, Screensaver, Forms
  const [digitBuffer, setDigitBuffer] = useState('');
  const [showNumPad, setShowNumPad] = useState(false);
  const [activeReminderBanner, setActiveReminderBanner] = useState<ReminderItem | null>(null);
  const [screensaverActive, setScreensaverActive] = useState(false);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileKids, setNewProfileKids] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [m3uRaw, setM3uRaw] = useState('');
  const [m3uUrl, setM3uUrl] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [clock, setClock] = useState(() => {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [nowEpoch, setNowEpoch] = useState(() => Date.now());

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryCountRef = useRef(0);
  const resyncTriedRef = useRef(false);
  const sleepTimerRef = useRef<number | null>(null);
  const digitTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const lastResumeSaveRef = useRef(0);
  const subInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const audioCompRef = useRef<DynamicsCompressorNode | null>(null);

  const accent = config.accentColor || '#F26422';
  const ipkFilename = getIpkFilename(config);

  useEffect(() => {
    setAspectMode(config.playerAspectRatio || 'contain');
  }, [config.playerAspectRatio]);

  useEffect(() => {
    if (config.launchMode === 'live') setView('live');
    else if (config.launchMode === 'movies') setView('movies');
    else if (config.launchMode === 'epg') setView('epg');
    else setView('home');
  }, [config.launchMode]);

  // Clock + Reminders ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setClock(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
      setNowEpoch(d.getTime());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!reminders.length) return;
    const due = reminders.find((r) => r.start <= nowEpoch + 60000 && r.start >= nowEpoch - 120000);
    if (due) {
      setActiveReminderBanner(due);
      onRemoveReminder(due.id);
    }
  }, [nowEpoch, reminders, onRemoveReminder]);

  // Hero rotation
  useEffect(() => {
    if (view !== 'home' || playingChannel || featuredChannels.length < 2 || config.liteMode) return;
    const id = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % featuredChannels.length);
    }, 7000);
    return () => window.clearInterval(id);
  }, [view, playingChannel, featuredChannels.length, config.liteMode]);

  useEffect(() => {
    if (heroIndex >= featuredChannels.length) setHeroIndex(0);
  }, [featuredChannels.length, heroIndex]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Idle screensaver
  const resetIdle = () => {
    setScreensaverActive(false);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (config.idleScreensaverMinutes > 0) {
      idleTimerRef.current = window.setTimeout(() => {
        if (!playingChannel || !isPlaying) setScreensaverActive(true);
      }, config.idleScreensaverMinutes * 60000);
    }
  };

  useEffect(() => {
    resetIdle();
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.idleScreensaverMinutes, playingChannel, isPlaying]);

  // Next episode countdown
  useEffect(() => {
    if (!nextEpCandidate || nextEpCountdown <= 0) return;
    const id = window.setTimeout(() => {
      if (nextEpCountdown === 1) {
        const next = nextEpCandidate;
        setNextEpCandidate(null);
        setNextEpCountdown(0);
        startPlayback(next, 0);
      } else {
        setNextEpCountdown((c) => c - 1);
      }
    }, 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextEpCandidate, nextEpCountdown]);

  // Revoke subtitle blob on unmount/change
  useEffect(() => {
    return () => {
      if (subtitleBlobUrl) URL.revokeObjectURL(subtitleBlobUrl);
    };
  }, [subtitleBlobUrl]);

  // Cleanup sleep timer
  useEffect(() => {
    return () => {
      if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
      if (digitTimerRef.current) window.clearTimeout(digitTimerRef.current);
    };
  }, []);

  // Volume leveling via Web Audio API DynamicsCompressorNode
  useEffect(() => {
    const video = videoRef.current;
    if (!playingChannel || !video) return;
    if (!volLevel) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx || audioCtxRef.current) return;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(video);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.ratio.value = 6;
      source.connect(comp);
      comp.connect(ctx.destination);
      audioCtxRef.current = ctx;
      audioSourceRef.current = source;
      audioCompRef.current = comp;
    } catch { /* ignore CORS media taint */ }
  }, [volLevel, playingChannel]);

  // Built-in HLS.js / MP4 video engine with failover backup URL & quality/audio switcher
  useEffect(() => {
    if (!playingChannel) return;
    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const activeUrl = usedBackup && playingChannel.backupUrl ? playingChannel.backupUrl : playingChannel.url;
    setPlayerStatus(usedBackup ? 'Connecting (Backup)...' : 'Connecting...');
    setIsBuffering(true);
    setCurrentTime(0);
    setDuration(0);
    setQualities([]);
    setSelectedQuality(-1);
    setAudioTracks([]);
    setSelectedAudio(-1);
    retryCountRef.current = 0;

    const isHls = playingChannel.kind === 'hls' || activeUrl.toLowerCase().includes('.m3u8');

    const failOrSwitch = () => {
      if (config.syncOnError && config.autoRefreshM3uUrl?.trim() && !resyncTriedRef.current) {
        resyncTriedRef.current = true;
        setPlayerStatus('Refreshing token from GitHub...');
        void onGithubSync(undefined, undefined, true).then((updatedList) => {
          if (updatedList) {
            const fresh = updatedList.find((c) => c.id === playingChannel.id);
            if (fresh && fresh.url !== activeUrl) {
              setToast('Token updated from GitHub — reloading');
              setPlayingChannel(fresh);
              return;
            }
          }
          if (!usedBackup && playingChannel.backupUrl) {
            setUsedBackup(true);
            setToast('Primary failed — switched to backup stream');
            return;
          }
          setIsBuffering(false);
          setPlayerStatus('Stream offline or blocked by CORS');
          setIsPlaying(false);
        });
        return;
      }
      if (!usedBackup && playingChannel.backupUrl) {
        setUsedBackup(true);
        setToast('Primary failed — switched to backup stream');
        return;
      }
      if (retryCountRef.current < 1) {
        retryCountRef.current += 1;
        setPlayerStatus('Retrying stream...');
        window.setTimeout(() => {
          hlsRef.current?.startLoad();
          video.load();
          video.play().catch(() => {});
        }, 1800);
        return;
      }
      setIsBuffering(false);
      setPlayerStatus('Stream offline or blocked by CORS');
      setIsPlaying(false);
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        capLevelToPlayerSize: config.dataSaver,
      });
      hlsRef.current = hls;
      hls.loadSource(activeUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const lvlList = (data.levels || []).map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `L${idx + 1}`,
        }));
        setQualities(lvlList);

        if (config.dataSaver && lvlList.length) {
          const capIdx = data.levels.reduce((best, lvl, idx) => {
            if (lvl.height && lvl.height <= 480) return idx;
            return best;
          }, -1);
          if (capIdx >= 0) {
            hls.autoLevelCapping = capIdx;
            setSelectedQuality(capIdx);
          }
        }

        if (pendingStartAt > 5) {
          try { video.currentTime = pendingStartAt; } catch { /* ignore */ }
        }
        video.playbackRate = SPEEDS[speedIdx];
        video.loop = isLooping;
        setPlayerStatus(playingChannel.isLive ? 'LIVE · HLS' : 'Playing · HLS');
        setIsBuffering(false);
        video.play().then(() => setIsPlaying(true)).catch(() => {
          setIsPlaying(false);
          setPlayerStatus('Click Play to start');
        });
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, data) => {
        setAudioTracks(
          (data.audioTracks || []).map((tr, idx) => ({
            index: idx,
            label: tr.name || tr.lang || `Audio ${idx + 1}`,
          })),
        );
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        const lvl = hls.levels[data.level];
        if (lvl) {
          setDiagStats((prev) => ({
            ...prev,
            res: lvl.width && lvl.height ? `${lvl.width}×${lvl.height}` : prev.res,
            bitrate: lvl.bitrate ? `${Math.round(lvl.bitrate / 1000)} kbps` : prev.bitrate,
          }));
        }
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) failOrSwitch();
      });
    } else {
      video.src = activeUrl;
      video.load();
      if (pendingStartAt > 5) {
        try { video.currentTime = pendingStartAt; } catch { /* ignore */ }
      }
      video.playbackRate = SPEEDS[speedIdx];
      video.loop = isLooping;
      video.play().then(() => {
        setIsPlaying(true);
        setIsBuffering(false);
        setPlayerStatus('Playing');
      }).catch(() => {
        setIsBuffering(false);
        setIsPlaying(false);
        setPlayerStatus('Click Play to start');
      });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingChannel, usedBackup, config.dataSaver]);

  // Diagnostics refresher when info overlay is open
  useEffect(() => {
    if (!infoOpen || !playingChannel) return;
    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (!v) return;
      let buf = 0;
      if (v.buffered.length) {
        buf = Math.max(0, v.buffered.end(v.buffered.length - 1) - v.currentTime);
      }
      setDiagStats((prev) => ({
        res: v.videoWidth && v.videoHeight ? `${v.videoWidth}×${v.videoHeight}` : prev.res,
        bitrate: prev.bitrate,
        buffer: `${buf.toFixed(1)}s`,
      }));
    }, 1000);
    return () => window.clearInterval(id);
  }, [infoOpen, playingChannel]);

  useEffect(() => {
    if (previewChannelId) {
      const found = channels.find((c) => c.id === previewChannelId);
      if (found) attemptOpenPlayer(found, 0);
      onClearPreviewChannel?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewChannelId]);

  const showToast = (msg: string) => setToast(msg);

  const attemptOpenPlayer = (ch: StreamChannel, startAt = 0) => {
    if (ch.locked && !pinUnlocked) {
      setPinEntry('');
      setPinTarget({ ch, startAt });
      return;
    }
    startPlayback(ch, startAt);
  };

  const startPlayback = (ch: StreamChannel, startAt = 0) => {
    if (playingChannel && playingChannel.id !== ch.id) {
      setLastChannelId(playingChannel.id);
    }
    resyncTriedRef.current = false;
    setPendingStartAt(startAt);
    setUsedBackup(false);
    setDrawerOpen(false);
    setInfoOpen(false);
    setRadioMode(false);
    setNextEpCandidate(null);
    setNextEpCountdown(0);
    onRecordHistory(ch.id);
    setPlayingChannel(ch);
  };

  const openTile = (ch: StreamChannel) => {
    if (ch.category === 'Movies' || ch.category === 'Drama' || ch.category === 'Kids' || ch.seriesTitle) {
      setDetailChannel(ch);
      setView('detail');
    } else {
      const resume = activeProfile.resumePositions[ch.id] || 0;
      attemptOpenPlayer(ch, resume);
    }
  };

  const closePlayer = () => {
    if (playingChannel && videoRef.current && !playingChannel.isLive && videoRef.current.currentTime > 5) {
      onSaveResume(playingChannel.id, Math.floor(videoRef.current.currentTime));
    }
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setPlayingChannel(null);
    setDrawerOpen(false);
    setInfoOpen(false);
    setRadioMode(false);
    setNextEpCandidate(null);
    setNextEpCountdown(0);
  };

  const zapChannel = (delta: -1 | 1) => {
    if (!visibleChannels.length) return;
    const idx = playingChannel ? visibleChannels.findIndex((c) => c.id === playingChannel.id) : 0;
    const next = visibleChannels[(idx + delta + visibleChannels.length) % visibleChannels.length];
    attemptOpenPlayer(next, 0);
    showToast(`CH ${pad(next.channelNumber || 1)} · ${next.title}`);
  };

  const recallLastChannel = () => {
    if (!lastChannelId) {
      showToast('No previous channel yet');
      return;
    }
    const found = visibleChannels.find((c) => c.id === lastChannelId);
    if (found) attemptOpenPlayer(found, 0);
  };

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => { setIsPlaying(true); setPlayerStatus('Playing'); }).catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
      setPlayerStatus('Paused');
    }
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, v.currentTime + delta);
  };

  const cycleAspect = () => {
    const order: PlayerAspectRatio[] = ['contain', 'cover', 'fill'];
    const next = order[(order.indexOf(aspectMode) + 1) % order.length];
    setAspectMode(next);
    showToast(`Fit: ${next}`);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (videoRef.current) videoRef.current.playbackRate = SPEEDS[nextIdx];
    showToast(`Speed: ${SPEEDS[nextIdx]}×`);
  };

  const cycleSleep = () => {
    const next = SLEEP_OPTIONS[(SLEEP_OPTIONS.indexOf(sleepMinutes) + 1) % SLEEP_OPTIONS.length];
    setSleepMinutes(next);
    if (sleepTimerRef.current) window.clearTimeout(sleepTimerRef.current);
    if (next > 0) {
      sleepTimerRef.current = window.setTimeout(() => {
        closePlayer();
        setSleepMinutes(0);
        showToast('Sleep timer stopped playback');
      }, next * 60000);
      showToast(`Sleep timer: ${next} min`);
    } else {
      showToast('Sleep timer off');
    }
  };

  const handleQualityChange = (idx: number) => {
    setSelectedQuality(idx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = idx;
      showToast(idx === -1 ? 'Quality: Auto' : `Quality: ${qualities.find((q) => q.index === idx)?.label || idx}`);
    }
  };

  const handleAudioChange = (idx: number) => {
    setSelectedAudio(idx);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = idx;
      showToast(`Audio: ${audioTracks.find((a) => a.index === idx)?.label || idx}`);
    }
  };

  const handleSubtitleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const vtt = srtToWebVtt(raw);
      if (subtitleBlobUrl) URL.revokeObjectURL(subtitleBlobUrl);
      const blob = new Blob([vtt], { type: 'text/vtt' });
      setSubtitleBlobUrl(URL.createObjectURL(blob));
      setSubtitlesEnabled(true);
      showToast(`Loaded subtitles: ${file.name}`);
    } catch {
      showToast('Could not parse subtitle file');
    } finally {
      e.target.value = '';
    }
  };

  const handleDigitInput = (digit: string) => {
    const next = (digitBuffer + digit).slice(-3);
    setDigitBuffer(next);
    if (digitTimerRef.current) window.clearTimeout(digitTimerRef.current);
    digitTimerRef.current = window.setTimeout(() => {
      const num = parseInt(next, 10);
      setDigitBuffer('');
      const match = visibleChannels.find((c) => c.channelNumber === num);
      if (match) attemptOpenPlayer(match, 0);
      else showToast(`Channel ${num} not found`);
    }, 1100);
  };

  const handlePinKey = (k: string) => {
    if (k === 'CLR') { setPinEntry(''); return; }
    if (k === 'CANCEL') { setPinTarget(null); setPinEntry(''); return; }
    const next = (pinEntry + k).slice(0, 4);
    setPinEntry(next);
    if (next.length === 4) {
      if (next === (config.parentalPin || '1234')) {
        setPinUnlocked(true);
        const target = pinTarget;
        setPinTarget(null);
        setPinEntry('');
        if (target) startPlayback(target.ch, target.startAt);
        showToast('Parental lock unlocked');
      } else {
        showToast('Wrong PIN');
        setPinEntry('');
      }
    }
  };

  const handleVideoEnded = () => {
    if (!playingChannel) return;
    onMarkWatched(playingChannel.id);
    if (playingChannel.seriesTitle && playingChannel.episode) {
      const nextEp = visibleChannels.find(
        (c) => c.seriesTitle === playingChannel.seriesTitle && c.episode === (playingChannel.episode || 0) + 1,
      );
      if (nextEp) {
        setNextEpCandidate(nextEp);
        setNextEpCountdown(10);
      }
    }
  };

  const handleLoadM3uUrl = async () => {
    const clean = m3uUrl.trim();
    if (!/^https?:\/\//i.test(clean)) {
      showToast('Enter a valid http/https M3U URL');
      return;
    }
    try {
      const res = await fetch(clean);
      if (!res.ok) throw new Error('HTTP error');
      const text = await res.text();
      const parsed = parseM3uPlaylist(text, channels.length + 1);
      if (!parsed.length) {
        showToast('No playable streams found in playlist');
        return;
      }
      onAddChannels(parsed);
      setM3uUrl('');
      showToast(`Imported ${parsed.length} channels inside app`);
    } catch {
      showToast('Could not fetch M3U URL (CORS or offline)');
    }
  };

  const handlePasteM3u = () => {
    const parsed = parseM3uPlaylist(m3uRaw, channels.length + 1);
    if (!parsed.length) {
      showToast('No valid http/https stream entries found');
      return;
    }
    onAddChannels(parsed);
    setM3uRaw('');
    showToast(`Added ${parsed.length} channels inside app`);
  };

  const handleQuickPlay = () => {
    const clean = quickUrl.trim();
    if (!/^https?:\/\//i.test(clean)) {
      showToast('Enter a valid .m3u8 or .mp4 URL');
      return;
    }
    startPlayback({
      id: `quick-${Date.now()}`,
      title: 'Direct Stream',
      subtitle: clean,
      category: 'Custom',
      kind: clean.toLowerCase().includes('.mp4') ? 'mp4' : 'hls',
      url: clean,
      artworkKey: 'hero',
      channelNumber: channels.length + 1,
      duration: 'LIVE',
      isLive: true,
      enabled: true,
    });
  };

  const handleRemote = (
    key:
      | 'up'
      | 'down'
      | 'left'
      | 'right'
      | 'ok'
      | 'back'
      | 'red'
      | 'green'
      | 'yellow'
      | 'blue'
      | 'ch-up'
      | 'ch-down'
      | 'play-pause'
      | 'recall',
  ) => {
    resetIdle();
    if (key === 'red') { closePlayer(); setView('home'); return; }
    if (key === 'green') { closePlayer(); setView('live'); return; }
    if (key === 'yellow') {
      if (playingChannel) {
        onToggleFavorite(playingChannel.id);
        showToast(activeProfile.favorites.includes(playingChannel.id) ? 'Removed from My List' : 'Saved to My List');
      } else {
        setView('favorites');
      }
      return;
    }
    if (key === 'blue') {
      if (playingChannel) setDrawerOpen((o) => !o);
      else setView('epg');
      return;
    }
    if (key === 'recall') { recallLastChannel(); return; }
    if (key === 'back') {
      if (pinTarget) { setPinTarget(null); setPinEntry(''); }
      else if (drawerOpen) setDrawerOpen(false);
      else if (playingChannel) closePlayer();
      else if (view === 'detail') setView('movies');
      else if (view !== 'home') setView('home');
      else showToast('Back (461): Exit prompt on LG TV');
      return;
    }
    if (key === 'ch-up') { zapChannel(1); return; }
    if (key === 'ch-down') { zapChannel(-1); return; }
    if (key === 'play-pause') {
      if (playingChannel) togglePlayPause();
      else if (visibleChannels[0]) attemptOpenPlayer(visibleChannels[0], 0);
      return;
    }
    if (key === 'up' || key === 'down') {
      if (playingChannel) { zapChannel(key === 'up' ? 1 : -1); return; }
      const ids = sidebarItems.map((s) => s.id);
      const curr = view === 'detail' ? 'movies' : view;
      const idx = ids.indexOf(curr);
      setView(ids[(idx + (key === 'down' ? 1 : -1) + ids.length) % ids.length]);
      return;
    }
    if (key === 'left' || key === 'right') {
      if (playingChannel) seekBy(key === 'right' ? 10 : -10);
      else if (view === 'home' && featuredChannels.length > 1) {
        setHeroIndex((p) => (p + (key === 'right' ? 1 : -1) + featuredChannels.length) % featuredChannels.length);
      }
      return;
    }
    if (key === 'ok') {
      if (playingChannel) togglePlayPause();
      else if (view === 'detail' && detailChannel) attemptOpenPlayer(detailChannel, 0);
      else if (featuredChannels[heroIndex]) attemptOpenPlayer(featuredChannels[heroIndex], 0);
    }
  };

  const renderCard = (ch: StreamChannel) => {
    const artKey = ch.artworkKey || 'hero';
    const isFav = activeProfile.favorites.includes(ch.id);
    const isWatched = activeProfile.watchedIds.includes(ch.id);
    const resumeSec = activeProfile.resumePositions[ch.id] || 0;

    return (
      <div
        key={ch.id}
        className={`group relative overflow-hidden rounded-lg border border-white/10 bg-[#161A22] ${
          config.liteMode ? '' : 'transition-transform duration-150 hover:scale-[1.02] hover:border-[#F26422]'
        }`}
      >
        <button type="button" onClick={() => openTile(ch)} className="block w-full text-left cursor-pointer">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#1B202C]">
            {ch.logoUrl && !imageErrors[ch.id] ? (
              <img
                src={ch.logoUrl}
                alt={ch.title}
                referrerPolicy="no-referrer"
                onError={() => setImageErrors((p) => ({ ...p, [ch.id]: true }))}
                className="h-full w-full bg-[#11141A] object-contain p-3"
              />
            ) : !imageErrors[artKey] ? (
              <img
                src={getArtworkUrl(ch.artworkKey)}
                alt={ch.title}
                referrerPolicy="no-referrer"
                onError={() => setImageErrors((p) => ({ ...p, [artKey]: true }))}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#181C26] text-white/40">
                <Tv className="h-6 w-6" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
            <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[9px] text-white/90">
              <span className="font-mono font-semibold text-[#FF8A50]">
                {ch.pinned ? 'PIN · ' : ''}
                {config.showChannelNumbers ? `CH ${pad(ch.channelNumber || 1)}` : ch.category}
              </span>
              <span className="font-mono text-white/85 flex items-center gap-1">
                {ch.locked && <Lock className="h-2.5 w-2.5 text-[#FFD54F]" />}
                {isWatched && <Check className="h-2.5 w-2.5 text-[#31B272]" />}
                {ch.duration || ch.kind.toUpperCase()}
              </span>
            </div>
            {resumeSec > 10 && (
              <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/15">
                <div className="h-full bg-[#F26422]" style={{ width: '42%' }} />
              </div>
            )}
          </div>
          <div className="p-2">
            <p className="font-display text-xs font-semibold text-white truncate">{ch.title}</p>
            <p className="text-[10px] text-[#9BA3B4] truncate">
              {ch.folder ? `${ch.folder} · ` : ''}{ch.subtitle}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(ch.id); }}
          aria-label={isFav ? `Remove ${ch.title} from My List` : `Save ${ch.title} to My List`}
          className={`absolute right-1.5 top-1.5 rounded-md p-1 transition-colors cursor-pointer ${
            isFav ? 'bg-[#F26422] text-white' : 'bg-black/60 text-white/80 hover:bg-black/85'
          }`}
        >
          <Bookmark className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`} />
        </button>
      </div>
    );
  };

  const activeDetailChannel = detailChannel
    ? channels.find((c) => c.id === detailChannel.id) || detailChannel
    : null;
  const heroItem = featuredChannels[heroIndex] || visibleChannels[0];
  const pinnedChannels = visibleChannels.filter((c) => c.pinned);
  const recentChannels = activeProfile.history
    .map((id) => visibleChannels.find((c) => c.id === id))
    .filter((c): c is StreamChannel => Boolean(c));
  const favoriteChannels = visibleChannels.filter((c) => activeProfile.favorites.includes(c.id));
  const filteredLive = visibleChannels.filter((c) => liveCategory === 'All' || c.category === liveCategory);
  const filteredSearch = visibleChannels.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.subtitle.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      (c.folder || '').toLowerCase().includes(q);
    const matchesF =
      searchFilter === 'All' ||
      (searchFilter === 'Live' && c.isLive) ||
      (searchFilter === 'VOD' && !c.isLive) ||
      (searchFilter === 'Saved' && activeProfile.favorites.includes(c.id));
    return matchesQ && matchesF;
  });

  const subtitleFontSize =
    config.subtitleStyle.size === 'lg' ? '18px' : config.subtitleStyle.size === 'sm' ? '12px' : '15px';

  const storageKb = (estimateStorageBytes() / 1024).toFixed(1);

  return (
    <div
      className="mx-auto max-w-[1320px] px-4 py-7 sm:px-6 lg:px-8 lg:py-9"
      onMouseMove={resetIdle}
      onKeyDown={(e) => {
        resetIdle();
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
        if (/^[0-9]$/.test(e.key)) handleDigitInput(e.key);
      }}
      tabIndex={-1}
    >
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="mb-1.5 text-xs text-[#9BA3B4]">
            <span>{LG_TV_PROFILE.brand} {LG_TV_PROFILE.model}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span>{LG_TV_PROFILE.webOsVersion}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span className="tabular-nums">v{config.version}</span>
            <span aria-hidden="true" className="mx-2 text-white/25">·</span>
            <span>{config.language === 'bn' ? 'বাংলা / EN' : 'EN / বাংলা'}</span>
          </p>
          <h1 className="font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Complete Smart TV suite — all 29 features built in.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#A8B0C0]">
            Broadcast player, EPG guide, reminders, profiles, PIN lock, offline posters, bilingual EN/BN UI, and backup failover — packaged straight into <code className="font-mono text-white">{ipkFilename}</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeConfig({ ...config, language: config.language === 'en' ? 'bn' : 'en' })}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#15181F] px-3 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            <Languages className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{config.language === 'en' ? 'বাংলা' : 'English'}</span>
          </button>
          <button
            type="button"
            onClick={onGoToBuilder}
            className="rounded-md border border-white/12 bg-[#15181F] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            Package Settings
          </button>
          <button
            type="button"
            onClick={onGoToGuide}
            className="rounded-md border border-white/12 bg-[#15181F] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#1C2029] cursor-pointer"
          >
            Install Guide
          </button>
        </div>
      </div>

      {/* Main TV Frame + Magic Remote */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-9 flex flex-col rounded-xl border border-white/10 bg-[#15181F] p-3.5 sm:p-4">
          <div className="rounded-lg border border-white/12 bg-[#060709] p-2 sm:p-2.5">
            <div className="relative aspect-video w-full overflow-hidden rounded bg-[#0E1014]">
              {/* Left Rail */}
              <div className="absolute inset-y-0 left-0 z-10 flex w-[124px] sm:w-[148px] flex-col justify-between border-r border-white/8 bg-[#090B0E] p-2 sm:p-2.5 overflow-y-auto">
                <div>
                  <div className="mb-2.5 flex items-center gap-2 px-1">
                    {branding.logoDataUrl ? (
                      <img src={branding.logoDataUrl} alt="" className="h-6 w-6 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        {(config.title || 'T').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="font-display text-xs font-bold text-white truncate">
                      {config.title || 'Toffee TV'}
                    </span>
                  </div>
                  <nav className="space-y-0.5">
                    {sidebarItems.map((item) => {
                      const Icon = item.icon;
                      const active = view === item.id || (view === 'detail' && item.id === 'movies');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => { closePlayer(); setView(item.id); }}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-[10.5px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                            active ? 'bg-[#1A1E28] text-white' : 'text-[#8F97A8] hover:bg-white/[0.04] hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" style={active ? { color: accent } : undefined} aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>
                <div className="border-t border-white/6 px-1 pt-2 mt-2">
                  <p className="text-[9px] font-semibold truncate" style={{ color: activeProfile.accent }}>
                    {activeProfile.name}{activeProfile.isKids ? ' · Kids' : ''}
                  </p>
                  <p className="font-mono text-xs font-semibold text-[#D6DBE4] tabular-nums">{clock}</p>
                  <p className="text-[8.5px] text-[#7D8596] truncate">{LG_TV_PROFILE.model}</p>
                </div>
              </div>

              {/* Content Viewport */}
              <div className="h-full overflow-y-auto pl-[124px] sm:pl-[148px]">
                <div className="space-y-4 p-3 sm:p-5">
                  {view === 'home' && heroItem && (
                    <>
                      <div className="relative min-h-[165px] overflow-hidden rounded-xl border border-white/10 sm:min-h-[205px]">
                        {!imageErrors[heroItem.artworkKey || 'hero'] ? (
                          <img
                            src={getArtworkUrl(heroItem.artworkKey)}
                            alt={heroItem.title}
                            referrerPolicy="no-referrer"
                            onError={() => setImageErrors((p) => ({ ...p, [heroItem.artworkKey || 'hero']: true }))}
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                        ) : (
                          <div className="absolute inset-0 bg-[#1B1F29]" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-r from-black/92 via-black/68 to-black/15" />
                        <div className="relative flex min-h-[165px] flex-col justify-end p-4 sm:min-h-[205px] sm:p-6">
                          <p className="text-[10px] font-medium text-[#FF8A50]">
                            {heroItem.duration || 'LIVE'} · {heroItem.category}
                          </p>
                          <h2 className="mt-1 max-w-md font-display text-lg font-bold leading-tight text-white sm:text-2xl">
                            {heroItem.title}
                          </h2>
                          <p className="mt-1 max-w-md text-[11px] text-[#C6CDD9] sm:text-xs">
                            {heroItem.subtitle}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => attemptOpenPlayer(heroItem, activeProfile.resumePositions[heroItem.id] || 0)}
                              className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              style={{ backgroundColor: accent }}
                            >
                              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                              <span>{t.watchNow}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(heroItem.id)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-black/55 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/80 cursor-pointer"
                            >
                              <Bookmark className={`h-3 w-3 ${activeProfile.favorites.includes(heroItem.id) ? 'fill-current text-[#F26422]' : ''}`} aria-hidden="true" />
                              <span>{activeProfile.favorites.includes(heroItem.id) ? t.saved : t.saveToList}</span>
                            </button>
                            {featuredChannels.length > 1 && (
                              <div className="ml-auto flex items-center gap-1">
                                {featuredChannels.map((fc, i) => (
                                  <button
                                    key={fc.id}
                                    type="button"
                                    onClick={() => setHeroIndex(i)}
                                    aria-label={`Slide ${i + 1}`}
                                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                      i === heroIndex ? 'w-5 bg-[#F26422]' : 'w-1.5 bg-white/40'
                                    }`}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {pinnedChannels.length > 0 && (
                        <section>
                          <h3 className="mb-2 font-display text-sm font-semibold text-white">{t.pinnedFavorites}</h3>
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            {pinnedChannels.map(renderCard)}
                          </div>
                        </section>
                      )}

                      {recentChannels.length > 0 && (
                        <section>
                          <h3 className="mb-2 font-display text-sm font-semibold text-white">{t.continueWatching}</h3>
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            {recentChannels.slice(0, 3).map(renderCard)}
                          </div>
                        </section>
                      )}

                      <section>
                        <div className="mb-2 flex items-center justify-between">
                          <h3 className="font-display text-sm font-semibold text-white">{t.liveChannels}</h3>
                          <button type="button" onClick={() => setView('live')} className="text-[10px] font-medium text-[#FF8A50] hover:underline cursor-pointer">
                            All ({visibleChannels.length})
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          {(config.liteMode ? visibleChannels.slice(0, 6) : visibleChannels).map(renderCard)}
                        </div>
                      </section>
                    </>
                  )}

                  {view === 'epg' && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold text-white sm:text-lg">{t.guide}</h2>
                        <span className="text-[10px] font-mono text-[#8D96A8] tabular-nums">{clock}</span>
                      </div>
                      {visibleChannels.map((ch) => {
                        const cur = epg.find((p) => p.channelId === ch.id && p.start <= nowEpoch && p.end >= nowEpoch);
                        const nxt = epg
                          .filter((p) => p.channelId === ch.id && p.start > nowEpoch)
                          .sort((a, b) => a.start - b.start)[0];
                        if (!cur && !nxt) return null;
                        const pct = cur && cur.end > cur.start
                          ? Math.max(4, Math.min(100, Math.round(((nowEpoch - cur.start) / (cur.end - cur.start)) * 100)))
                          : 0;
                        const isReminded = nxt ? reminders.some((r) => r.channelId === ch.id && r.start === nxt.start) : false;
                        return (
                          <div key={ch.id} className="rounded-lg border border-white/10 bg-[#161A22] p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="font-mono text-[10px] font-semibold text-[#FF8A50]">
                                  CH {pad(ch.channelNumber || 1)} · {ch.title}
                                </p>
                                <p className="mt-0.5 text-xs font-semibold text-white">
                                  {t.nowPlaying}: {cur ? cur.title : 'Live Broadcast'}
                                  {cur && (
                                    <span className="ml-2 font-mono text-[10px] text-[#8D96A8]">
                                      {formatClockTime(cur.start)}–{formatClockTime(cur.end)}
                                    </span>
                                  )}
                                </p>
                                {cur && (
                                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accent }} />
                                  </div>
                                )}
                                <p className="mt-1 text-[10px] text-[#9BA3B4]">
                                  {t.upNext}: {nxt ? `${nxt.title} (${formatClockTime(nxt.start)})` : 'Continuous broadcast'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => attemptOpenPlayer(ch, 0)}
                                  className="rounded px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer"
                                  style={{ backgroundColor: accent }}
                                >
                                  {t.tuneNow}
                                </button>
                                {nxt && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isReminded) return;
                                      onAddReminder({
                                        id: `rem-${Date.now()}`,
                                        channelId: ch.id,
                                        programTitle: nxt.title,
                                        start: nxt.start,
                                      });
                                      showToast(t.reminded);
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-white/12 bg-[#0E1014] px-2 py-1 text-[10px] text-white cursor-pointer"
                                  >
                                    <Bell className="h-2.5 w-2.5" />
                                    <span>{isReminded ? t.reminded : t.remindMe}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {!epg.length && (
                        <div className="rounded-lg border border-white/8 bg-[#15181F] p-6 text-center text-xs text-[#9BA3B4]">
                          {t.noItems} Import an XMLTV file in the Channels tab.
                        </div>
                      )}
                    </section>
                  )}

                  {view === 'detail' && activeDetailChannel && (
                    <section className="space-y-4">
                      <div className="relative overflow-hidden rounded-xl border border-white/10">
                        <img
                          src={getArtworkUrl(activeDetailChannel.artworkKey)}
                          alt={activeDetailChannel.title}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/80 to-black/35" />
                        <div className="relative p-5 sm:p-6">
                          <p className="text-[10px] font-medium text-[#FF8A50]">
                            {[activeDetailChannel.category, activeDetailChannel.year, activeDetailChannel.duration].filter(Boolean).join(' · ')}
                          </p>
                          <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
                            {activeDetailChannel.title}
                          </h2>
                          <p className="mt-2 max-w-lg text-[11px] leading-relaxed text-[#D0D6E2]">
                            {activeDetailChannel.description || activeDetailChannel.subtitle}
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            {(activeProfile.resumePositions[activeDetailChannel.id] || 0) > 10 && (
                              <button
                                type="button"
                                onClick={() => attemptOpenPlayer(activeDetailChannel, activeProfile.resumePositions[activeDetailChannel.id])}
                                className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                style={{ backgroundColor: accent }}
                              >
                                <Play className="h-3 w-3 fill-current" />
                                <span>{t.resumeFrom} {formatTime(activeProfile.resumePositions[activeDetailChannel.id])}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => attemptOpenPlayer(activeDetailChannel, 0)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-black/60 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              style={(activeProfile.resumePositions[activeDetailChannel.id] || 0) > 10 ? undefined : { backgroundColor: accent, borderColor: accent }}
                            >
                              {(activeProfile.resumePositions[activeDetailChannel.id] || 0) > 10 ? t.startOver : t.watchNow}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateChannel(activeDetailChannel.id, { pinned: !activeDetailChannel.pinned })}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/55 px-3 py-1.5 text-xs text-white cursor-pointer"
                            >
                              <Pin className="h-3 w-3" />
                              <span>{activeDetailChannel.pinned ? 'Unpin' : t.pinChannel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { onUpdateChannel(activeDetailChannel.id, { hidden: true }); setView('movies'); }}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/55 px-3 py-1.5 text-xs text-white cursor-pointer"
                            >
                              <EyeOff className="h-3 w-3" />
                              <span>{t.hideChannel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setView('movies')}
                              className="rounded-md border border-white/15 bg-black/55 px-3 py-1.5 text-xs text-white cursor-pointer"
                            >
                              {t.back}
                            </button>
                          </div>
                        </div>
                      </div>

                      {activeDetailChannel.seriesTitle && (
                        <div>
                          <h3 className="mb-2 font-display text-sm font-semibold text-white">
                            {activeDetailChannel.seriesTitle} · {t.episodes}
                          </h3>
                          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                            {visibleChannels
                              .filter((c) => c.seriesTitle === activeDetailChannel.seriesTitle)
                              .sort((a, b) => (a.episode || 0) - (b.episode || 0))
                              .map(renderCard)}
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  {view === 'live' && (
                    <section>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-white sm:text-lg">{t.liveTv}</h2>
                        <span className="text-[11px] text-[#8D96A8] tabular-nums">{filteredLive.length} streams</span>
                      </div>
                      <div className="mb-3 flex items-center gap-1 overflow-x-auto pb-1">
                        {LIVE_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setLiveCategory(cat)}
                            className={`rounded-md px-2.5 py-1 text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                              liveCategory === cat ? 'bg-[#F26422] text-white' : 'bg-[#171B24] text-[#9BA3B4] hover:text-white'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {filteredLive.map(renderCard)}
                      </div>
                    </section>
                  )}

                  {view === 'sports' && (
                    <section>
                      <h2 className="mb-3 font-display text-base font-bold text-white sm:text-lg">{t.sports}</h2>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {visibleChannels.filter((c) => c.category === 'Sports').map(renderCard)}
                      </div>
                    </section>
                  )}

                  {view === 'movies' && (
                    <section>
                      <h2 className="mb-3 font-display text-base font-bold text-white sm:text-lg">{t.movies}</h2>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {visibleChannels.filter((c) => c.category === 'Movies' || c.category === 'Drama' || c.category === 'Kids').map(renderCard)}
                      </div>
                    </section>
                  )}

                  {view === 'search' && (
                    <section>
                      <h2 className="mb-2 font-display text-base font-bold text-white sm:text-lg">{t.search}</h2>
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && searchQuery.trim().length >= 2) {
                            onAddRecentSearch(searchQuery.trim());
                          }
                        }}
                        placeholder={t.searchPlaceholder}
                        className="mb-2 w-full rounded-md border border-white/12 bg-[#161A22] px-3 py-1.5 text-xs text-white focus:border-[#F26422] focus:outline-none"
                      />
                      <div className="mb-2 flex flex-wrap gap-1">
                        {KEYBOARD_CHARS.map((char) => (
                          <button
                            key={char}
                            type="button"
                            onClick={() => setSearchQuery((q) => q + char.toLowerCase())}
                            className="h-6 min-w-[22px] rounded border border-white/10 bg-[#171B24] px-1 text-[9px] font-semibold text-white hover:border-[#F26422] cursor-pointer"
                          >
                            {char}
                          </button>
                        ))}
                        <button type="button" onClick={() => setSearchQuery((q) => q + ' ')} className="h-6 rounded border border-white/10 bg-[#171B24] px-2 text-[9px] font-semibold text-white cursor-pointer">SPACE</button>
                        <button type="button" onClick={() => setSearchQuery((q) => q.slice(0, -1))} className="h-6 rounded border border-white/10 bg-[#171B24] px-2 text-[9px] font-semibold text-white cursor-pointer">DEL</button>
                        <button type="button" onClick={() => setSearchQuery('')} className="h-6 rounded border border-white/10 bg-[#171B24] px-2 text-[9px] font-semibold text-[#FF8A50] cursor-pointer">{t.clear}</button>
                      </div>
                      {activeProfile.recentSearches.length > 0 && (
                        <div className="mb-2 flex flex-wrap items-center gap-1">
                          <span className="text-[9px] text-[#8D96A8] mr-1">{t.recentSearches}:</span>
                          {activeProfile.recentSearches.map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => setSearchQuery(term)}
                              className="rounded border border-white/10 bg-[#15181F] px-2 py-0.5 text-[10px] text-[#C5CBD8] hover:text-white cursor-pointer"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="mb-3 flex items-center gap-1">
                        {(['All', 'Live', 'VOD', 'Saved'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setSearchFilter(f)}
                            className={`rounded px-2.5 py-1 text-[10px] font-medium cursor-pointer ${
                              searchFilter === f ? 'bg-[#F26422] text-white' : 'bg-[#171B24] text-[#9BA3B4]'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {filteredSearch.map(renderCard)}
                      </div>
                    </section>
                  )}

                  {view === 'favorites' && (
                    <section>
                      <h2 className="mb-3 font-display text-base font-bold text-white sm:text-lg">
                        {t.myList} ({favoriteChannels.length})
                      </h2>
                      {favoriteChannels.length === 0 ? (
                        <div className="rounded-lg border border-white/8 bg-[#15181F] p-8 text-center text-xs text-[#9BA3B4]">
                          {t.noItems}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          {favoriteChannels.map(renderCard)}
                        </div>
                      )}
                    </section>
                  )}

                  {view === 'playlists' && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold text-white sm:text-lg">{t.playlists}</h2>
                        <button
                          type="button"
                          onClick={() => {
                            const { merged, removedCount } = mergeDuplicateChannels(channels);
                            onReplaceChannels(merged);
                            showToast(`Merged ${removedCount} duplicate(s)`);
                          }}
                          className="rounded border border-white/12 bg-[#161A22] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          Merge Duplicates
                        </button>
                      </div>

                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="text-xs font-semibold text-white">GitHub Auto-Sync (Playlists &amp; Tokens)</p>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="text"
                            value={config.autoRefreshM3uUrl}
                            onChange={(e) => onChangeConfig({ ...config, autoRefreshM3uUrl: e.target.value })}
                            placeholder="user/repo/main/playlist.m3u or manifest.json"
                            className="flex-1 rounded border border-white/12 bg-[#0E1014] px-2 py-1 font-mono text-[10px] text-white"
                          />
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => void onGithubSync()}
                            className="rounded px-3 py-1 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-60"
                            style={{ backgroundColor: accent }}
                          >
                            {isSyncing ? 'Syncing...' : 'Sync Now'}
                          </button>
                        </div>
                        {config.lastSyncNote && (
                          <p className="mt-1 text-[9px] text-[#9BA3B4]">{config.lastSyncNote}</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="text-xs font-semibold text-white">Play Direct Stream URL</p>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="url"
                            value={quickUrl}
                            onChange={(e) => setQuickUrl(e.target.value)}
                            placeholder="https://example.com/live.m3u8"
                            className="flex-1 rounded border border-white/12 bg-[#0E1014] px-2 py-1 font-mono text-[10px] text-white"
                          />
                          <button type="button" onClick={handleQuickPlay} className="rounded px-3 py-1 text-[10px] font-semibold text-white cursor-pointer" style={{ backgroundColor: accent }}>
                            {t.play}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="text-xs font-semibold text-white">Load M3U Playlist URL</p>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="url"
                            value={m3uUrl}
                            onChange={(e) => setM3uUrl(e.target.value)}
                            placeholder="https://example.com/playlist.m3u"
                            className="flex-1 rounded border border-white/12 bg-[#0E1014] px-2 py-1 font-mono text-[10px] text-white"
                          />
                          <button type="button" onClick={handleLoadM3uUrl} className="rounded border border-white/15 bg-[#1C2029] px-3 py-1 text-[10px] font-medium text-white cursor-pointer">
                            Import
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="text-xs font-semibold text-white">Paste #EXTM3U Playlist Text</p>
                        <textarea
                          rows={2}
                          value={m3uRaw}
                          onChange={(e) => setM3uRaw(e.target.value)}
                          placeholder="#EXTM3U&#10;#EXTINF:-1 group-title=&quot;Sports&quot;,My Channel&#10;https://example.com/stream.m3u8"
                          className="mt-1.5 w-full rounded border border-white/12 bg-[#0E1014] p-2 font-mono text-[10px] text-white"
                        />
                        <button type="button" onClick={handlePasteM3u} className="mt-1.5 rounded border border-white/15 bg-[#1C2029] px-3 py-1 text-[10px] font-medium text-white cursor-pointer">
                          Add Channels
                        </button>
                      </div>

                      {/* On-TV Channel Editor */}
                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="mb-2 text-xs font-semibold text-white">On-TV Channel Editor</p>
                        <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                          {channels.map((ch) => (
                            <div key={ch.id} className="flex items-center justify-between gap-2 rounded bg-[#0E1014] px-2 py-1.5">
                              {editingChannelId === ch.id ? (
                                <input
                                  type="text"
                                  value={editingTitle}
                                  onChange={(e) => setEditingTitle(e.target.value)}
                                  className="flex-1 rounded border border-white/15 bg-[#161A22] px-1.5 py-0.5 text-[10px] text-white"
                                />
                              ) : (
                                <span className={`text-[10px] truncate ${ch.hidden ? 'text-[#6D7485] line-through' : 'text-white'}`}>
                                  CH {pad(ch.channelNumber || 1)} · {ch.title}
                                </span>
                              )}
                              <div className="flex items-center gap-1 shrink-0">
                                {editingChannelId === ch.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (editingTitle.trim()) onUpdateChannel(ch.id, { title: editingTitle.trim() });
                                      setEditingChannelId(null);
                                    }}
                                    className="rounded bg-[#F26422] px-1.5 py-0.5 text-[9px] text-white cursor-pointer"
                                  >
                                    Save
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => { setEditingChannelId(ch.id); setEditingTitle(ch.title); }}
                                    className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-[#C5CBD8] cursor-pointer"
                                  >
                                    {t.editChannel}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onUpdateChannel(ch.id, { pinned: !ch.pinned })}
                                  className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-[#C5CBD8] cursor-pointer"
                                >
                                  {ch.pinned ? 'Unpin' : t.pinChannel}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onUpdateChannel(ch.id, { hidden: !ch.hidden })}
                                  className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-[#C5CBD8] cursor-pointer"
                                >
                                  {ch.hidden ? 'Show' : t.hideChannel}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteChannel(ch.id)}
                                  className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-[#F87171] cursor-pointer"
                                >
                                  {t.delete}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}

                  {view === 'profiles' && (
                    <section className="space-y-3">
                      <h2 className="font-display text-base font-bold text-white sm:text-lg">{t.profiles}</h2>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {profiles.map((p) => {
                          const isActive = p.id === activeProfile.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => { onSwitchProfile(p.id); showToast(`Profile: ${p.name}`); }}
                              className={`rounded-lg border p-3 text-left cursor-pointer ${
                                isActive ? 'border-[#F26422] bg-[#1C212C]' : 'border-white/10 bg-[#161A22]'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
                                  style={{ backgroundColor: p.accent }}
                                >
                                  {p.name.charAt(0).toUpperCase()}
                                </span>
                                {isActive && <span className="text-[9px] font-semibold text-[#FF8A50]">ACTIVE</span>}
                              </div>
                              <p className="mt-2 text-xs font-semibold text-white">{p.name}</p>
                              <p className="text-[9px] text-[#8D96A8]">
                                {p.isKids ? 'Kids Safe · ' : ''}{p.favorites.length} saved · {p.history.length} recent
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-lg border border-white/8 bg-[#161A22] p-3">
                        <p className="mb-2 text-xs font-semibold text-white">Create New Profile</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newProfileName}
                            onChange={(e) => setNewProfileName(e.target.value)}
                            placeholder="Profile name"
                            className="flex-1 min-w-[120px] rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[11px] text-white"
                          />
                          <label className="flex items-center gap-1.5 text-[10px] text-[#C5CBD8] cursor-pointer">
                            <input type="checkbox" checked={newProfileKids} onChange={(e) => setNewProfileKids(e.target.checked)} className="accent-[#F26422]" />
                            Kids Safe
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if (!newProfileName.trim()) return;
                              onCreateProfile(newProfileName.trim(), newProfileKids);
                              setNewProfileName('');
                              setNewProfileKids(false);
                              showToast('Profile created');
                            }}
                            className="rounded px-3 py-1 text-[10px] font-semibold text-white cursor-pointer"
                            style={{ backgroundColor: accent }}
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </section>
                  )}

                  {view === 'settings' && (
                    <section className="space-y-2">
                      <h2 className="mb-2 font-display text-base font-bold text-white sm:text-lg">{t.settings}</h2>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.language}</span>
                        <button
                          type="button"
                          onClick={() => onChangeConfig({ ...config, language: config.language === 'en' ? 'bn' : 'en' })}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.language === 'bn' ? 'বাংলা' : 'English'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.dataSaver}</span>
                        <button
                          type="button"
                          onClick={() => onChangeConfig({ ...config, dataSaver: !config.dataSaver })}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.dataSaver ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.liteMode}</span>
                        <button
                          type="button"
                          onClick={() => onChangeConfig({ ...config, liteMode: !config.liteMode })}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.liteMode ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white inline-flex items-center gap-1.5"><Moon className="h-3 w-3" /> {t.nightMode}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const ord: (0 | 20 | 40)[] = [0, 20, 40];
                            onChangeConfig({ ...config, nightDimmer: ord[(ord.indexOf(config.nightDimmer) + 1) % ord.length] });
                          }}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.nightDimmer}%
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.screensaver}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const ord: (0 | 1 | 5 | 10)[] = [0, 1, 5, 10];
                            onChangeConfig({ ...config, idleScreensaverMinutes: ord[(ord.indexOf(config.idleScreensaverMinutes) + 1) % ord.length] });
                          }}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.idleScreensaverMinutes ? `${config.idleScreensaverMinutes}m` : 'OFF'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.subtitles} Style</span>
                        <button
                          type="button"
                          onClick={() => {
                            const sizes: SubtitleStyle['size'][] = ['sm', 'md', 'lg'];
                            const nextSize = sizes[(sizes.indexOf(config.subtitleStyle.size) + 1) % sizes.length];
                            const nextColor: SubtitleStyle['color'] = config.subtitleStyle.color === '#FFFFFF' ? '#FFD54F' : '#FFFFFF';
                            onChangeConfig({
                              ...config,
                              subtitleStyle: { ...config.subtitleStyle, size: nextSize, color: nextColor },
                            });
                          }}
                          className="rounded border border-white/12 bg-[#0E1014] px-2.5 py-1 text-[10px] text-white cursor-pointer"
                        >
                          {config.subtitleStyle.size.toUpperCase()} / {config.subtitleStyle.color === '#FFFFFF' ? 'White' : 'Yellow'}
                        </button>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-xs font-medium text-white">{t.storageUsed}</span>
                        <span className="font-mono text-[10px] text-[#FF8A50] tabular-nums">{storageKb} KB</span>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border border-white/8 bg-[#161A22] px-3 py-2">
                        <span className="text-[10px] text-[#9BA3B4]">{activeProfile.favorites.length} saved · {activeProfile.history.length} recent</span>
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => { onClearProfileData('favorites'); showToast('My List cleared'); }} className="rounded border border-white/12 bg-[#0E1014] px-2 py-0.5 text-[9px] text-white cursor-pointer">Clear List</button>
                          <button type="button" onClick={() => { onClearProfileData('history'); showToast('History cleared'); }} className="rounded border border-white/12 bg-[#0E1014] px-2 py-0.5 text-[9px] text-white cursor-pointer">Clear History</button>
                        </div>
                      </div>
                    </section>
                  )}
                </div>
              </div>

              {/* FULL-SCREEN BUILT-IN VIDEO PLAYER */}
              {playingChannel && (
                <div className="absolute inset-0 z-20 bg-black">
                  <input ref={subInputRef} type="file" accept=".vtt,.srt,text/plain" onChange={handleSubtitleFile} className="hidden" />
                  <video
                    ref={videoRef}
                    muted={isMuted}
                    playsInline
                    crossOrigin={subtitleBlobUrl || volLevel ? 'anonymous' : undefined}
                    onTimeUpdate={(e) => {
                      const ct = e.currentTarget.currentTime;
                      setCurrentTime(ct);
                      if (!playingChannel.isLive && ct > 5 && Date.now() - lastResumeSaveRef.current > 8000) {
                        lastResumeSaveRef.current = Date.now();
                        onSaveResume(playingChannel.id, Math.floor(ct));
                      }
                    }}
                    onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => { setIsBuffering(false); setIsPlaying(true); }}
                    onPause={() => setIsPlaying(false)}
                    onEnded={handleVideoEnded}
                    style={{ objectFit: aspectMode }}
                    className="h-full w-full bg-black"
                  >
                    {subtitleBlobUrl && subtitlesEnabled && (
                      <track kind="subtitles" src={subtitleBlobUrl} default label="Loaded Subtitles" />
                    )}
                  </video>

                  {isBuffering && !radioMode && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                      <span className="rounded-md bg-black/75 px-3 py-1.5 text-xs font-medium text-white">Buffering...</span>
                    </div>
                  )}

                  {radioMode && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#050608] text-center">
                      <p className="font-mono text-4xl font-bold text-white tabular-nums">{clock}</p>
                      <p className="mt-2 font-display text-lg font-semibold" style={{ color: accent }}>{playingChannel.title}</p>
                      <p className="mt-1 text-[11px] text-[#7D8596]">Audio-Only Radio Mode</p>
                    </div>
                  )}

                  {/* Translucent Channel Drawer */}
                  {drawerOpen && (
                    <div className="absolute inset-y-0 left-0 z-30 w-[210px] overflow-y-auto border-r border-white/15 bg-[#0A0C10]/92 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{t.channelDrawer}</span>
                        <button type="button" onClick={() => setDrawerOpen(false)} className="text-[#9BA3B4] hover:text-white cursor-pointer">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-1">
                        {visibleChannels.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => attemptOpenPlayer(ch, 0)}
                            className={`block w-full rounded px-2 py-1.5 text-left text-[10px] cursor-pointer ${
                              ch.id === playingChannel.id ? 'bg-[#F26422] text-white' : 'bg-[#171B24] text-[#D7DCE5] hover:bg-[#232938]'
                            }`}
                          >
                            <span className="font-mono mr-1.5">{pad(ch.channelNumber || 1)}</span>
                            <span>{ch.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Live Diagnostics Info Box */}
                  {infoOpen && (
                    <div className="absolute right-3 top-14 z-30 rounded-md border border-white/15 bg-black/88 px-3 py-2 font-mono text-[10px] leading-relaxed text-[#D7DCE5]">
                      <div>Source: {usedBackup ? 'BACKUP' : 'PRIMARY'}</div>
                      <div>Res: {diagStats.res}</div>
                      <div>Bitrate: {diagStats.bitrate}</div>
                      <div>Buffer: {diagStats.buffer}</div>
                      <div>Speed: {SPEEDS[speedIdx]}×</div>
                      <div>Data Saver: {config.dataSaver ? 'ON' : 'OFF'}</div>
                    </div>
                  )}

                  {/* Next Episode Countdown Banner */}
                  {nextEpCandidate && nextEpCountdown > 0 && (
                    <div className="absolute bottom-14 right-3 z-30 flex items-center gap-2 rounded-lg border border-white/20 bg-[#15181F]/95 px-3 py-2 text-[11px] text-white">
                      <span>{t.nextEpisode} {nextEpCountdown}s: <strong>{nextEpCandidate.title}</strong></span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = nextEpCandidate;
                          setNextEpCandidate(null);
                          setNextEpCountdown(0);
                          startPlayback(next, 0);
                        }}
                        className="rounded px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: accent }}
                      >
                        Play Next
                      </button>
                      <button type="button" onClick={() => { setNextEpCandidate(null); setNextEpCountdown(0); }} className="text-[#9BA3B4] hover:text-white cursor-pointer">
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Subtitle style cue preview note if loaded */}
                  {subtitleBlobUrl && subtitlesEnabled && (
                    <style>{`video::cue { font-size: ${subtitleFontSize}; color: ${config.subtitleStyle.color}; background-color: rgba(0,0,0,${config.subtitleStyle.bgOpacity / 100}); }`}</style>
                  )}

                  {/* Top OSD */}
                  <div className="absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/88 to-transparent p-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[9px] font-semibold text-[#FF8A50]">
                        CH {pad(playingChannel.channelNumber || 1)} · {playerStatus}
                      </p>
                      <p className="font-display text-xs sm:text-sm font-bold text-white truncate">{playingChannel.title}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <button type="button" onClick={() => setDrawerOpen((o) => !o)} className="rounded bg-black/65 px-2 py-1 text-[9px] text-white cursor-pointer">
                        {t.channelDrawer}
                      </button>
                      <button type="button" onClick={() => setInfoOpen((o) => !o)} className="inline-flex items-center gap-1 rounded bg-black/65 px-2 py-1 text-[9px] text-white cursor-pointer">
                        <Info className="h-2.5 w-2.5" /> {t.info}
                      </button>
                      <button type="button" onClick={() => onToggleFavorite(playingChannel.id)} className="rounded bg-black/65 px-2 py-1 text-[9px] text-white cursor-pointer">
                        {activeProfile.favorites.includes(playingChannel.id) ? t.saved : t.saveToList}
                      </button>
                      <button type="button" onClick={cycleAspect} className="rounded bg-black/65 px-2 py-1 text-[9px] text-white cursor-pointer">
                        {aspectMode}
                      </button>
                      <button type="button" onClick={() => setRadioMode((r) => !r)} className="inline-flex items-center gap-1 rounded bg-black/65 px-2 py-1 text-[9px] text-white cursor-pointer">
                        <Radio className="h-2.5 w-2.5" /> {radioMode ? 'Video' : t.radioMode}
                      </button>
                      <button type="button" onClick={closePlayer} aria-label="Close player" className="rounded bg-black/65 p-1 text-white cursor-pointer">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Bottom OSD */}
                  <div className="absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-between gap-1.5 bg-gradient-to-t from-black/92 to-transparent p-2.5 sm:p-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <button type="button" onClick={recallLastChannel} className="rounded bg-black/65 px-1.5 py-1 text-[9px] text-white cursor-pointer" title={t.lastChannel}>
                        {t.lastChannel}
                      </button>
                      <button type="button" onClick={() => zapChannel(-1)} className="rounded bg-black/65 px-1.5 py-1 text-[9px] font-semibold text-white cursor-pointer">CH-</button>
                      <button type="button" onClick={() => seekBy(-10)} aria-label="Rewind 10s" className="rounded bg-black/65 p-1 text-white cursor-pointer"><SkipBack className="h-3 w-3" /></button>
                      <button type="button" onClick={togglePlayPause} aria-label={isPlaying ? 'Pause' : 'Play'} className="rounded px-2 py-1 text-white cursor-pointer" style={{ backgroundColor: accent }}>
                        {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      </button>
                      <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10s" className="rounded bg-black/65 p-1 text-white cursor-pointer"><SkipForward className="h-3 w-3" /></button>
                      <button type="button" onClick={() => zapChannel(1)} className="rounded bg-black/65 px-1.5 py-1 text-[9px] font-semibold text-white cursor-pointer">CH+</button>
                      <button type="button" onClick={cycleSpeed} className="rounded bg-black/65 px-1.5 py-1 text-[9px] text-white cursor-pointer">{SPEEDS[speedIdx]}×</button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isLooping;
                          setIsLooping(next);
                          if (videoRef.current) videoRef.current.loop = next;
                        }}
                        className={`rounded px-1.5 py-1 text-[9px] cursor-pointer ${isLooping ? 'bg-[#F26422] text-white' : 'bg-black/65 text-white'}`}
                        title={t.repeat}
                      >
                        <Repeat className="h-3 w-3" />
                      </button>
                      <button type="button" onClick={cycleSleep} className="rounded bg-black/65 px-1.5 py-1 text-[9px] text-white cursor-pointer">
                        {sleepMinutes ? `${sleepMinutes}m` : t.sleepTimer}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (subtitleBlobUrl) setSubtitlesEnabled((s) => !s);
                          else subInputRef.current?.click();
                        }}
                        className="inline-flex items-center gap-0.5 rounded bg-black/65 px-1.5 py-1 text-[9px] text-white cursor-pointer"
                        title="Load .VTT / .SRT Subtitles"
                      >
                        <Subtitles className="h-3 w-3" />
                      </button>
                      {qualities.length > 0 && (
                        <select
                          aria-label={t.quality}
                          value={selectedQuality}
                          onChange={(e) => handleQualityChange(Number(e.target.value))}
                          className="rounded bg-black/75 border border-white/15 px-1 py-0.5 text-[9px] text-white"
                        >
                          <option value={-1}>Auto</option>
                          {qualities.map((q) => (
                            <option key={q.index} value={q.index}>{q.label}</option>
                          ))}
                        </select>
                      )}
                      {audioTracks.length > 1 && (
                        <select
                          aria-label={t.audio}
                          value={selectedAudio}
                          onChange={(e) => handleAudioChange(Number(e.target.value))}
                          className="rounded bg-black/75 border border-white/15 px-1 py-0.5 text-[9px] text-white"
                        >
                          {audioTracks.map((a) => (
                            <option key={a.index} value={a.index}>{a.label}</option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => { setVolLevel((v) => !v); showToast(!volLevel ? 'Volume leveling ON' : 'Volume leveling OFF'); }}
                        className={`rounded px-1.5 py-1 text-[9px] cursor-pointer ${volLevel ? 'bg-[#F26422] text-white' : 'bg-black/65 text-white'}`}
                      >
                        LVL
                      </button>
                      <button type="button" onClick={() => setIsMuted((m) => !m)} aria-label={isMuted ? 'Unmute' : 'Mute'} className="rounded bg-black/65 p-1 text-white cursor-pointer">
                        {isMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                      </button>
                    </div>
                    <span className="font-mono text-[10px] text-white/90 tabular-nums">
                      {formatTime(currentTime)} / {duration ? formatTime(duration) : 'LIVE'}
                    </span>
                  </div>
                </div>
              )}

              {/* Parental PIN Modal */}
              {pinTarget && (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/85">
                  <div className="w-[220px] rounded-xl border-2 bg-[#161A22] p-4 text-center" style={{ borderColor: accent }}>
                    <p className="text-xs font-bold text-white">{t.pinRequired}</p>
                    <p className="my-2 rounded bg-[#0E1014] py-1.5 font-mono text-xl tracking-[0.4em]" style={{ color: accent }}>
                      {pinEntry.replace(/./g, '•').padEnd(4, '–')}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'CANCEL'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handlePinKey(k)}
                          className="rounded bg-[#202531] py-1.5 text-[10px] font-bold text-white hover:bg-[#2C3344] cursor-pointer"
                        >
                          {k === 'CANCEL' ? '×' : k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 0-9 Direct Channel Tuning OSD */}
              {digitBuffer && (
                <div className="absolute right-4 top-4 z-40 rounded-lg border-2 bg-[#0F1218]/92 px-3 py-1.5 font-mono text-lg font-bold text-white" style={{ borderColor: accent }}>
                  CH {digitBuffer}
                </div>
              )}

              {/* Show Reminder Banner */}
              {activeReminderBanner && (
                <div className="absolute left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-2 rounded-lg border-2 bg-[#1E2430] px-3 py-2 text-xs text-white" style={{ borderColor: accent }}>
                  <span>{t.upNext}: <strong>{activeReminderBanner.programTitle}</strong></span>
                  <button
                    type="button"
                    onClick={() => {
                      const ch = visibleChannels.find((c) => c.id === activeReminderBanner.channelId);
                      setActiveReminderBanner(null);
                      if (ch) attemptOpenPlayer(ch, 0);
                    }}
                    className="rounded px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: accent }}
                  >
                    {t.tuneNow}
                  </button>
                  <button type="button" onClick={() => setActiveReminderBanner(null)} className="text-[#9BA3B4] hover:text-white cursor-pointer">×</button>
                </div>
              )}

              {/* Night Mode Dimmer Overlay */}
              {config.nightDimmer > 0 && (
                <div
                  className="pointer-events-none absolute inset-0 z-[45] bg-black"
                  style={{ opacity: config.nightDimmer / 100 }}
                />
              )}

              {/* Idle Screensaver */}
              {screensaverActive && (
                <button
                  type="button"
                  onClick={resetIdle}
                  className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#040507] text-white cursor-pointer"
                >
                  <span className="font-mono text-5xl font-bold tabular-nums opacity-85">{clock}</span>
                  <span className="mt-2 text-xs opacity-50">{new Date().toDateString()}</span>
                </button>
              )}

              {toast && (
                <div role="status" className="pointer-events-none absolute bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-md border border-white/15 bg-[#1F2533] px-3 py-1.5 text-[11px] font-medium text-white">
                  {toast}
                </div>
              )}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#8D96A8]">
            <span>Active: <strong className="text-white">{activeProfile.name}</strong> · Built-in HLS.js + Failover</span>
            <span className="font-mono tabular-nums">{visibleChannels.length} channels · {storageKb} KB</span>
          </div>
        </div>

        {/* LG Magic Remote Sidebar */}
        <aside className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-white/10 bg-[#15181F] p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">Magic Remote</h2>
                <p className="text-[11px] text-[#8D96A8]">D-pad, 0–9 &amp; color keys</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowNumPad((v) => !v)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                    showNumPad ? 'border-[#F26422] bg-[#F26422] text-white' : 'border-white/10 bg-[#0E1014] text-[#C5CBD8]'
                  }`}
                >
                  0–9
                </button>
                <button
                  type="button"
                  onClick={() => { closePlayer(); setView('home'); }}
                  title="Reset view"
                  className="rounded-md border border-white/10 bg-[#0E1014] p-1.5 text-[#A8B0C0] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {showNumPad ? (
              <div className="mt-4 grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'RECALL', '0', 'CH+'].map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (key === 'RECALL') handleRemote('recall');
                      else if (key === 'CH+') handleRemote('ch-up');
                      else handleDigitInput(key);
                    }}
                    className="rounded-lg border border-white/10 bg-[#0E1014] py-2.5 font-mono text-xs font-semibold text-white hover:bg-[#1C2029] cursor-pointer"
                  >
                    {key}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center">
                <div className="grid grid-cols-3 gap-2">
                  <div />
                  <button type="button" onClick={() => handleRemote('up')} aria-label="Up" className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0E1014] text-white hover:bg-[#1C2029] cursor-pointer"><ChevronUp className="h-4 w-4" /></button>
                  <div />
                  <button type="button" onClick={() => handleRemote('left')} aria-label="Left" className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0E1014] text-white hover:bg-[#1C2029] cursor-pointer"><ChevronLeft className="h-4 w-4" /></button>
                  <button type="button" onClick={() => handleRemote('ok')} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F26422] font-display text-[11px] font-bold text-white hover:bg-[#FF7535] cursor-pointer">OK</button>
                  <button type="button" onClick={() => handleRemote('right')} aria-label="Right" className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0E1014] text-white hover:bg-[#1C2029] cursor-pointer"><ChevronRight className="h-4 w-4" /></button>
                  <div />
                  <button type="button" onClick={() => handleRemote('down')} aria-label="Down" className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0E1014] text-white hover:bg-[#1C2029] cursor-pointer"><ChevronDown className="h-4 w-4" /></button>
                  <div />
                </div>

                <div className="mt-3 grid w-full grid-cols-3 gap-2">
                  <button type="button" onClick={() => handleRemote('ch-down')} className="rounded-lg border border-white/10 bg-[#0E1014] py-2 text-[10px] font-semibold text-white hover:bg-[#1C2029] cursor-pointer">CH-</button>
                  <button type="button" onClick={() => handleRemote('play-pause')} aria-label="Play or pause" className="flex items-center justify-center rounded-lg border border-white/10 bg-[#0E1014] py-2 text-white hover:bg-[#1C2029] cursor-pointer">
                    {playingChannel && isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button type="button" onClick={() => handleRemote('ch-up')} className="rounded-lg border border-white/10 bg-[#0E1014] py-2 text-[10px] font-semibold text-white hover:bg-[#1C2029] cursor-pointer">CH+</button>
                </div>

                <div className="mt-2 grid w-full grid-cols-3 gap-1.5">
                  <button type="button" onClick={() => handleRemote('recall')} className="rounded-lg border border-white/10 bg-[#0E1014] py-2 text-[10px] font-medium text-[#E4E7EE] hover:bg-[#1C2029] cursor-pointer">Recall</button>
                  <button type="button" onClick={() => handleRemote('back')} className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#0E1014] py-2 text-[10px] font-medium text-[#E4E7EE] hover:bg-[#1C2029] cursor-pointer"><CornerUpLeft className="h-3 w-3" /><span>Back</span></button>
                  <button type="button" onClick={() => handleRemote('red')} className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#0E1014] py-2 text-[10px] font-medium text-[#E4E7EE] hover:bg-[#1C2029] cursor-pointer"><Home className="h-3 w-3" /><span>Home</span></button>
                </div>
              </div>
            )}

            <div className="mt-4 border-t border-white/8 pt-3.5">
              <p className="mb-2 text-[11px] font-medium text-[#9BA3B4]">Color Shortcuts</p>
              <div className="grid grid-cols-4 gap-1.5">
                <button type="button" onClick={() => handleRemote('red')} className="flex flex-col items-center gap-1 rounded-md border border-white/8 bg-[#0E1014] py-1.5 text-[9px] text-[#C5CBD8] hover:text-white cursor-pointer"><span className="h-1.5 w-6 rounded-full bg-[#DC3B4A]" /><span>Home</span></button>
                <button type="button" onClick={() => handleRemote('green')} className="flex flex-col items-center gap-1 rounded-md border border-white/8 bg-[#0E1014] py-1.5 text-[9px] text-[#C5CBD8] hover:text-white cursor-pointer"><span className="h-1.5 w-6 rounded-full bg-[#31B272]" /><span>Live</span></button>
                <button type="button" onClick={() => handleRemote('yellow')} className="flex flex-col items-center gap-1 rounded-md border border-white/8 bg-[#0E1014] py-1.5 text-[9px] text-[#C5CBD8] hover:text-white cursor-pointer"><span className="h-1.5 w-6 rounded-full bg-[#E59A1A]" /><span>Save</span></button>
                <button type="button" onClick={() => handleRemote('blue')} className="flex flex-col items-center gap-1 rounded-md border border-white/8 bg-[#0E1014] py-1.5 text-[9px] text-[#C5CBD8] hover:text-white cursor-pointer"><span className="h-1.5 w-6 rounded-full bg-[#3B82F6]" /><span>{playingChannel ? 'List' : 'Guide'}</span></button>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-white/8 pt-3.5">
            <button
              type="button"
              onClick={onDownloadIpk}
              disabled={isBuilding}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#F26422] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#FF7535] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{isBuilding ? 'Building .IPK...' : 'Build & Download .IPK'}</span>
            </button>
            <p className="mt-2 text-center text-[10px] text-[#8D96A8]">
              Includes all 29 features · Offline posters · ES5
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
