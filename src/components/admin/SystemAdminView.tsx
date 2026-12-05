import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  FileText,
  GitBranch,
  Megaphone,
  Monitor,
  Moon,
  Plus,
  Send,
  Settings,
  Sliders,
  Square,
  Sun,
  Trash2,
  TrainFront,
  Users,
  Volume2,
} from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import { audioEngine, VOICE_PRESET_OPTIONS } from '../../lib/audioEngine';
import { addMinutesToTime, generateAnnouncementText } from '../../lib/seedData';
import {
  TRAIN_STATUSES,
  type AnnouncementType,
  type TrainDirection,
  type TrainService,
  type TrainStatus,
  type VoicePresetId,
} from '../../types/station';
import { SupabaseAuthCard } from '../SupabaseModals';
import {
  AuditLogAdminPanel,
  DisplaysAdminPanel,
  LinesAdminPanel,
  SettingsAdminPanel,
  UsersAdminPanel,
} from './AdminSubPanels';

type AdminTab = 'trains' | 'lines' | 'announcements' | 'displays' | 'users' | 'settings' | 'logs';

interface SystemAdminViewProps {
  onBackToStart: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function SystemAdminView({
  onBackToStart,
  darkMode,
  onToggleDarkMode,
}: SystemAdminViewProps) {
  const {
    authUser,
    isAdmin,
    stationConfig,
    trains,
    lines,
    announcements,
    displays,
    saveTrain,
    deleteTrain,
    publishTrainDelayOrChange,
    publishAnnouncement,
    deleteAnnouncement,
  } = useStation();

  const [tab, setTab] = useState<AdminTab>('trains');
  const [searchTerm, setSearchTerm] = useState('');

  // Zugformular
  const [editingTrain, setEditingTrain] = useState<Omit<TrainService, 'updatedAt' | 'updatedBy'> | null>(
    null
  );
  const [viaInput, setViaInput] = useState('');

  // Dispositions- & Verspätungsdialog
  const [dispatchTrain, setDispatchTrain] = useState<TrainService | null>(null);
  const [dispDelay, setDispDelay] = useState(0);
  const [dispPlatform, setDispPlatform] = useState('');
  const [dispStatus, setDispStatus] = useState<TrainStatus>('Pünktlich');
  const [dispInfo, setDispInfo] = useState('');
  const [dispAnnEnabled, setDispAnnEnabled] = useState(true);
  const [dispPlayGong, setDispPlayGong] = useState(true);
  const [dispCustomText, setDispCustomText] = useState('');
  const [publishing, setPublishing] = useState(false);

  // Manuelle Durchsage
  const [annType, setAnnType] = useState<AnnouncementType>('manual');
  const [annTrainId, setAnnTrainId] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annText, setAnnText] = useState('');
  const [annGong, setAnnGong] = useState(true);
  const [annPriority, setAnnPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [annTargetDisplays, setAnnTargetDisplays] = useState<string[]>(['ALL']);
  const [annVolume, setAnnVolume] = useState(stationConfig.announcementDefaults.defaultVolume);
  const [annVoiceId, setAnnVoiceId] = useState<VoicePresetId>(
    stationConfig.announcementDefaults.voiceId || 'db-heike'
  );
  const [annStatus, setAnnStatus] = useState<string | null>(null);

  const filteredTrains = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return trains;
    return trains.filter(
      (t) =>
        t.trainNumber.toLowerCase().includes(q) ||
        t.origin.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        t.actualPlatform.toLowerCase().includes(q)
    );
  }, [trains, searchTerm]);

  const openNewTrain = () => {
    const defaultOp = stationConfig.operators[0]?.name || 'DB Fernverkehr AG';
    setEditingTrain({
      id: `train_${Date.now()}`,
      trainNumber: '',
      trainType: 'ICE',
      operator: defaultOp,
      origin: stationConfig.stationName,
      destination: '',
      viaStops: [],
      direction: 'departure',
      scheduledPlatform: '1',
      actualPlatform: '1',
      scheduledDeparture: '14:30',
      scheduledArrival: '14:22',
      actualDeparture: '14:30',
      actualArrival: '14:22',
      delayMinutes: 0,
      status: 'Pünktlich',
      infoText: '',
      coachSequence: '',
      published: true,
    });
    setViaInput('');
  };

  const applyLineToTrain = (lineId: string) => {
    if (!editingTrain) return;
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    const origin = line.stops[0]?.stationName || editingTrain.origin;
    const destination = line.stops[line.stops.length - 1]?.stationName || editingTrain.destination;
    const viaStops = line.stops
      .slice(1, -1)
      .map((s) => s.stationName)
      .filter((s) => s.toLowerCase() !== stationConfig.stationName.toLowerCase());

    setEditingTrain({
      ...editingTrain,
      lineId: line.id,
      lineCode: line.code,
      lineColor: line.color,
      trainNumber: editingTrain.trainNumber || line.code,
      trainType: line.trainType,
      operator: line.operator,
      origin,
      destination,
      viaStops,
    });
    setViaInput(viaStops.join(', '));
  };

  const handleSaveTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrain || !editingTrain.trainNumber.trim()) return;
    setPublishing(true);
    try {
      const via = viaInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const actualDep = addMinutesToTime(editingTrain.scheduledDeparture, editingTrain.delayMinutes);
      const actualArr = addMinutesToTime(editingTrain.scheduledArrival, editingTrain.delayMinutes);
      await saveTrain({
        ...editingTrain,
        viaStops: via,
        actualDeparture: editingTrain.actualDeparture || actualDep,
        actualArrival: editingTrain.actualArrival || actualArr,
      });
      setEditingTrain(null);
    } finally {
      setPublishing(false);
    }
  };

  const openDispatch = (t: TrainService) => {
    setDispatchTrain(t);
    setDispDelay(t.delayMinutes);
    setDispPlatform(t.actualPlatform);
    setDispStatus(t.status);
    setDispInfo(t.infoText || '');
    setDispAnnEnabled(true);
    setDispPlayGong(true);
    const preview = generateAnnouncementText({
      type: t.status === 'Entfällt' ? 'cancellation' : t.delayMinutes > 0 ? 'delay' : 'boarding',
      train: t,
    });
    setDispCustomText(preview.messageText);
  };

  const updateDispatchPreviewText = (
    nextDelay: number,
    nextPlatform: string,
    nextStatus: TrainStatus
  ) => {
    if (!dispatchTrain) return;
    const nextDep = addMinutesToTime(dispatchTrain.scheduledDeparture, nextDelay);
    const annType: AnnouncementType =
      nextStatus === 'Entfällt'
        ? 'cancellation'
        : nextStatus === 'Ersatzverkehr'
          ? 'replacement'
          : nextPlatform !== dispatchTrain.scheduledPlatform
            ? 'platform_change'
            : nextDelay > 0
              ? 'delay'
              : 'boarding';
    const updatedPreviewTrain: TrainService = {
      ...dispatchTrain,
      delayMinutes: nextDelay,
      actualPlatform: nextPlatform,
      actualDeparture: nextDep,
      status: nextStatus,
    };
    const gen = generateAnnouncementText({
      type: annType,
      train: updatedPreviewTrain,
    });
    setDispCustomText(gen.messageText);
  };

  const handlePublishDispatch = async () => {
    if (!dispatchTrain) return;
    setPublishing(true);
    try {
      await publishTrainDelayOrChange({
        train: dispatchTrain,
        delayMinutes: dispDelay,
        actualPlatform: dispPlatform,
        status: dispStatus,
        infoText: dispInfo,
        customAnnouncementText: dispCustomText,
        publishAnnouncementFlag: dispAnnEnabled,
        playGong: dispPlayGong,
        targetDisplayIds: ['ALL'],
      });
      setDispatchTrain(null);
    } finally {
      setPublishing(false);
    }
  };

  const handlePreviewAudio = (
    text: string,
    playGong: boolean,
    volume: number,
    voiceOverride?: VoicePresetId
  ) => {
    audioEngine.enqueueAnnouncement({
      eventId: `preview_${Date.now()}`,
      messageText: text,
      playGong,
      gongStyle: stationConfig.announcementDefaults.gongStyle || 'db-3tone',
      voiceId: voiceOverride || stationConfig.announcementDefaults.voiceId || 'db-heike',
      customStyle: stationConfig.announcementDefaults.customVoiceStyle,
      hallReverb: stationConfig.announcementDefaults.hallReverb ?? true,
      volume,
      pitch: stationConfig.announcementDefaults.voicePitch,
      rate: stationConfig.announcementDefaults.voiceRate,
      skipDedupe: true,
    });
  };

  const handleGenerateManualFromTrain = (trainId: string, nextType: AnnouncementType) => {
    setAnnTrainId(trainId);
    setAnnType(nextType);
    const tr = trains.find((t) => t.id === trainId);
    if (!tr) return;
    const gen = generateAnnouncementText({ type: nextType, train: tr });
    setAnnTitle(gen.title);
    setAnnText(gen.messageText);
  };

  const handlePublishManualAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annText.trim()) return;
    setPublishing(true);
    setAnnStatus(null);
    try {
      const tr = trains.find((t) => t.id === annTrainId);
      await publishAnnouncement({
        type: annType,
        title: annTitle,
        messageText: annText,
        playGong: annGong,
        priority: annPriority,
        targetDisplayIds: annTargetDisplays,
        volumeOverride: annVolume,
        trainId: tr?.id,
        trainNumber: tr?.trainNumber,
      });
      setAnnStatus('Durchsage veröffentlicht und an verbundene Tafeln übertragen.');
      setAnnTitle('');
      setAnnText('');
    } finally {
      setPublishing(false);
    }
  };

  if (!authUser || !isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          {authUser ? (
            <>
              <p className="text-xs font-semibold text-red-600">Leitstellen-Zugang</p>
              <h1 className="mt-2 text-2xl font-bold text-slate-950 dark:text-white">
                Systemverwaltung erfordert Administratorrechte
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Sie sind aktuell als {authUser.email} angemeldet, besitzen jedoch keine
                Administratorrolle.
              </p>
            </>
          ) : (
            <SupabaseAuthCard
              title="Leitstellen-Anmeldung"
              subtitle="Bitte melden Sie sich mit einem Administrator-Konto an, um Züge, Linien und Durchsagen zu steuern."
            />
          )}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onBackToStart}
              className="w-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Zurück zum Startmenü
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'trains', label: 'Zugverkehr & Disposition', icon: TrainFront },
    { id: 'lines', label: 'Linienverwaltung', icon: GitBranch },
    { id: 'announcements', label: 'Durchsagenverwaltung', icon: Megaphone },
    { id: 'displays', label: 'Anzeigetafeln', icon: Monitor },
    { id: 'users', label: 'Benutzer & Rechte', icon: Users },
    { id: 'settings', label: 'Einstellungen & Daten', icon: Settings },
    { id: 'logs', label: 'Ereignisprotokoll', icon: FileText },
  ];

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <p className="text-xs font-semibold text-red-600">Leitstelle</p>
            <h1 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              {stationConfig.stationName}
            </h1>
          </div>

          <nav className="space-y-1 p-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-red-600'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onBackToStart}
            className="flex w-full items-center gap-2 border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Geräteauswahl
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToStart}
              className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-1.5 text-xs font-semibold lg:hidden dark:border-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Menü
            </button>
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Systemverwaltung · {navItems.find((i) => i.id === tab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile tab switcher */}
            <select
              value={tab}
              onChange={(e) => setTab(e.target.value as AdminTab)}
              className="border border-slate-300 bg-white px-2.5 py-1.5 text-xs lg:hidden dark:border-slate-700 dark:bg-slate-800"
            >
              {navItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="inline-flex h-9 w-9 items-center justify-center border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              aria-label="Design umschalten"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: ZUGVERKEHR & DISPOSITION */}
          {tab === 'trains' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-950 dark:text-white">
                    Zugverkehr &amp; Verspätungsdisposition
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Züge erstellen, bearbeiten, Verspätungen oder Gleisänderungen eintragen und live
                    veröffentlichen.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="search"
                    placeholder="Zug, Ziel, Gleis suchen..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-56 border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={openNewTrain}
                    className="inline-flex items-center gap-2 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                  >
                    <Plus className="h-4 w-4" />
                    Neuer Zug
                  </button>
                </div>
              </div>

              {/* Zug-Editor */}
              {editingTrain && (
                <form
                  onSubmit={(e) => void handleSaveTrain(e)}
                  className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                    <h3 className="font-bold text-slate-950 dark:text-white">
                      {editingTrain.trainNumber ? `Zug ${editingTrain.trainNumber}` : 'Neuen Zug anlegen'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingTrain(null)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Schließen
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Aus Linie übernehmen (optional)
                      </label>
                      <select
                        value={editingTrain.lineId || ''}
                        onChange={(e) => applyLineToTrain(e.target.value)}
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="">Manuelle Eingabe</option>
                        {lines.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.code} — {l.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Zugnummer
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="z.B. ICE 597"
                        value={editingTrain.trainNumber}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, trainNumber: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Zugtyp
                      </label>
                      <select
                        value={editingTrain.trainType}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, trainType: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        {stationConfig.trainTypes.map((tt) => (
                          <option key={tt.code} value={tt.code}>
                            {tt.code} — {tt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Betreiber
                      </label>
                      <select
                        value={editingTrain.operator}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, operator: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        {stationConfig.operators.map((op) => (
                          <option key={op.id} value={op.name}>
                            {op.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Startbahnhof
                      </label>
                      <input
                        type="text"
                        required
                        value={editingTrain.origin}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, origin: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Zielbahnhof
                      </label>
                      <input
                        type="text"
                        required
                        value={editingTrain.destination}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, destination: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Zwischenhalte (kommagetrennt)
                      </label>
                      <input
                        type="text"
                        placeholder="z.B. Ulm Hbf, Augsburg Hbf"
                        value={viaInput}
                        onChange={(e) => setViaInput(e.target.value)}
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Planmäßige Abfahrt
                      </label>
                      <input
                        type="time"
                        value={editingTrain.scheduledDeparture}
                        onChange={(e) => {
                          const dep = e.target.value;
                          setEditingTrain({
                            ...editingTrain,
                            scheduledDeparture: dep,
                            actualDeparture: addMinutesToTime(dep, editingTrain.delayMinutes),
                          });
                        }}
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Planmäßige Ankunft
                      </label>
                      <input
                        type="time"
                        value={editingTrain.scheduledArrival}
                        onChange={(e) => {
                          const arr = e.target.value;
                          setEditingTrain({
                            ...editingTrain,
                            scheduledArrival: arr,
                            actualArrival: addMinutesToTime(arr, editingTrain.delayMinutes),
                          });
                        }}
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Plan-Gleis / Aktuelles Gleis
                      </label>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={editingTrain.scheduledPlatform}
                          onChange={(e) =>
                            setEditingTrain({
                              ...editingTrain,
                              scheduledPlatform: e.target.value,
                              actualPlatform: e.target.value,
                            })
                          }
                          className="border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                        <input
                          type="text"
                          required
                          value={editingTrain.actualPlatform}
                          onChange={(e) =>
                            setEditingTrain({ ...editingTrain, actualPlatform: e.target.value })
                          }
                          className="border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Verspätung (Min.) &amp; Richtung
                      </label>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={0}
                          max={600}
                          value={editingTrain.delayMinutes}
                          onChange={(e) => {
                            const d = Math.max(0, Number(e.target.value));
                            setEditingTrain({
                              ...editingTrain,
                              delayMinutes: d,
                              actualDeparture: addMinutesToTime(editingTrain.scheduledDeparture, d),
                              actualArrival: addMinutesToTime(editingTrain.scheduledArrival, d),
                            });
                          }}
                          className="border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                        <select
                          value={editingTrain.direction}
                          onChange={(e) =>
                            setEditingTrain({
                              ...editingTrain,
                              direction: e.target.value as TrainDirection,
                            })
                          }
                          className="border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                        >
                          <option value="through">Durchgang</option>
                          <option value="departure">Nur Abfahrt</option>
                          <option value="arrival">Nur Ankunft</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Zugstatus
                      </label>
                      <select
                        value={editingTrain.status}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, status: e.target.value as TrainStatus })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        {TRAIN_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Wagenreihung (optional)
                      </label>
                      <input
                        type="text"
                        placeholder="z.B. 1. Kl. A-B · Bistro C"
                        value={editingTrain.coachSequence || ''}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, coachSequence: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Fahrgastinformation / Zusatztext
                      </label>
                      <input
                        type="text"
                        placeholder="z.B. Heute ohne Bordbistro"
                        value={editingTrain.infoText || ''}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, infoText: e.target.value })
                        }
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={editingTrain.published}
                        onChange={(e) =>
                          setEditingTrain({ ...editingTrain, published: e.target.checked })
                        }
                      />
                      Auf allen Bahnhofstafeln anzeigen (Veröffentlicht)
                    </label>
                    <button
                      type="submit"
                      disabled={publishing}
                      className="bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-red-600"
                    >
                      {publishing ? 'Speichert...' : 'Zug speichern'}
                    </button>
                  </div>
                </form>
              )}

              {/* Zugtabelle */}
              <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Plan / Ist</th>
                      <th className="px-4 py-3 font-semibold">Zug</th>
                      <th className="px-4 py-3 font-semibold">Laufweg</th>
                      <th className="px-4 py-3 font-semibold">Gleis</th>
                      <th className="px-4 py-3 font-semibold">Status &amp; Info</th>
                      <th className="px-4 py-3 text-right font-semibold">Aktionen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTrains.map((t) => {
                      const platformChanged = t.actualPlatform !== t.scheduledPlatform;
                      return (
                        <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-slate-950 dark:text-white">
                              {t.scheduledDeparture}
                            </span>
                            {t.delayMinutes > 0 && (
                              <span className="ml-2 text-xs font-bold text-red-600">
                                → {t.actualDeparture} (+{t.delayMinutes})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-slate-950 dark:text-white">
                              {t.trainNumber}
                            </span>
                            <span className="ml-2 text-xs text-slate-500">{t.operator}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {t.origin} → {t.destination}
                            </div>
                            {t.viaStops.length > 0 && (
                              <div className="text-xs text-slate-500">
                                über {t.viaStops.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                            {platformChanged ? (
                              <span className="text-amber-700 dark:text-amber-400">
                                <span className="line-through opacity-50">{t.scheduledPlatform}</span>{' '}
                                → {t.actualPlatform}
                              </span>
                            ) : (
                              <span>Gleis {t.actualPlatform}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                t.status === 'Entfällt'
                                  ? 'text-red-600'
                                  : t.delayMinutes > 0 || t.status === 'Geändertes Gleis'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {t.status}
                            </span>
                            {t.infoText && (
                              <p className="max-w-xs truncate text-xs text-slate-500">{t.infoText}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDispatch(t)}
                                className="inline-flex items-center gap-1 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-red-600"
                              >
                                <Clock className="h-3.5 w-3.5" />
                                Disposition
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTrain({ ...t });
                                  setViaInput(t.viaStops.join(', '));
                                }}
                                className="border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                Bearbeiten
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteTrain(t.id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                title="Zug löschen"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredTrains.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          Keine Züge vorhanden. Erstellen Sie einen Zug oder laden Sie Beispieldaten.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: LINIENVERWALTUNG */}
          {tab === 'lines' && <LinesAdminPanel />}

          {/* TAB 3: DURCHSAGENVERWALTUNG */}
          {tab === 'announcements' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-950 dark:text-white">
                  Durchsagenverwaltung &amp; Archiv
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Erstellen Sie manuelle Durchsagen, hören Sie die Sprachansage vorab an und
                  veröffentlichen Sie Ereignisse synchron an ausgewählte oder alle Bahnhofstafeln.
                </p>
              </div>

              {annStatus && (
                <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {annStatus}
                </div>
              )}

              <form
                onSubmit={(e) => void handlePublishManualAnnouncement(e)}
                className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Zugbezug (für Textvorlage)
                    </label>
                    <select
                      value={annTrainId}
                      onChange={(e) => handleGenerateManualFromTrain(e.target.value, annType)}
                      className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="">Ohne Zugbezug (Freitext)</option>
                      {trains.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.trainNumber} → {t.destination}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Durchsage-Typ
                    </label>
                    <select
                      value={annType}
                      onChange={(e) => {
                        const next = e.target.value as AnnouncementType;
                        setAnnType(next);
                        if (annTrainId) handleGenerateManualFromTrain(annTrainId, next);
                      }}
                      className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="delay">Verspätung</option>
                      <option value="platform_change">Gleisänderung</option>
                      <option value="cancellation">Zugausfall</option>
                      <option value="replacement">Ersatzverkehr</option>
                      <option value="boarding">Einfahrt / Einstieg</option>
                      <option value="manual">Manuelle Ansage</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Priorität
                    </label>
                    <select
                      value={annPriority}
                      onChange={(e) =>
                        setAnnPriority(e.target.value as 'normal' | 'high' | 'urgent')
                      }
                      className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="normal">Normal</option>
                      <option value="high">Hoch (Hervorgehoben)</option>
                      <option value="urgent">Dringend (Störung/Ausfall)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Lautstärke ({annVolume}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={annVolume}
                      onChange={(e) => setAnnVolume(Number(e.target.value))}
                      className="mt-3 w-full"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Titel / Kurzinfo für Tafel-Banner
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="z.B. Verspätung ICE 597 (+15 Min.)"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Gesprochener Ansagetext (Deutsch)
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Meine Damen und Herren, wir bitten um Ihre Aufmerksamkeit..."
                    value={annText}
                    onChange={(e) => setAnnText(e.target.value)}
                    className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={annGong}
                        onChange={(e) => setAnnGong(e.target.checked)}
                      />
                      Mit Bahnhofsgong abspielen
                    </label>

                    <select
                      value={annTargetDisplays[0] || 'ALL'}
                      onChange={(e) => setAnnTargetDisplays([e.target.value])}
                      className="border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="ALL">Alle verbundenen Anzeigetafeln</option>
                      {displays.map((d) => (
                        <option key={d.id} value={d.id}>
                          Nur: {d.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={annVoiceId}
                      onChange={(e) => setAnnVoiceId(e.target.value as VoicePresetId)}
                      className="border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      title="Vorschau-Stimme wählen"
                    >
                      {VOICE_PRESET_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          Stimme: {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => audioEngine.stopAll()}
                      className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      title="Wiedergabe stoppen"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stopp
                    </button>
                    <button
                      type="button"
                      disabled={!annText.trim()}
                      onClick={() => handlePreviewAudio(annText, annGong, annVolume, annVoiceId)}
                      className="inline-flex items-center gap-2 border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Volume2 className="h-4 w-4" />
                      Vorschau anhören
                    </button>
                    <button
                      type="submit"
                      disabled={publishing || !annText.trim()}
                      className="inline-flex items-center gap-2 bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" />
                      VERÖFFENTLICHEN
                    </button>
                  </div>
                </div>
              </form>

              {/* Durchsagenarchiv */}
              <div className="border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-200 px-5 py-3 text-sm font-bold dark:border-slate-800">
                  Bisherige Durchsagen ({announcements.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {announcements.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                    >
                      <div className="max-w-3xl">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {a.title}
                          </span>
                          <span>·</span>
                          <span>{a.type}</span>
                          <span>·</span>
                          <span>{a.createdByName || 'Leitstelle'}</span>
                        </div>
                        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                          {a.messageText}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handlePreviewAudio(
                              a.messageText,
                              a.playGong,
                              a.volumeOverride ?? stationConfig.announcementDefaults.defaultVolume
                            )
                          }
                          className="border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          Abspielen
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteAnnouncement(a.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {announcements.length === 0 && (
                    <div className="px-5 py-8 text-center text-sm text-slate-500">
                      Noch keine Durchsagen veröffentlicht.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'displays' && <DisplaysAdminPanel />}
          {tab === 'users' && <UsersAdminPanel />}
          {tab === 'settings' && <SettingsAdminPanel />}
          {tab === 'logs' && <AuditLogAdminPanel />}
        </main>
      </div>

      {/* Dispositions- & Verspätungsmodal */}
      {dispatchTrain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
              <p className="text-xs font-semibold text-red-600">Live-Disposition</p>
              <h3 className="mt-1 text-lg font-bold text-slate-950 dark:text-white">
                {dispatchTrain.trainNumber}: {dispatchTrain.origin} → {dispatchTrain.destination}
              </h3>
              <p className="text-xs text-slate-500">
                Planmäßige Abfahrt: {dispatchTrain.scheduledDeparture} Uhr · Plan-Gleis{' '}
                {dispatchTrain.scheduledPlatform}
              </p>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Verspätung in Minuten (Neue Abfahrt:{' '}
                  <strong className="font-mono">
                    {addMinutesToTime(dispatchTrain.scheduledDeparture, dispDelay)} Uhr
                  </strong>
                  )
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {[0, 5, 10, 15, 20, 30, 45].map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => {
                        setDispDelay(min);
                        const st: TrainStatus =
                          min === 0
                            ? 'Pünktlich'
                            : min >= 10
                              ? 'Verspätet'
                              : 'Wenige Minuten verspätet';
                        setDispStatus(st);
                        updateDispatchPreviewText(min, dispPlatform, st);
                      }}
                      className={`border px-3 py-1.5 font-mono text-xs font-semibold ${
                        dispDelay === min
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                      }`}
                    >
                      {min === 0 ? 'Pünktlich' : `+${min} Min.`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={dispDelay}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value));
                      setDispDelay(val);
                      const st: TrainStatus =
                        val === 0
                          ? 'Pünktlich'
                          : val >= 10
                            ? 'Verspätet'
                            : 'Wenige Minuten verspätet';
                      setDispStatus(st);
                      updateDispatchPreviewText(val, dispPlatform, st);
                    }}
                    className="w-20 border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Aktuelles Gleis
                  </label>
                  <input
                    type="text"
                    value={dispPlatform}
                    onChange={(e) => {
                      const p = e.target.value;
                      setDispPlatform(p);
                      const st: TrainStatus =
                        p !== dispatchTrain.scheduledPlatform ? 'Geändertes Gleis' : dispStatus;
                      setDispStatus(st);
                      updateDispatchPreviewText(dispDelay, p, st);
                    }}
                    className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Zugstatus
                  </label>
                  <select
                    value={dispStatus}
                    onChange={(e) => {
                      const st = e.target.value as TrainStatus;
                      setDispStatus(st);
                      updateDispatchPreviewText(dispDelay, dispPlatform, st);
                    }}
                    className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {TRAIN_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Informationstext auf der Tafel
                </label>
                <input
                  type="text"
                  value={dispInfo}
                  onChange={(e) => setDispInfo(e.target.value)}
                  className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={dispAnnEnabled}
                      onChange={(e) => setDispAnnEnabled(e.target.checked)}
                    />
                    Durchsage automatisch auf allen Tafeln abspielen
                  </label>
                  {dispAnnEnabled && (
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={dispPlayGong}
                        onChange={(e) => setDispPlayGong(e.target.checked)}
                      />
                      Mit Bahnhofsgong
                    </label>
                  )}
                </div>
                {dispAnnEnabled && (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={3}
                      value={dispCustomText}
                      onChange={(e) => setDispCustomText(e.target.value)}
                      className="w-full border border-slate-300 bg-slate-50 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handlePreviewAudio(
                          dispCustomText,
                          dispPlayGong,
                          stationConfig.announcementDefaults.defaultVolume
                        )
                      }
                      className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Durchsage vorhören
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDispatchTrain(null)}
                className="border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishDispatch()}
                className="inline-flex items-center gap-2 bg-red-600 px-5 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Sliders className="h-4 w-4" />
                {publishing ? 'Überträgt...' : 'VERÖFFENTLICHEN'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
