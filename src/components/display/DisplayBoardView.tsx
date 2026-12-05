import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import { audioEngine } from '../../lib/audioEngine';
import type {
  AnnouncementEvent,
  DisplayBoard,
  DisplayFontSize,
  DisplayMode,
  DisplayTheme,
  TrainService,
} from '../../types/station';

interface DisplayBoardViewProps {
  initialDisplayId?: string;
  onBackToStart: () => void;
}

const THEME_CLASSES: Record<
  DisplayTheme,
  {
    bg: string;
    headerBg: string;
    rowEven: string;
    rowOdd: string;
    border: string;
    accentText: string;
    subText: string;
  }
> = {
  'db-classic': {
    bg: 'bg-[#071630] text-white',
    headerBg: 'bg-[#040E21]',
    rowEven: 'bg-[#0A1E40]',
    rowOdd: 'bg-[#071630]',
    border: 'border-[#1C3866]',
    accentText: 'text-yellow-300',
    subText: 'text-slate-300',
  },
  'db-dark-slate': {
    bg: 'bg-slate-950 text-slate-50',
    headerBg: 'bg-slate-900',
    rowEven: 'bg-slate-900/70',
    rowOdd: 'bg-slate-950',
    border: 'border-slate-800',
    accentText: 'text-amber-300',
    subText: 'text-slate-400',
  },
  'split-flap-retro': {
    bg: 'bg-[#0C0C0C] text-amber-50',
    headerBg: 'bg-[#171717]',
    rowEven: 'bg-[#121212]',
    rowOdd: 'bg-[#0A0A0A]',
    border: 'border-neutral-800',
    accentText: 'text-amber-400',
    subText: 'text-neutral-400',
  },
  'high-contrast': {
    bg: 'bg-black text-white',
    headerBg: 'bg-neutral-950',
    rowEven: 'bg-neutral-950',
    rowOdd: 'bg-black',
    border: 'border-white/25',
    accentText: 'text-yellow-400',
    subText: 'text-neutral-200',
  },
};

const FONT_SCALE: Record<DisplayFontSize, { main: string; sub: string; head: string }> = {
  sm: { main: 'text-sm sm:text-base', sub: 'text-xs', head: 'text-xs' },
  md: { main: 'text-base sm:text-lg', sub: 'text-xs sm:text-sm', head: 'text-xs sm:text-sm' },
  lg: { main: 'text-lg sm:text-2xl', sub: 'text-sm sm:text-base', head: 'text-sm' },
  xl: { main: 'text-xl sm:text-3xl', sub: 'text-base sm:text-lg', head: 'text-sm sm:text-base' },
};

export function DisplayBoardView({ initialDisplayId, onBackToStart }: DisplayBoardViewProps) {
  const { stationConfig, trains, displays, announcements } = useStation();

  const [selectedDisplayId, setSelectedDisplayId] = useState<string>(
    initialDisplayId || displays[0]?.id || 'display_main_hall'
  );
  const activeProfile: DisplayBoard | undefined = useMemo(
    () => displays.find((d) => d.id === selectedDisplayId) || displays[0],
    [displays, selectedDisplayId]
  );

  // Lokale Anzeige-Overrides (ermöglichen Anpassung pro Browserfenster)
  const [viewMode, setViewMode] = useState<DisplayMode>(activeProfile?.mode || 'both');
  const [currentPage, setCurrentPage] = useState<'departure' | 'arrival'>('departure');
  const [theme, setTheme] = useState<DisplayTheme>(activeProfile?.theme || 'db-classic');
  const [fontSize, setFontSize] = useState<DisplayFontSize>(activeProfile?.fontSize || 'md');
  const [platformFilter, setPlatformFilter] = useState<string>(activeProfile?.platformFilter || '');
  const [volume, setVolume] = useState<number>(activeProfile?.volume ?? 88);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => audioEngine.isAudioUnlocked());
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(false);

  const [now, setNow] = useState(() => new Date());
  const [activeBanner, setActiveBanner] = useState<AnnouncementEvent | null>(null);
  const [highlightedTrainId, setHighlightedTrainId] = useState<string | null>(null);
  const [speakingNow, setSpeakingNow] = useState(false);

  const initializedAnnouncementsRef = useRef(false);
  const boardMountTimeRef = useRef<number>(Date.now());

  // Synchronisiere Profil-Änderungen aus der Leitstelle
  useEffect(() => {
    if (!activeProfile) return;
    setViewMode(activeProfile.mode);
    setTheme(activeProfile.theme);
    setFontSize(activeProfile.fontSize);
    setPlatformFilter(activeProfile.platformFilter || '');
    setVolume(activeProfile.volume);
    if (activeProfile.mode === 'arrival') {
      setCurrentPage('arrival');
    } else if (activeProfile.mode === 'departure') {
      setCurrentPage('departure');
    }
  }, [activeProfile]);

  // Laufende Bahnhofsuhr
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Automatischer Wechsel Abfahrt / Ankunft
  useEffect(() => {
    if (viewMode !== 'both') {
      setCurrentPage(viewMode);
      return;
    }
    const intervalSec = activeProfile?.autoSwitchSeconds ?? 18;
    const timer = setInterval(() => {
      setCurrentPage((prev) => (prev === 'departure' ? 'arrival' : 'departure'));
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [viewMode, activeProfile?.autoSwitchSeconds]);

  // Vollbild-Status verfolgen
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Echtzeit-Durchsagen empfangen (mit Schutz gegen doppelte / alte Ansagen)
  useEffect(() => {
    if (announcements.length === 0) return;

    if (!initializedAnnouncementsRef.current) {
      // Historische Durchsagen beim ersten Laden nicht abspielen
      for (const a of announcements) {
        audioEngine.markEventAsSeen(a.eventId);
      }
      initializedAnnouncementsRef.current = true;
      return;
    }

    // Neueste Durchsagen prüfen
    const sorted = [...announcements].reverse();
    for (const ann of sorted) {
      if (audioEngine.hasPlayedEvent(ann.eventId)) continue;

      const targeted =
        ann.targetDisplayIds.includes('ALL') ||
        ann.targetDisplayIds.includes(selectedDisplayId);

      if (!targeted) {
        audioEngine.markEventAsSeen(ann.eventId);
        continue;
      }

      // Prüfe ob Event nach Mount oder sehr frisch erstellt wurde
      const rawPub = ann.publishedAt;
      let pubTime = Date.now();
      if (typeof rawPub === 'string') {
        const parsed = Date.parse(rawPub);
        if (!Number.isNaN(parsed)) pubTime = parsed;
      } else if (rawPub instanceof Date) {
        pubTime = rawPub.getTime();
      } else if (typeof rawPub === 'number') {
        pubTime = rawPub;
      } else if (rawPub && typeof (rawPub as { toMillis?: () => number }).toMillis === 'function') {
        pubTime = (rawPub as { toMillis: () => number }).toMillis();
      }

      if (pubTime < boardMountTimeRef.current - 5000) {
        audioEngine.markEventAsSeen(ann.eventId);
        continue;
      }

      setActiveBanner(ann);
      if (ann.trainId) {
        setHighlightedTrainId(ann.trainId);
      }

      const effectiveVol = audioMuted ? 0 : ann.volumeOverride ?? volume;
      audioEngine.enqueueAnnouncement({
        eventId: ann.eventId,
        messageText: ann.messageText,
        playGong: ann.playGong && !audioMuted,
        gongStyle: stationConfig.announcementDefaults.gongStyle || 'db-3tone',
        voiceId: stationConfig.announcementDefaults.voiceId || 'db-heike',
        customStyle: stationConfig.announcementDefaults.customVoiceStyle,
        hallReverb: stationConfig.announcementDefaults.hallReverb ?? true,
        volume: effectiveVol,
        pitch: stationConfig.announcementDefaults.voicePitch,
        rate: stationConfig.announcementDefaults.voiceRate,
        onStart: () => setSpeakingNow(true),
        onEnd: () => setSpeakingNow(false),
      });

      const clearTimer = setTimeout(() => {
        setActiveBanner((cur) => (cur?.eventId === ann.eventId ? null : cur));
        setHighlightedTrainId((cur) => (cur === ann.trainId ? null : cur));
      }, 22000);

      return () => clearTimeout(clearTimer);
    }
  }, [
    announcements,
    selectedDisplayId,
    audioMuted,
    volume,
    stationConfig.announcementDefaults.voicePitch,
    stationConfig.announcementDefaults.voiceRate,
    stationConfig.announcementDefaults.voiceId,
    stationConfig.announcementDefaults.customVoiceStyle,
    stationConfig.announcementDefaults.gongStyle,
    stationConfig.announcementDefaults.hallReverb,
  ]);

  const handleUnlockAudio = async () => {
    await audioEngine.unlockAudio();
    setAudioUnlocked(true);
    setAudioMuted(false);
    await audioEngine.playStationGong(
      volume,
      stationConfig.announcementDefaults.gongStyle || 'db-3tone',
      stationConfig.announcementDefaults.hallReverb ?? true
    );
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen denied by browser/iframe policy
    }
  };

  // Züge filtern und sortieren
  const displayedTrains = useMemo(() => {
    const pFilter = platformFilter.trim().toLowerCase();
    const relevant = trains.filter((t) => {
      if (!t.published) return false;
      if (pFilter && t.actualPlatform.toLowerCase() !== pFilter) return false;
      if (currentPage === 'departure') {
        return t.direction === 'departure' || t.direction === 'through';
      }
      return t.direction === 'arrival' || t.direction === 'through';
    });

    relevant.sort((a, b) => {
      const timeA = currentPage === 'departure' ? a.scheduledDeparture : a.scheduledArrival;
      const timeB = currentPage === 'departure' ? b.scheduledDeparture : b.scheduledArrival;
      return (timeA || '').localeCompare(timeB || '');
    });

    return relevant.slice(0, activeProfile?.maxRows ?? 12);
  }, [trains, platformFilter, currentPage, activeProfile?.maxRows]);

  const palette = THEME_CLASSES[theme];
  const scale = FONT_SCALE[fontSize];

  const renderInfoBadge = (t: TrainService) => {
    if (t.status === 'Entfällt') {
      return (
        <span className="inline-block bg-white px-2 py-0.5 font-bold text-red-700">
          Zug entfällt
        </span>
      );
    }
    if (t.status === 'Ersatzverkehr') {
      return (
        <span className="inline-block bg-amber-400 px-2 py-0.5 font-bold text-slate-950">
          Ersatzverkehr
        </span>
      );
    }
    if (t.actualPlatform !== t.scheduledPlatform) {
      return (
        <span className="inline-block bg-white px-2 py-0.5 font-bold text-slate-950">
          Heute Gleis {t.actualPlatform} {t.delayMinutes > 0 ? `· +${t.delayMinutes} Min.` : ''}
        </span>
      );
    }
    if (t.delayMinutes > 0) {
      return (
        <span className="font-bold text-yellow-300 tabular-nums">
          +{t.delayMinutes} Min. (ca.{' '}
          {currentPage === 'departure' ? t.actualDeparture : t.actualArrival})
        </span>
      );
    }
    if (t.status === 'Einfahrt' || t.status === 'Am Gleis' || t.status === 'Abfahrt') {
      return <span className="font-bold text-emerald-300">{t.status}</span>;
    }
    return <span className="text-slate-200">{t.status}</span>;
  };

  return (
    <div className={`flex min-h-screen flex-col select-none ${palette.bg}`}>
      {/* Obere Bahnhofskopfzeile */}
      <header className={`border-b-2 ${palette.border} ${palette.headerBg} px-6 py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <div className="flex h-12 w-12 items-center justify-center bg-yellow-400 font-mono text-2xl font-black text-slate-950">
              {currentPage === 'departure' ? 'A' : 'K'}
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {currentPage === 'departure' ? 'Abfahrt' : 'Ankunft'}
                </h1>
                <span className={`text-sm font-medium ${palette.subText}`}>
                  {stationConfig.stationName}
                  {platformFilter ? ` · Gleis ${platformFilter}` : ''}
                </span>
              </div>
              <p className={`text-xs ${palette.subText}`}>
                {currentPage === 'departure' ? 'Departures' : 'Arrivals'} ·{' '}
                {activeProfile?.name || 'Hauptanzeige'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Audio Status & Quick Unlock */}
            {!audioUnlocked ? (
              <button
                type="button"
                onClick={() => void handleUnlockAudio()}
                className="inline-flex items-center gap-2 bg-yellow-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-yellow-300"
              >
                <Volume2 className="h-4 w-4" />
                Audio &amp; Gong aktivieren
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAudioMuted(!audioMuted)}
                className={`inline-flex items-center gap-1.5 border ${palette.border} px-3 py-2 text-xs font-medium hover:bg-white/10`}
                title={audioMuted ? 'Ton einschalten' : 'Stummschalten'}
              >
                {audioMuted ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className={`h-4 w-4 ${speakingNow ? 'text-yellow-300' : 'text-emerald-400'}`} />
                )}
                <span>{speakingNow ? 'Ansage läuft' : audioMuted ? 'Stumm' : 'Ton aktiv'}</span>
              </button>
            )}

            {/* Modus-Umschalter */}
            <div className={`hidden items-center border ${palette.border} sm:flex`}>
              <button
                type="button"
                onClick={() => {
                  setViewMode('departure');
                  setCurrentPage('departure');
                }}
                className={`px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'departure' ? 'bg-yellow-400 text-slate-950' : 'hover:bg-white/10'
                }`}
              >
                Abfahrt
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('arrival');
                  setCurrentPage('arrival');
                }}
                className={`px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'arrival' ? 'bg-yellow-400 text-slate-950' : 'hover:bg-white/10'
                }`}
              >
                Ankunft
              </button>
              <button
                type="button"
                onClick={() => setViewMode('both')}
                className={`px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'both' ? 'bg-yellow-400 text-slate-950' : 'hover:bg-white/10'
                }`}
              >
                Auto
              </button>
            </div>

            {/* Laufende Uhr */}
            <div className="text-right">
              <div className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
                {now.toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowControls(!showControls)}
                title="Anzeigeeinstellungen"
                className={`inline-flex h-10 w-10 items-center justify-center border ${palette.border} hover:bg-white/10`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title="Vollbildmodus"
                className={`inline-flex h-10 w-10 items-center justify-center border ${palette.border} hover:bg-white/10`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={onBackToStart}
                  title="Zurück zur Geräteauswahl"
                  className={`inline-flex h-10 items-center gap-1.5 border ${palette.border} px-3 text-xs font-semibold hover:bg-white/10`}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden md:inline">Menü</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Ausklappbare lokale Tafel-Konfiguration */}
        {showControls && (
          <div className={`mt-4 grid grid-cols-1 gap-3 border-t ${palette.border} pt-4 sm:grid-cols-5`}>
            <div>
              <label className="block text-xs text-slate-300">Tafel-Profil</label>
              <select
                value={selectedDisplayId}
                onChange={(e) => setSelectedDisplayId(e.target.value)}
                className="mt-1 w-full border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              >
                {displays.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300">Design</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as DisplayTheme)}
                className="mt-1 w-full border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="db-classic">DB Klassik Blau</option>
                <option value="db-dark-slate">Modern Anthrazit</option>
                <option value="split-flap-retro">Fallblatt-Optik</option>
                <option value="high-contrast">Hochkontrast</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300">Schriftgröße</label>
              <select
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value as DisplayFontSize)}
                className="mt-1 w-full border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="sm">Klein</option>
                <option value="md">Mittel</option>
                <option value="lg">Groß</option>
                <option value="xl">Extra Groß</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300">Gleisfilter</label>
              <input
                type="text"
                placeholder="Alle Gleise"
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value)}
                className="mt-1 w-full border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300">Lautstärke ({volume}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="mt-2.5 w-full"
              />
            </div>
          </div>
        )}
      </header>

      {/* Aktives Durchsagen-Banner */}
      {activeBanner && (
        <div className="border-b-2 border-yellow-300 bg-yellow-400 px-6 py-3 text-slate-950">
          <div className="flex items-start gap-3">
            <Volume2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide">
                Aktuelle Bahnhofsdurchsage · {activeBanner.title}
              </p>
              <p className="mt-0.5 text-sm font-semibold sm:text-base">{activeBanner.messageText}</p>
            </div>
          </div>
        </div>
      )}

      {/* Haupttabelle Abfahrt / Ankunft */}
      <main className="flex-1 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className={`border-b-2 ${palette.border} ${palette.headerBg} ${scale.head} uppercase tracking-wider ${palette.subText}`}>
              <th className="px-6 py-3 font-semibold">
                {currentPage === 'departure' ? 'Abfahrt' : 'Ankunft'}
              </th>
              <th className="px-4 py-3 font-semibold">Zug</th>
              <th className="px-4 py-3 font-semibold">
                {currentPage === 'departure' ? 'Ziel' : 'Herkunft'}
              </th>
              <th className="hidden px-4 py-3 font-semibold md:table-cell">Über</th>
              <th className="px-4 py-3 text-center font-semibold">Gleis</th>
              {currentPage === 'arrival' && (
                <th className="px-4 py-3 font-semibold">Verspätung</th>
              )}
              <th className="px-6 py-3 font-semibold">
                {currentPage === 'departure' ? 'Information' : 'Status'}
              </th>
            </tr>
          </thead>

          <tbody className={`divide-y ${palette.border}`}>
            {displayedTrains.map((t, idx) => {
              const isHighlighted = highlightedTrainId === t.id;
              const isCancelled = t.status === 'Entfällt';
              const platformChanged = t.actualPlatform !== t.scheduledPlatform;
              const scheduledTime =
                currentPage === 'departure' ? t.scheduledDeparture : t.scheduledArrival;
              const actualTime =
                currentPage === 'departure' ? t.actualDeparture : t.actualArrival;

              return (
                <tr
                  key={t.id}
                  className={`${
                    isHighlighted
                      ? 'animate-board-highlight'
                      : idx % 2 === 0
                        ? palette.rowEven
                        : palette.rowOdd
                  } transition-colors`}
                >
                  {/* Zeit */}
                  <td className={`px-6 py-4 font-mono tabular-nums whitespace-nowrap ${scale.main}`}>
                    <div className="flex items-baseline gap-2.5">
                      <span
                        className={`font-bold ${
                          isCancelled
                            ? 'line-through opacity-50'
                            : palette.accentText
                        }`}
                      >
                        {scheduledTime}
                      </span>
                      {t.delayMinutes > 0 && !isCancelled && (
                        <span className="bg-white px-1.5 py-0.5 text-xs font-extrabold text-slate-950">
                          {actualTime}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Zugnummer */}
                  <td className={`px-4 py-4 font-mono font-bold whitespace-nowrap ${scale.main}`}>
                    <span className="inline-block border border-white/25 bg-white/10 px-2.5 py-0.5">
                      {t.trainNumber}
                    </span>
                  </td>

                  {/* Ziel oder Herkunft */}
                  <td className={`px-4 py-4 font-bold ${scale.main}`}>
                    <span className={isCancelled ? 'line-through opacity-60' : ''}>
                      {currentPage === 'departure' ? t.destination : t.origin}
                    </span>
                    {t.viaStops.length > 0 && (
                      <div className={`mt-0.5 font-normal md:hidden ${scale.sub} ${palette.subText}`}>
                        über {t.viaStops.join(' · ')}
                      </div>
                    )}
                  </td>

                  {/* Über */}
                  <td className={`hidden px-4 py-4 md:table-cell ${scale.sub} ${palette.subText}`}>
                    {t.viaStops.length > 0 ? t.viaStops.join(' · ') : 'Direktverbindung'}
                  </td>

                  {/* Gleis */}
                  <td className={`px-4 py-4 text-center font-mono font-extrabold tabular-nums ${scale.main}`}>
                    <span
                      className={`inline-flex min-w-[2.5rem] items-center justify-center px-2.5 py-1 ${
                        platformChanged
                          ? 'bg-white text-slate-950'
                          : isCancelled
                            ? 'opacity-40'
                            : 'bg-white/10 text-yellow-300'
                      }`}
                    >
                      {t.actualPlatform}
                    </span>
                  </td>

                  {/* Verspätung (Ankunft) */}
                  {currentPage === 'arrival' && (
                    <td className={`px-4 py-4 font-mono font-bold tabular-nums ${scale.sub}`}>
                      {t.delayMinutes > 0 ? (
                        <span className="text-yellow-300">+{t.delayMinutes} Min.</span>
                      ) : (
                        <span className="text-emerald-300">0 Min.</span>
                      )}
                    </td>
                  )}

                  {/* Information / Status */}
                  <td className={`px-6 py-4 ${scale.sub}`}>
                    <div>{renderInfoBadge(t)}</div>
                    {t.infoText && (
                      <p className={`mt-0.5 ${palette.subText}`}>{t.infoText}</p>
                    )}
                  </td>
                </tr>
              );
            })}

            {displayedTrains.length === 0 && (
              <tr>
                <td
                  colSpan={currentPage === 'arrival' ? 7 : 6}
                  className="px-6 py-16 text-center text-base text-slate-400"
                >
                  Aktuell liegen keine veröffentlichten{' '}
                  {currentPage === 'departure' ? 'Abfahrten' : 'Ankünfte'} für diese Anzeige vor.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </main>

      {/* Fußzeile mit Lauftext */}
      <footer className={`border-t ${palette.border} ${palette.headerBg} px-6 py-2.5 text-xs ${palette.subText}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="truncate font-medium">
            {activeProfile?.tickerText ||
              `${stationConfig.stationName} · Echtzeit-Fahrgastinformation · Bitte achten Sie auf Durchsagen.`}
          </span>
          <span className="font-mono tabular-nums whitespace-nowrap">
            {now.toLocaleDateString('de-DE', {
              weekday: 'short',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            })}
          </span>
        </div>
      </footer>
    </div>
  );
}
