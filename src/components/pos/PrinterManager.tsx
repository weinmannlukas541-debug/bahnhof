import { useEffect, useMemo, useState } from 'react';
import { Bluetooth, CheckCircle2, ExternalLink, FileText, Printer, Unplug } from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import {
  checkWebBluetoothSupport,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothConnectionState,
  getSavedA4Orientation,
  getSavedPrintMode,
  printTicketViaA4Printer,
  printTicketViaBluetooth,
  setSavedA4Orientation,
  setSavedPrintMode,
  subscribeBluetoothState,
  subscribePrintMode,
  type A4Orientation,
  type BluetoothConnectionState,
  type PrintMode,
} from '../../lib/printService';
import { buildDefaultTicketTemplates } from '../../lib/seedData';
import type { TicketSale, TicketTemplate } from '../../types/station';

export function PrinterManager() {
  const { printers, ticketTemplates, savePrinter } = useStation();
  const initialBtSupport = checkWebBluetoothSupport();
  const [btRuntimeBlocked, setBtRuntimeBlocked] = useState(false);
  const [btState, setBtState] = useState<BluetoothConnectionState>(() =>
    getBluetoothConnectionState()
  );
  const [printMode, setPrintMode] = useState<PrintMode>(() => getSavedPrintMode());
  const [a4Orientation, setA4Orientation] = useState<A4Orientation>(() => getSavedA4Orientation());
  const [selectedTestTplId, setSelectedTestTplId] = useState<string>('');
  const [busy, setBusy] = useState<'connect' | 'test-bt' | 'test-a4' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const unsubBt = subscribeBluetoothState(setBtState);
    const unsubMode = subscribePrintMode(setPrintMode);
    return () => {
      unsubBt();
      unsubMode();
    };
  }, []);

  const fallbackTemplates = useMemo(
    () => buildDefaultTicketTemplates('local') as TicketTemplate[],
    []
  );
  const availableTemplates = ticketTemplates.length > 0 ? ticketTemplates : fallbackTemplates;
  const activeTestTemplate =
    availableTemplates.find((t) => t.id === selectedTestTplId) ||
    availableTemplates.find((t) => t.isDefault) ||
    availableTemplates[0];

  const btSupport = btRuntimeBlocked
    ? {
        supported: false,
        blockedByPolicy: true,
        reason:
          'Web Bluetooth ist in dieser eingebetteten Vorschau durch den Browser blockiert. Öffnen Sie Station OS in einem eigenen Tab, um den Bluetooth-Drucker zu verbinden.',
      }
    : initialBtSupport;

  const lastSavedPrinter = printers[0];

  const selectMode = (mode: PrintMode) => {
    setSavedPrintMode(mode);
    setFeedback(
      mode === 'a4-printer'
        ? 'Standarddrucker auf „Normaler Drucker (DIN A4)“ eingestellt.'
        : 'Standarddrucker auf „Bluetooth-Thermodrucker“ eingestellt.'
    );
  };

  const handleOrientationChange = (next: A4Orientation) => {
    setA4Orientation(next);
    setSavedA4Orientation(next);
  };

  const buildTestTicket = (): TicketSale => ({
    id: 'test_print',
    ticketNumber: 'TEST-2026-0001',
    origin: 'Stuttgart Hbf',
    destination: 'München Hbf',
    travelDate: new Date().toISOString().slice(0, 10),
    departureTime: '14:32',
    arrivalTime: '16:45',
    trainNumber: 'ICE 597',
    travelClass: '2. Klasse',
    adults: 1,
    children: 0,
    tripType: 'Einfache Fahrt',
    priceCents: 4990,
    currency: 'EUR',
    trainBinding: true,
    coach: '24',
    seat: '62 (Fenster)',
    ticketType: 'Sparpreis',
    operatorName: 'DB Fernverkehr AG',
    templateId: activeTestTemplate.id,
    status: 'active',
    reprintCount: 0,
    soldByUid: 'local',
  });

  const handleConnect = async () => {
    setBusy('connect');
    setFeedback(null);
    try {
      const res = await connectBluetoothPrinter();
      setSavedPrintMode('bluetooth');
      setFeedback(res.message);

      try {
        await savePrinter({
          id: lastSavedPrinter?.id || 'printer_bt_default',
          name: res.deviceName,
          connectionType: 'bluetooth',
          paperFormat: 'thermal-80mm',
          dpi: 203,
          quality: 'standard',
          isDefault: true,
          bluetoothDeviceName: res.deviceName,
        });
      } catch {
        // Optional persistence should not block pairing
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bluetooth-Verbindung fehlgeschlagen.';
      if (
        msg.toLowerCase().includes('permissions policy') ||
        msg.toLowerCase().includes('blockiert')
      ) {
        setBtRuntimeBlocked(true);
      }
      setFeedback(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = () => {
    disconnectBluetoothPrinter();
    setFeedback('Bluetooth-Drucker getrennt.');
  };

  const handleTestA4Print = async () => {
    setBusy('test-a4');
    setFeedback(null);
    try {
      await printTicketViaA4Printer(buildTestTicket(), activeTestTemplate, a4Orientation);
      setFeedback(
        `A4-Druckdialog für Vorlage „${activeTestTemplate.name}“ (${
          a4Orientation === 'landscape' ? 'Querformat' : 'Hochformat'
        }) geöffnet.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'A4-Testdruck fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleTestBtPrint = async () => {
    setBusy('test-bt');
    setFeedback(null);
    try {
      const deviceName = await printTicketViaBluetooth(buildTestTicket(), activeTestTemplate);
      setFeedback(
        `Testdruck mit Vorlage „${activeTestTemplate.name}“ erfolgreich an „${deviceName}“ gesendet.`
      );

      if (lastSavedPrinter) {
        try {
          await savePrinter({
            ...lastSavedPrinter,
            lastTestedAt: new Date().toISOString(),
          });
        } catch {
          // Ignore optional timestamp update failure
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Testdruck fehlgeschlagen.';
      if (
        msg.toLowerCase().includes('permissions policy') ||
        msg.toLowerCase().includes('blockiert')
      ) {
        setBtRuntimeBlocked(true);
      }
      setFeedback(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">Druckerauswahl</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Wählen Sie für diesen Arbeitsplatz einen normalen Drucker (DIN A4 über den
          Systemdruckdialog) oder einen Bluetooth-Thermodrucker. Beide drucken exakt Ihre
          gestaltete Fahrkartenvorlage inklusive Logo, Bildern und QR-Code.
        </p>
      </div>

      {feedback && (
        <div className="border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {feedback}
        </div>
      )}

      {/* Gemeinsame Testvorlage */}
      <div className="border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
          Vorlage für Testdruck
        </label>
        <select
          value={activeTestTemplate.id}
          onChange={(e) => setSelectedTestTplId(e.target.value)}
          className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          {availableTemplates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {tpl.name} ({tpl.widthMm}×{tpl.heightMm} mm)
            </option>
          ))}
        </select>
      </div>

      {/* Zwei klare Druckoptionen */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Option 1: Normaler Drucker (DIN A4) */}
        <div
          className={`flex flex-col justify-between border bg-white p-6 transition dark:bg-slate-900 ${
            printMode === 'a4-printer'
              ? 'border-red-600 ring-1 ring-red-600'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <FileText className="h-5 w-5" />
              </div>
              {printMode === 'a4-printer' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Aktiv
                </span>
              )}
            </div>

            <h3 className="mt-4 text-base font-bold text-slate-950 dark:text-white">
              Normaler Drucker (DIN A4)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Öffnet den normalen Druckdialog Ihres Systems. Dort wählen Sie jeden installierten
              WLAN-, USB- oder Bürodrucker (oder „Als PDF speichern“).
            </p>

            <div className="mt-4">
              <label className="block text-[11px] font-medium text-slate-500">
                Ausrichtung auf DIN A4
              </label>
              <select
                value={a4Orientation}
                onChange={(e) => handleOrientationChange(e.target.value as A4Orientation)}
                className="mt-1 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="portrait">DIN A4 Hochformat (210×297 mm)</option>
                <option value="landscape">DIN A4 Querformat (297×210 mm)</option>
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {printMode !== 'a4-printer' && (
              <button
                type="button"
                onClick={() => selectMode('a4-printer')}
                className="bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
              >
                Auswählen
              </button>
            )}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleTestA4Print()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${
                printMode === 'a4-printer'
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              {busy === 'test-a4' ? 'Öffnet...' : 'A4 Testdruck'}
            </button>
          </div>
        </div>

        {/* Option 2: Bluetooth-Thermodrucker */}
        <div
          className={`flex flex-col justify-between border bg-white p-6 transition dark:bg-slate-900 ${
            printMode === 'bluetooth'
              ? 'border-red-600 ring-1 ring-red-600'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div
                className={`flex h-11 w-11 items-center justify-center border ${
                  btState.connected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Bluetooth className="h-5 w-5" />
              </div>
              {printMode === 'bluetooth' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Aktiv
                </span>
              )}
            </div>

            <h3 className="mt-4 text-base font-bold text-slate-950 dark:text-white">
              Bluetooth-Thermodrucker
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {btState.connected
                ? `Verbunden mit „${btState.deviceName}“ · Druckt direkt per ESC/POS.`
                : lastSavedPrinter?.bluetoothDeviceName
                  ? `Nicht verbunden · Zuletzt: ${lastSavedPrinter.bluetoothDeviceName}`
                  : 'Verbinden Sie einen mobilen Thermodrucker direkt per Web Bluetooth.'}
            </p>

            {!btSupport.supported && (
              <div className="mt-3 border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <p>{btSupport.reason}</p>
                {btSupport.blockedByPolicy && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 font-semibold underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    In neuem Tab öffnen
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {printMode !== 'bluetooth' && (
              <button
                type="button"
                onClick={() => selectMode('bluetooth')}
                className="bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
              >
                Auswählen
              </button>
            )}
            {!btState.connected ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-1.5 border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Bluetooth className="h-3.5 w-3.5" />
                {busy === 'connect' ? 'Verbindet...' : 'Verbinden'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleTestBtPrint()}
                  className="inline-flex items-center gap-1.5 bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {busy === 'test-bt' ? 'Druckt...' : 'Testdruck'}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1 border border-slate-300 px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Trennen
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
