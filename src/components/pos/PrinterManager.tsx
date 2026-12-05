import { useEffect, useMemo, useState } from 'react';
import { Bluetooth, CheckCircle2, ExternalLink, Printer, Unplug } from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import {
  checkWebBluetoothSupport,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothConnectionState,
  printTicketViaBluetooth,
  subscribeBluetoothState,
  type BluetoothConnectionState,
} from '../../lib/printService';
import { buildDefaultTicketTemplates } from '../../lib/seedData';
import type { TicketSale, TicketTemplate } from '../../types/station';

export function PrinterManager() {
  const { authUser, printers, ticketTemplates, savePrinter } = useStation();
  const initialBtSupport = checkWebBluetoothSupport();
  const [btRuntimeBlocked, setBtRuntimeBlocked] = useState(false);
  const [btState, setBtState] = useState<BluetoothConnectionState>(() =>
    getBluetoothConnectionState()
  );
  const [selectedTestTplId, setSelectedTestTplId] = useState<string>('');
  const [busy, setBusy] = useState<'connect' | 'test' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return subscribeBluetoothState(setBtState);
  }, []);

  const fallbackTemplates = useMemo(
    () => buildDefaultTicketTemplates(authUser?.uid || 'sys') as TicketTemplate[],
    [authUser?.uid]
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

  const handleConnect = async () => {
    setBusy('connect');
    setFeedback(null);
    try {
      const res = await connectBluetoothPrinter();
      setFeedback(res.message);

      if (authUser) {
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
          // Optional DB persistence should not block pairing
        }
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

  const handleTestPrint = async () => {
    setBusy('test');
    setFeedback(null);
    try {
      const testTicket: TicketSale = {
        id: 'test_print',
        ticketNumber: 'BT-TEST-2026',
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
        soldByUid: authUser?.uid || 'sys',
      };

      const deviceName = await printTicketViaBluetooth(testTicket, activeTestTemplate);
      setFeedback(
        `Testdruck mit Vorlage „${activeTestTemplate.name}“ erfolgreich an „${deviceName}“ gesendet.`
      );

      if (authUser && lastSavedPrinter) {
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
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">Bluetooth-Drucker</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Verbinden Sie Ihren Bluetooth-Thermodrucker direkt per Web Bluetooth. Gedruckt wird exakt
          im Layout der gewählten Ticketvorlage inklusive Logo, Bildern und QR-Code.
        </p>
      </div>

      {!btSupport.supported && (
        <div className="border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex-1 text-xs leading-relaxed">{btSupport.reason}</p>
            {btSupport.blockedByPolicy && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                In neuem Tab öffnen
              </a>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div className="border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {feedback}
        </div>
      )}

      <div className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center border ${
                btState.connected
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Bluetooth className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Verbindungsstatus
              </p>
              {btState.connected ? (
                <div className="mt-0.5 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="text-base font-bold text-slate-950 dark:text-white">
                    Verbunden: {btState.deviceName}
                  </span>
                </div>
              ) : (
                <p className="mt-0.5 text-base font-bold text-slate-950 dark:text-white">
                  Kein Bluetooth-Drucker verbunden
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {btState.connected
                  ? btState.writable
                    ? 'ESC/POS-Grafikdruck aktiv · Druckt exaktes Ticket-Design inkl. Logo & QR'
                    : 'Gerät verbunden · ESC/POS-Service wird beim Drucken geprüft'
                  : lastSavedPrinter?.bluetoothDeviceName
                    ? `Zuletzt verbundenes Gerät: ${lastSavedPrinter.bluetoothDeviceName}`
                    : 'Schalten Sie den Drucker ein und klicken Sie auf „Bluetooth-Drucker verbinden“.'}
              </p>
            </div>
          </div>
        </div>

        {btState.connected && (
          <div className="mt-4">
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
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {!btState.connected ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleConnect()}
              className="inline-flex items-center gap-2 bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Bluetooth className="h-4 w-4" />
              {busy === 'connect' ? 'Verbindet...' : 'Bluetooth-Drucker verbinden'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleTestPrint()}
                className="inline-flex items-center gap-2 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-700"
              >
                <Printer className="h-4 w-4" />
                {busy === 'test' ? 'Druckt Vorlage...' : 'Testdruck senden'}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-2 border border-slate-300 px-4 py-2.5 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Bluetooth className="h-4 w-4" />
                Anderen Drucker verbinden
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-2 border border-slate-300 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/30"
              >
                <Unplug className="h-4 w-4" />
                Trennen
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
