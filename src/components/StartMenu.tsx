import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Database,
  ExternalLink,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  ShieldCheck,
  Sliders,
  Sun,
  Ticket,
  TrainFront,
  X,
} from 'lucide-react';
import { useStation } from '../contexts/StationContext';
import type { AppModule } from '../types/station';
import { SupabaseAuthModal, SupabaseSetupModal } from './SupabaseModals';

const HERO_IMAGE = '/src/assets/images/station_concourse_hero_1796501174006.jpg';

interface StartMenuProps {
  onSelectModule: (mod: AppModule, displayId?: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function StartMenu({ onSelectModule, darkMode, onToggleDarkMode }: StartMenuProps) {
  const {
    authReady,
    authUser,
    currentUser,
    userRole,
    isAdmin,
    isStaffOrAdmin,
    authError,
    supabaseSchemaMissing,
    supabaseError,
    logout,
    stationConfig,
    trains,
    displays,
    announcements,
    loadSampleData,
  } = useStation();

  const [now, setNow] = useState(() => new Date());
  const [selectedDisplayId, setSelectedDisplayId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedFeedback, setSeedFeedback] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedDisplayId && displays.length > 0) {
      setSelectedDisplayId(displays[0].id);
    }
  }, [displays, selectedDisplayId]);

  const activeBoardId = selectedDisplayId || displays[0]?.id || 'display_main_hall';

  const buildModuleUrl = (mod: AppModule, dispId?: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', mod);
    if (mod === 'display' && dispId) {
      url.searchParams.set('displayId', dispId);
    } else {
      url.searchParams.delete('displayId');
    }
    return url.toString();
  };

  const copyLink = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    setSeedFeedback(null);
    try {
      await loadSampleData();
      setSeedFeedback('Beispieldaten für Testmodus erfolgreich in der Datenbank gespeichert.');
    } catch (err) {
      setSeedFeedback(err instanceof Error ? err.message : 'Fehler beim Laden der Beispieldaten.');
    } finally {
      setSeeding(false);
    }
  };

  const roleLabel =
    userRole === 'admin'
      ? 'Administrator / Leitstelle'
      : userRole === 'staff'
        ? 'Mitarbeiter / Fahrkartenverkauf'
        : 'Anzeigegerät (Nur Lesen)';

  const delayedCount = trains.filter((t) => t.delayMinutes > 0 && t.status !== 'Entfällt').length;
  const cancelledCount = trains.filter((t) => t.status === 'Entfällt').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white">
            Station OS
          </span>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-300">
            <button
              type="button"
              onClick={() => onSelectModule('display', activeBoardId)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 hover:underline dark:hover:text-white"
            >
              Anzeigetafel
            </button>
            <button
              type="button"
              onClick={() => onSelectModule('pos')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 hover:underline dark:hover:text-white"
            >
              Fahrkartenverkauf
            </button>
            <button
              type="button"
              onClick={() => onSelectModule('admin')}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 hover:underline dark:hover:text-white"
            >
              Systemverwaltung
            </button>
            <button
              type="button"
              onClick={() => setShowSetupGuide(true)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 hover:underline dark:hover:text-white"
            >
              Einrichtung
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Designmodus umschalten"
              className="inline-flex h-10 w-10 items-center justify-center border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {authUser ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Abmelden
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-2 bg-red-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-red-700"
              >
                <LogIn className="h-3.5 w-3.5" />
                Anmelden
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {supabaseSchemaMissing && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-amber-300 bg-amber-50 px-5 py-4 dark:border-amber-800 dark:bg-amber-950/40">
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
              <div>
                <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                  Supabase-Tabellen noch nicht initialisiert
                </p>
                <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-300">
                  Die Verbindung zu Supabase steht, aber die benötigten Datenbanktabellen müssen einmalig
                  im Supabase SQL Editor angelegt werden.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              className="bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500"
            >
              SQL-Einrichtung öffnen
            </button>
          </div>
        )}

        {supabaseError && !supabaseSchemaMissing && (
          <div className="mb-6 border border-red-200 bg-red-50 px-5 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            Supabase Hinweis: {supabaseError}
          </div>
        )}

        {/* Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-6 border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between p-8 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                {stationConfig.stationName} · Kennung {stationConfig.stationCode} · {stationConfig.platformCount} Gleise
              </p>
              <h1
                className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Geräte- und Bereichsauswahl für den Bahnhofsbetrieb
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Öffnen Sie Arbeitsplätze für den Fahrkartenverkauf, die Leitstellen-Systemverwaltung oder
                Fahrgast-Informationstafeln. Alle Endgeräte arbeiten synchron über Supabase Realtime.
              </p>
            </div>

            <div className="mt-8 border-t border-slate-200 pt-5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Aktuelle Sitzung</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {!authReady
                      ? 'Sitzung wird geprüft...'
                      : authUser
                        ? `${currentUser?.displayName || authUser.email} · ${roleLabel}`
                        : 'Nicht angemeldet · Anzeigemodus verfügbar'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Bahnhofszeit</p>
                  <p className="font-mono text-2xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-white">
                    {now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </p>
                </div>
              </div>

              {authError && (
                <p className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {authError}
                </p>
              )}

              {isAdmin && !supabaseSchemaMissing && trains.length === 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    Noch kein Fahrplan in Supabase hinterlegt. Laden Sie optional den Testmodus mit realistischen Beispieldaten.
                  </p>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedSample()}
                    className="bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-amber-600 dark:hover:bg-amber-500"
                  >
                    {seeding ? 'Wird geladen...' : 'Beispieldaten laden'}
                  </button>
                </div>
              )}

              {seedFeedback && (
                <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {seedFeedback}
                </p>
              )}
            </div>
          </div>

          <div className="relative min-h-[260px] bg-slate-900 lg:col-span-5">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE}
                alt="Deutscher Hauptbahnhof Bahnsteig mit ICE-Zug und digitalen Anzeigetafeln"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-slate-800 p-6 text-slate-300">
                <TrainFront className="h-12 w-12 text-red-500" />
                <p className="mt-2 text-sm font-medium">{stationConfig.stationName}</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between text-white">
              <div>
                <p className="text-xs text-slate-300">Aktiver Betriebszustand</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  {trains.length} Züge · {delayedCount} verspätet · {cancelledCount} Ausfälle
                </p>
              </div>
              <p className="font-mono text-xs text-slate-300 tabular-nums">
                {announcements.length} Durchsagen
              </p>
            </div>
          </div>
        </section>

        {/* 3 Primary Device Cards */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* A) Mitarbeiter-PC / Fahrkartenverkauf */}
          <article className="flex flex-col justify-between border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Bereich A · Schalterterminal
                </span>
                <Ticket className="h-5 w-5 text-red-600" />
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-950 dark:text-white">
                Mitarbeiter-PC / Fahrkartenverkauf
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Fahrkarten erstellen und drucken, Ticketdesigns per Drag-and-Drop gestalten,
                Drucker verwalten sowie Tages- und Umsatzberichte einsehen.
              </p>

              <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <li>· Verkaufsmaske mit Zuganbindung &amp; freier Preiswahl</li>
                <li>· Visueller Drag-and-Drop-Fahrkartendesigner</li>
                <li>· Direkter Bluetooth-Thermodruck (Web Bluetooth)</li>
              </ul>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              {!isStaffOrAdmin && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {authUser
                    ? 'Ihr Konto hat aktuell Anzeigeberechtigung. Ein Administrator kann Ihnen Mitarbeiterrechte zuweisen.'
                    : 'Anmeldung als Mitarbeiter oder Administrator erforderlich.'}
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectModule('pos')}
                  className="flex-1 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
                >
                  Arbeitsplatz öffnen
                </button>
                <a
                  href={buildModuleUrl('pos')}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="In neuem Fenster/Tab öffnen"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void copyLink('pos', buildModuleUrl('pos'))}
                  title="Link für weiteren Mitarbeiter-PC kopieren"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'pos' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </article>

          {/* B) Systemverwaltung */}
          <article className="flex flex-col justify-between border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Bereich B · Leitstelle
                </span>
                <Sliders className="h-5 w-5 text-red-600" />
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-950 dark:text-white">
                Systemverwaltung
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Züge, Linien, Verspätungen, Gleisänderungen und Durchsagen zentral steuern
                und in Echtzeit an alle verbundenen Tafeln veröffentlichen.
              </p>

              <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <li>· Zug- &amp; Linienverwaltung mit Zwischenhalten</li>
                <li>· Verspätungs- &amp; Gleisdisposition mit Live-Übertragung</li>
                <li>· Durchsagenverwaltung mit Gong &amp; eigener neuronaler TTS-Stimme</li>
              </ul>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              {!isAdmin && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {authUser
                    ? 'Nur für Administratoren freigegeben.'
                    : 'Anmeldung als Administrator erforderlich.'}
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectModule('admin')}
                  className="flex-1 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
                >
                  Leitstelle öffnen
                </button>
                <a
                  href={buildModuleUrl('admin')}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="In neuem Fenster/Tab öffnen"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void copyLink('admin', buildModuleUrl('admin'))}
                  title="Link kopieren"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'admin' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </article>

          {/* C) Bahnhofsinformationstafel */}
          <article className="flex flex-col justify-between border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Bereich C · Fahrgastanzeige
                </span>
                <Monitor className="h-5 w-5 text-red-600" />
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-950 dark:text-white">
                Bahnhofsinformationstafel
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Realistische Abfahrts- und Ankunftstafel im Stil deutscher Bahnhöfe mit automatischem
                Gong, deutscher Durchsage und Vollbildmodus.
              </p>

              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <label
                  htmlFor="display-profile-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Anzeigegerät / Profil auswählen
                </label>
                <select
                  id="display-profile-select"
                  value={activeBoardId}
                  onChange={(e) => setSelectedDisplayId(e.target.value)}
                  className="mt-1.5 w-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {displays.length === 0 ? (
                    <option value="display_main_hall">Empfangshalle Hauptanzeige</option>
                  ) : (
                    displays.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.platformFilter ? `(Gleis ${d.platformFilter})` : '(Alle Gleise)'}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kann gleichzeitig in mehreren Fenstern und auf externen Monitoren gestartet werden.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectModule('display', activeBoardId)}
                  className="flex-1 bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
                >
                  Tafel starten
                </button>
                <a
                  href={buildModuleUrl('display', activeBoardId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Tafel in neuem Browserfenster öffnen"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void copyLink('display', buildModuleUrl('display', activeBoardId))}
                  title="Direktlink für Anzeigemonitor kopieren"
                  className="inline-flex h-10 w-10 items-center justify-center border border-slate-300 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'display' ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </article>
        </section>

        {/* Footer Info Strip */}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center gap-4">
            <span>Station OS · Digitales Bahnhofssystem</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => setShowSetupGuide(true)}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Installations- &amp; Einrichtungsanleitung
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              <Database className="h-3.5 w-3.5" />
              Supabase SQL-Schema
            </button>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Supabase Echtzeit-Synchronisation</span>
          </div>
        </footer>
      </main>

      {showAuthModal && <SupabaseAuthModal onClose={() => setShowAuthModal(false)} />}
      {showSqlModal && <SupabaseSetupModal onClose={() => setShowSqlModal(false)} />}

      {/* Installations- und Einrichtungsanleitung Modal */}
      {showSetupGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto border border-slate-200 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-red-600">Dokumentation</p>
                <h2 className="mt-1 text-xl font-bold text-slate-950 dark:text-white">
                  Installations- und Einrichtungsanleitung — Station OS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupGuide(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <div>
                <h3 className="font-semibold text-slate-950 dark:text-white">
                  1. Supabase-Datenbank &amp; Mehrgeräte-Echtzeit
                </h3>
                <p className="mt-1">
                  Führen Sie das SQL-Skript unter <strong>Supabase SQL-Schema</strong> einmalig in Ihrem
                  Supabase SQL Editor aus. Danach synchronisiert Station OS Züge, Verspätungen, Durchsagen
                  und Fahrkarten über Supabase Realtime auf allen geöffneten PCs und Monitoren.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-slate-950 dark:text-white">
                  2. Benutzerrollen &amp; Berechtigungen einrichten
                </h3>
                <p className="mt-1">
                  Das erste registrierte Konto erhält automatisch Administratorrechte. Unter{' '}
                  <strong>Systemverwaltung → Benutzer &amp; Rechte</strong> können Sie weitere E-Mail-Konten
                  für Mitarbeiter (Schalterverkauf) oder Administratoren vorab freischalten.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-slate-950 dark:text-white">
                  3. Eigene neuronale Bahnhofsstimmen &amp; Gong
                </h3>
                <p className="mt-1">
                  Unter <strong>Systemverwaltung → Einstellungen &amp; Daten</strong> wählen Sie aus 5
                  natürlichen deutschen Ansagestimmen, drei Gong-Varianten und optionalem Hallen-Nachhall.
                  Klicken Sie auf jeder geöffneten Bahnhofstafel einmal auf <strong>„Audio &amp; Gong aktivieren“</strong>.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-slate-950 dark:text-white">
                  4. Bluetooth-Drucker verbinden &amp; drucken
                </h3>
                <p className="mt-1">
                  Unter <strong>Mitarbeiter-PC → Bluetooth-Drucker</strong> verbinden Sie einen
                  Bluetooth-Thermodrucker direkt per Web Bluetooth (Chrome oder Edge). Falls das
                  Browser-Fenster eingebettet ist, öffnen Sie Station OS über das Tab-Symbol in einem
                  eigenen Browserfenster und drucken Sie direkt auf Knopfdruck.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowSetupGuide(false)}
                className="bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
              >
                Verstanden
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
