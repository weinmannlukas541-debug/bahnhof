import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bluetooth,
  History,
  LayoutTemplate,
  Moon,
  Printer,
  RotateCcw,
  Sun,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import {
  connectBluetoothPrinter,
  getBluetoothConnectionState,
  getSavedPrintMode,
  printTicketViaA4Printer,
  printTicketViaBluetooth,
  setSavedPrintMode,
  subscribeBluetoothState,
  subscribePrintMode,
  type BluetoothConnectionState,
  type PrintMode,
} from '../../lib/printService';
import { buildDefaultTicketTemplates } from '../../lib/seedData';
import type { TicketSale, TicketTemplate } from '../../types/station';
import { PrinterManager } from './PrinterManager';
import { TicketDesigner } from './TicketDesigner';
import { TicketPreviewCanvas } from './TicketPreviewCanvas';

type PosTab = 'sell' | 'designer' | 'printers' | 'history';

interface StaffPosViewProps {
  onBackToStart: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function StaffPosView({ onBackToStart, darkMode, onToggleDarkMode }: StaffPosViewProps) {
  const {
    connectionStatus,
    connectedDevices,
    deviceLabel,
    stationConfig,
    trains,
    tickets,
    ticketTemplates,
    createTicket,
    reprintTicket,
    cancelTicket,
  } = useStation();

  const [tab, setTab] = useState<PosTab>('sell');
  const [printMode, setPrintMode] = useState<PrintMode>(() => getSavedPrintMode());
  const [btState, setBtState] = useState<BluetoothConnectionState>(() =>
    getBluetoothConnectionState()
  );

  useEffect(() => {
    const unsubBt = subscribeBluetoothState(setBtState);
    const unsubMode = subscribePrintMode(setPrintMode);
    return () => {
      unsubBt();
      unsubMode();
    };
  }, []);

  // Verkaufsmaske
  const [origin, setOrigin] = useState(stationConfig.stationName);
  const [destination, setDestination] = useState('München Hbf');
  const [travelDate, setTravelDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [departureTime, setDepartureTime] = useState('14:32');
  const [arrivalTime, setArrivalTime] = useState('16:45');
  const [trainNumber, setTrainNumber] = useState('ICE 597');
  const [travelClass, setTravelClass] = useState<'1. Klasse' | '2. Klasse'>('2. Klasse');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [tripType, setTripType] = useState<'Einfache Fahrt' | 'Hin- und Rückfahrt'>('Einfache Fahrt');
  const [priceEur, setPriceEur] = useState('49,90');
  const [trainBinding, setTrainBinding] = useState(true);
  const [coach, setCoach] = useState('24');
  const [seat, setSeat] = useState('62 (Fenster)');
  const [ticketType, setTicketType] = useState('Sparpreis');
  const [customTicketType, setCustomTicketType] = useState('');
  const [notes, setNotes] = useState('');
  const [operatorName, setOperatorName] = useState(
    stationConfig.operators[0]?.name || 'DB Fernverkehr AG'
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selling, setSelling] = useState(false);
  const [saleMessage, setSaleMessage] = useState<string | null>(null);

  // Verkaufshistorie Filter
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState<'all' | 'active' | 'cancelled' | 'refunded'>(
    'all'
  );

  const fallbackTemplates = useMemo(
    () => buildDefaultTicketTemplates('local') as TicketTemplate[],
    []
  );
  const availableTemplates = ticketTemplates.length > 0 ? ticketTemplates : fallbackTemplates;
  const activeTemplate =
    availableTemplates.find((t) => t.id === selectedTemplateId) ||
    availableTemplates.find((t) => t.isDefault) ||
    availableTemplates[0];

  const parsedPriceCents = useMemo(() => {
    const normalized = priceEur.replace(',', '.').replace(/[^0-9.]/g, '');
    const num = Number(normalized);
    if (Number.isNaN(num) || num < 0) return 0;
    return Math.round(num * 100);
  }, [priceEur]);

  const liveDraftTicket: Partial<TicketSale> = {
    ticketNumber: 'VORSCHAU',
    origin,
    destination,
    travelDate,
    departureTime,
    arrivalTime,
    trainNumber,
    travelClass,
    adults,
    children,
    tripType,
    priceCents: parsedPriceCents,
    currency: 'EUR',
    trainBinding,
    coach,
    seat,
    ticketType: ticketType === 'Eigene Art' ? customTicketType || 'Sondertarif' : ticketType,
    notes,
    operatorName,
  };

  const applyTrainToTicket = (trainId: string) => {
    const tr = trains.find((t) => t.id === trainId);
    if (!tr) return;
    setTrainNumber(tr.trainNumber);
    setOrigin(tr.direction === 'arrival' ? tr.origin : stationConfig.stationName);
    setDestination(tr.destination);
    setDepartureTime(tr.actualDeparture || tr.scheduledDeparture);
    setArrivalTime(tr.actualArrival || tr.scheduledArrival);
    setOperatorName(tr.operator);
  };

  const handleCreateTicket = async (mode: 'print' | 'save') => {
    if (!origin.trim() || !destination.trim()) return;
    setSelling(true);
    setSaleMessage(null);
    try {
      const created = await createTicket({
        origin,
        destination,
        travelDate,
        departureTime,
        arrivalTime,
        trainNumber,
        travelClass,
        adults,
        children,
        tripType,
        priceCents: parsedPriceCents,
        currency: 'EUR',
        trainBinding,
        coach,
        seat,
        ticketType: ticketType === 'Eigene Art' ? customTicketType || 'Sondertarif' : ticketType,
        notes,
        operatorName,
        templateId: activeTemplate.id,
      });

      if (mode === 'print') {
        try {
          if (printMode === 'a4-printer') {
            await printTicketViaA4Printer(created, activeTemplate);
            setSaleMessage(
              `Fahrkarte ${created.ticketNumber} gebucht und im DIN-A4-Druckdialog geöffnet.`
            );
          } else {
            const printerName = await printTicketViaBluetooth(created, activeTemplate);
            setSaleMessage(
              `Fahrkarte ${created.ticketNumber} mit Vorlage „${activeTemplate.name}“ über „${printerName}“ gedruckt.`
            );
          }
        } catch (printErr) {
          const printMsg =
            printErr instanceof Error ? printErr.message : 'Druck abgebrochen.';
          setSaleMessage(
            `Fahrkarte ${created.ticketNumber} gebucht. Druck nicht ausgeführt: ${printMsg}`
          );
        }
      } else {
        setSaleMessage(`Fahrkarte ${created.ticketNumber} erfolgreich gebucht.`);
      }
    } catch (err) {
      setSaleMessage(err instanceof Error ? err.message : 'Verkauf fehlgeschlagen.');
    } finally {
      setSelling(false);
    }
  };

  const handleQuickConnectBluetooth = async () => {
    setSaleMessage(null);
    try {
      const res = await connectBluetoothPrinter();
      setSaleMessage(res.message);
    } catch (err) {
      setSaleMessage(err instanceof Error ? err.message : 'Bluetooth-Verbindung fehlgeschlagen.');
    }
  };

  // Auswertungen
  const todayStr = new Date().toISOString().slice(0, 10);
  const filteredTickets = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return tickets.filter((t) => {
      if (historyStatus !== 'all' && t.status !== historyStatus) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.origin.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        (t.trainNumber || '').toLowerCase().includes(q) ||
        (t.soldByName || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, historySearch, historyStatus]);

  const metrics = useMemo(() => {
    const active = tickets.filter((t) => t.status === 'active');
    const today = active.filter((t) => t.travelDate === todayStr);
    const totalRevenueCents = active.reduce((acc, t) => acc + t.priceCents, 0);
    const todayRevenueCents = today.reduce((acc, t) => acc + t.priceCents, 0);

    const byStaffMap = new Map<string, { name: string; count: number; revenueCents: number }>();
    for (const t of active) {
      const key = t.soldByUid;
      const cur = byStaffMap.get(key) || {
        name: t.soldByName || 'Mitarbeiter',
        count: 0,
        revenueCents: 0,
      };
      cur.count += 1;
      cur.revenueCents += t.priceCents;
      byStaffMap.set(key, cur);
    }

    return {
      totalCount: active.length,
      todayCount: today.length,
      totalRevenueEur: (totalRevenueCents / 100).toFixed(2).replace('.', ','),
      todayRevenueEur: (todayRevenueCents / 100).toFixed(2).replace('.', ','),
      cancelledCount: tickets.filter((t) => t.status !== 'active').length,
      byStaff: Array.from(byStaffMap.values()),
    };
  }, [tickets, todayStr]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* POS Top Bar */}
      <header className="border-b border-slate-200 bg-white px-6 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToStart}
              className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Geräteauswahl
            </button>
            <div>
              <span className="font-display text-base font-bold text-slate-950 dark:text-white">
                Mitarbeiter-PC · {stationConfig.stationName}
              </span>
              <span className="ml-3 hidden text-xs text-slate-500 sm:inline">
                {deviceLabel} · {connectionStatus === 'connected' ? `Netzwerk aktiv (${connectedDevices})` : 'Lokalmodus'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setTab('sell')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'sell'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-red-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Ticket className="h-3.5 w-3.5" />
              Verkauf
            </button>
            <button
              type="button"
              onClick={() => setTab('designer')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'designer'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-red-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              Fahrkartendesigner
            </button>
            <button
              type="button"
              onClick={() => setTab('printers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'printers'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-red-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              Drucker
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'history'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-red-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Verkäufe &amp; Umsatz
            </button>
          </div>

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

      <main className="mx-auto w-full max-w-7xl flex-1 p-6">
        {/* TAB 1: FAHRKARTENVERKAUF */}
        {tab === 'sell' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Verkaufsmaske */}
            <div className="space-y-5 border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div>
                  <h1 className="text-lg font-bold text-slate-950 dark:text-white">
                    Fahrkartenverkauf
                  </h1>
                  <p className="text-xs text-slate-500">
                    Reisedaten eingeben oder direkt aus dem aktuellen Fahrplan übernehmen.
                  </p>
                </div>

                <select
                  value=""
                  onChange={(e) => applyTrainToTicket(e.target.value)}
                  className="border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Verbindung aus Fahrplan wählen...</option>
                  {trains.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.trainNumber} · {t.actualDeparture} → {t.destination}
                    </option>
                  ))}
                </select>
              </div>

              {saleMessage && (
                <div className="border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {saleMessage}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Startbahnhof</label>
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Zielbahnhof</label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium">Reisedatum</label>
                  <input
                    type="date"
                    value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Abfahrt</label>
                  <input
                    type="time"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Ankunft</label>
                  <input
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Zugnummer</label>
                  <input
                    type="text"
                    value={trainNumber}
                    onChange={(e) => setTrainNumber(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium">Reiseklasse</label>
                  <select
                    value={travelClass}
                    onChange={(e) => setTravelClass(e.target.value as '1. Klasse' | '2. Klasse')}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="2. Klasse">2. Klasse</option>
                    <option value="1. Klasse">1. Klasse</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Fahrtart</label>
                  <select
                    value={tripType}
                    onChange={(e) =>
                      setTripType(e.target.value as 'Einfache Fahrt' | 'Hin- und Rückfahrt')
                    }
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="Einfache Fahrt">Einfache Fahrt</option>
                    <option value="Hin- und Rückfahrt">Hin- und Rückfahrt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Erwachsene</label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={adults}
                    onChange={(e) => setAdults(Math.max(0, Number(e.target.value)))}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Kinder</label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={children}
                    onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium">Fahrkartenart / Tarif</label>
                  <select
                    value={ticketType}
                    onChange={(e) => setTicketType(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="Flexpreis">Flexpreis</option>
                    <option value="Sparpreis">Sparpreis</option>
                    <option value="Super Sparpreis">Super Sparpreis</option>
                    <option value="Regio-Ticket">Regio-Ticket</option>
                    <option value="Tagesticket">Tagesticket</option>
                    <option value="Gruppenticket">Gruppenticket</option>
                    <option value="Eigene Art">Eigene Fahrkartenart...</option>
                  </select>
                  {ticketType === 'Eigene Art' && (
                    <input
                      type="text"
                      placeholder="Tarifbezeichnung"
                      value={customTicketType}
                      onChange={(e) => setCustomTicketType(e.target.value)}
                      className="mt-2 w-full border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium">Wagen / Sitzplatz</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Wagen"
                      value={coach}
                      onChange={(e) => setCoach(e.target.value)}
                      className="border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="text"
                      placeholder="Platz"
                      value={seat}
                      onChange={(e) => setSeat(e.target.value)}
                      className="border border-slate-300 px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium">Eigener Preis (EUR)</label>
                  <input
                    type="text"
                    value={priceEur}
                    onChange={(e) => setPriceEur(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-3 py-2 font-mono text-base font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Betreiber</label>
                  <select
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {stationConfig.operators.map((op) => (
                      <option key={op.id} value={op.name}>
                        {op.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Hinweise (optional)</label>
                  <input
                    type="text"
                    placeholder="z.B. City-Ticket inklusive"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={trainBinding}
                    onChange={(e) => setTrainBinding(e.target.checked)}
                  />
                  Zugbindung aktiv
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selling}
                    onClick={() => void handleCreateTicket('save')}
                    className="border border-slate-300 px-3.5 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Nur Buchen
                  </button>
                  <button
                    type="button"
                    disabled={selling}
                    onClick={() => void handleCreateTicket('print')}
                    className="inline-flex items-center gap-2 bg-red-600 px-5 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Printer className="h-4 w-4" />
                    {selling
                      ? 'Druckt...'
                      : printMode === 'a4-printer'
                        ? 'Verkaufen & A4 drucken'
                        : 'Verkaufen & Bluetooth drucken'}
                  </button>
                </div>
              </div>
            </div>

            {/* Live-Vorschau & Bluetooth-Status */}
            <div className="space-y-4 border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                  Live-Druckvorschau
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-500">Ticketvorlage</label>
                    <select
                      value={activeTemplate.id}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      className="mt-0.5 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {availableTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">Drucker</label>
                    <select
                      value={printMode}
                      onChange={(e) => setSavedPrintMode(e.target.value as PrintMode)}
                      className="mt-0.5 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="a4-printer">Normaler Drucker (DIN A4)</option>
                      <option value="bluetooth">
                        Bluetooth-Drucker{btState.connected ? ` (${btState.deviceName})` : ''}
                      </option>
                    </select>
                    {printMode === 'bluetooth' && !btState.connected && (
                      <button
                        type="button"
                        onClick={() => void handleQuickConnectBluetooth()}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Bluetooth className="h-3 w-3" />
                        Bluetooth-Drucker verbinden
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-center overflow-auto bg-slate-100 p-4 dark:bg-slate-950">
                <TicketPreviewCanvas
                  template={activeTemplate}
                  ticket={liveDraftTicket}
                  scale={activeTemplate.widthMm > 120 ? 0.68 : 1.05}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: FAHRKARTENDESIGNER */}
        {tab === 'designer' && <TicketDesigner />}

        {/* TAB 3: DRUCKERVERWALTUNG */}
        {tab === 'printers' && <PrinterManager />}

        {/* TAB 4: VERKAUFSHISTORIE & UMSATZ */}
        {tab === 'history' && (
          <div className="space-y-6">
            {saleMessage && (
              <div className="border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                {saleMessage}
              </div>
            )}
            {/* Tages- & Umsatzübersicht */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Heutige Tickets</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                  {metrics.todayCount}
                </p>
              </div>
              <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Tagesumsatz</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {metrics.todayRevenueEur} EUR
                </p>
              </div>
              <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Gesamtumsatz (Aktiv)</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                  {metrics.totalRevenueEur} EUR
                </p>
              </div>
              <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Stornierungen</p>
                <p className="mt-1 font-mono text-2xl font-bold text-red-600 tabular-nums">
                  {metrics.cancelledCount}
                </p>
              </div>
            </div>

            {/* Mitarbeiterübersicht */}
            {metrics.byStaff.length > 0 && (
              <div className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <BarChart3 className="h-4 w-4 text-red-600" />
                  <h3 className="text-sm font-bold">Mitarbeiterübersicht</h3>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {metrics.byStaff.map((s) => (
                    <div
                      key={s.name}
                      className="flex items-center justify-between border border-slate-200 px-4 py-2.5 text-sm dark:border-slate-800"
                    >
                      <span className="font-medium">{s.name}</span>
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {s.count} Tickets · {(s.revenueCents / 100).toFixed(2).replace('.', ',')} EUR
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Filterleiste */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <input
                type="search"
                placeholder="Ticketnummer, Strecke, Zug suchen..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-72 border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={historyStatus}
                onChange={(e) =>
                  setHistoryStatus(e.target.value as 'all' | 'active' | 'cancelled' | 'refunded')
                }
                className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="all">Alle Status</option>
                <option value="active">Gültig</option>
                <option value="cancelled">Storniert</option>
                <option value="refunded">Erstattet</option>
              </select>
            </div>

            {/* Verkaufshistorie Tabelle */}
            <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Ticketnummer</th>
                    <th className="px-4 py-3 font-semibold">Strecke &amp; Datum</th>
                    <th className="px-4 py-3 font-semibold">Zug / Tarif</th>
                    <th className="px-4 py-3 font-semibold">Preis</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTickets.map((t) => {
                    return (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono text-xs font-bold">
                          {t.ticketNumber}
                          {t.reprintCount > 0 && (
                            <span className="block font-sans font-normal text-slate-500">
                              Nachdrucke: {t.reprintCount}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">
                            {t.origin} → {t.destination}
                          </div>
                          <div className="text-xs text-slate-500">
                            {t.travelDate} · {t.departureTime} Uhr · {t.soldByName}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-mono font-semibold">{t.trainNumber || 'Frei'}</span>
                          <span className="block text-slate-500">
                            {t.travelClass} · {t.ticketType}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold tabular-nums">
                          {(t.priceCents / 100).toFixed(2).replace('.', ',')} EUR
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {t.status === 'active' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">Gültig</span>
                          ) : (
                            <span className="text-red-600">Storniert</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void (async () => {
                                  try {
                                    const tpl =
                                      availableTemplates.find((x) => x.id === t.templateId) ||
                                      activeTemplate;
                                    if (printMode === 'a4-printer') {
                                      await printTicketViaA4Printer(t, tpl);
                                      await reprintTicket(t);
                                      setSaleMessage(
                                        `Fahrkarte ${t.ticketNumber} im DIN-A4-Druckdialog geöffnet.`
                                      );
                                    } else {
                                      await printTicketViaBluetooth(t, tpl);
                                      await reprintTicket(t);
                                      setSaleMessage(
                                        `Fahrkarte ${t.ticketNumber} mit Vorlage „${tpl.name}“ erneut per Bluetooth gedruckt.`
                                      );
                                    }
                                  } catch (err) {
                                    setSaleMessage(
                                      err instanceof Error
                                        ? err.message
                                        : 'Nachdruck fehlgeschlagen.'
                                    );
                                  }
                                })();
                              }}
                              title={
                                printMode === 'a4-printer'
                                  ? 'Auf DIN A4 erneut drucken'
                                  : 'Über Bluetooth erneut drucken'
                              }
                              className="inline-flex items-center gap-1 border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Drucken
                            </button>
                            {t.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => void cancelTicket(t, 'cancelled')}
                                title="Ticket stornieren"
                                className="inline-flex items-center gap-1 border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Storno
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTickets.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        Keine Fahrkarten im gewählten Filter vorhanden.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
