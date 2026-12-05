import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import {
  audioEngine,
  GONG_STYLE_OPTIONS,
  VOICE_PRESET_OPTIONS,
} from '../../lib/audioEngine';
import { OperatorLogo } from '../OperatorLogo';
import type {
  DisplayBoard,
  DisplayFontSize,
  DisplayMode,
  DisplayTheme,
  GongStyle,
  LineStop,
  OperatorConfig,
  RailwayLine,
  StationConfig,
  TrainTypeConfig,
  UserRole,
  VoicePresetId,
} from '../../types/station';

// ---------------- LINIENVERWALTUNG ----------------
export function LinesAdminPanel() {
  const { lines, stationConfig, saveLine, deleteLine } = useStation();
  const [editing, setEditing] = useState<Omit<RailwayLine, 'createdAt' | 'updatedAt'> | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const startNewLine = () => {
    setEditing({
      id: `line_${Date.now()}`,
      code: '',
      name: '',
      trainType: stationConfig.trainTypes[0]?.code || 'RE',
      operator: stationConfig.operators[0]?.name || 'DB Regio',
      color: '#0284C7',
      textColor: '#FFFFFF',
      stops: [
        { id: `st_${Date.now()}_1`, stationName: stationConfig.stationName, offsetMinutes: 0, platform: '1' },
      ],
      active: true,
    });
    setFeedback(null);
  };

  const addStop = () => {
    if (!editing) return;
    const lastOffset = editing.stops[editing.stops.length - 1]?.offsetMinutes ?? 0;
    const newStop: LineStop = {
      id: `st_${Date.now()}_${editing.stops.length}`,
      stationName: '',
      offsetMinutes: lastOffset + 15,
      platform: '1',
    };
    setEditing({ ...editing, stops: [...editing.stops, newStop] });
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    if (!editing) return;
    const target = index + delta;
    if (target < 0 || target >= editing.stops.length) return;
    const copy = [...editing.stops];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setEditing({ ...editing, stops: copy });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.code.trim() || !editing.name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveLine({
        ...editing,
        stops: editing.stops.filter((s) => s.stationName.trim().length > 0),
      });
      setFeedback(`Linie „${editing.code}“ gespeichert.`);
      setEditing(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Fehler beim Speichern.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">Linienverwaltung</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Definieren Sie eigene Linien mit Linienfarbe, Betreiber und beliebig sortierbaren Zwischenhalten.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewLine}
          className="inline-flex items-center gap-2 bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          <Plus className="h-4 w-4" />
          Neue Linie anlegen
        </button>
      </div>

      {feedback && (
        <div className="border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {feedback}
        </div>
      )}

      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-950 dark:text-white">
              {editing.code ? `Linie ${editing.code} bearbeiten` : 'Neue Linie erstellen'}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Abbrechen
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Liniennummer / Kürzel
              </label>
              <input
                type="text"
                required
                placeholder="z.B. RE 1 oder ICE 597"
                value={editing.code}
                onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Streckenname
              </label>
              <input
                type="text"
                required
                placeholder="z.B. Rems-Murr-Express"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Zugtyp
              </label>
              <select
                value={editing.trainType}
                onChange={(e) => setEditing({ ...editing, trainType: e.target.value })}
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
                value={editing.operator}
                onChange={(e) => setEditing({ ...editing, operator: e.target.value })}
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
                Linienfarbe (Hintergrund)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={editing.color}
                  onChange={(e) => setEditing({ ...editing, color: e.target.value })}
                  className="h-9 w-12 cursor-pointer border border-slate-300 bg-white p-0.5 dark:border-slate-700"
                />
                <input
                  type="text"
                  value={editing.color}
                  onChange={(e) => setEditing({ ...editing, color: e.target.value })}
                  className="w-full border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Textfarbe &amp; Status
              </label>
              <div className="mt-1 flex items-center gap-3">
                <input
                  type="color"
                  value={editing.textColor}
                  onChange={(e) => setEditing({ ...editing, textColor: e.target.value })}
                  className="h-9 w-12 cursor-pointer border border-slate-300 bg-white p-0.5 dark:border-slate-700"
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={editing.active}
                    onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                  />
                  Linie aktiv
                </label>
              </div>
            </div>
          </div>

          {/* Haltestellen-Editor */}
          <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Streckenverlauf / Haltestellen ({editing.stops.length})
              </h4>
              <button
                type="button"
                onClick={addStop}
                className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Haltestelle hinzufügen
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {editing.stops.map((stop, idx) => (
                <div
                  key={stop.id}
                  className="grid grid-cols-12 items-center gap-2 border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950"
                >
                  <span className="col-span-1 text-center font-mono text-xs text-slate-500 tabular-nums">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    placeholder="Bahnhofsname"
                    value={stop.stationName}
                    onChange={(e) => {
                      const next = [...editing.stops];
                      next[idx] = { ...stop, stationName: e.target.value };
                      setEditing({ ...editing, stops: next });
                    }}
                    className="col-span-5 border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="number"
                    placeholder="Min"
                    title="Fahrtzeit-Offset in Minuten"
                    value={stop.offsetMinutes}
                    onChange={(e) => {
                      const next = [...editing.stops];
                      next[idx] = { ...stop, offsetMinutes: Number(e.target.value) };
                      setEditing({ ...editing, stops: next });
                    }}
                    className="col-span-2 border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="Gleis"
                    value={stop.platform}
                    onChange={(e) => {
                      const next = [...editing.stops];
                      next[idx] = { ...stop, platform: e.target.value };
                      setEditing({ ...editing, stops: next });
                    }}
                    className="col-span-2 border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => moveStop(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                      title="Nach oben"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStop(idx, 1)}
                      disabled={idx === editing.stops.length - 1}
                      className="p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                      title="Nach unten"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          stops: editing.stops.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      title="Entfernen"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Speichert...' : 'Linie speichern'}
            </button>
          </div>
        </form>
      )}

      {/* Linienliste */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {lines.map((line) => (
          <div
            key={line.id}
            className="flex flex-col justify-between border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="px-2.5 py-1 font-mono text-sm font-bold"
                    style={{ backgroundColor: line.color, color: line.textColor }}
                  >
                    {line.code}
                  </span>
                  <div>
                    <h3 className="font-bold text-slate-950 dark:text-white">{line.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {line.trainType} · {line.operator} · {line.active ? 'Aktiv' : 'Inaktiv'}
                    </p>
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {line.stops.map((s) => `${s.stationName} (Gl. ${s.platform})`).join(' → ')}
              </p>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditing({ ...line })}
                className="border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Bearbeiten
              </button>
              <button
                type="button"
                onClick={() => void deleteLine(line.id)}
                className="border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/30"
              >
                Löschen
              </button>
            </div>
          </div>
        ))}
        {lines.length === 0 && (
          <div className="col-span-full border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            Noch keine Linien angelegt. Erstellen Sie eine Linie oder laden Sie Beispieldaten unter Einstellungen.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- ANZEIGETAFELN ----------------
export function DisplaysAdminPanel() {
  const { displays, saveDisplay, deleteDisplay } = useStation();
  const [editing, setEditing] = useState<Omit<DisplayBoard, 'updatedAt'> | null>(null);
  const [saving, setSaving] = useState(false);

  const startNew = () => {
    setEditing({
      id: `display_${Date.now()}`,
      name: '',
      mode: 'both',
      autoSwitchSeconds: 18,
      theme: 'db-classic',
      fontSize: 'md',
      platformFilter: '',
      maxRows: 10,
      audioEnabled: true,
      volume: 85,
      showClock: true,
      tickerText: '',
      active: true,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    try {
      await saveDisplay(editing);
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const getBoardUrl = (id: string) => {
    const u = new URL(window.location.href);
    u.searchParams.set('mode', 'display');
    u.searchParams.set('displayId', id);
    return u.toString();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Bahnhofsinformationstafeln verwalten
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Konfigurieren Sie mehrere unabhängige Anzeigegeräte für Empfangshalle, Bahnsteige oder Passagen.
          </p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex items-center gap-2 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          <Plus className="h-4 w-4" />
          Neue Tafel anlegen
        </button>
      </div>

      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Bezeichnung der Tafel
              </label>
              <input
                type="text"
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="z.B. Bahnsteig 2/3 Mitte"
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Anzeigemodus
              </label>
              <select
                value={editing.mode}
                onChange={(e) => setEditing({ ...editing, mode: e.target.value as DisplayMode })}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="both">Automatischer Wechsel (Abfahrt &amp; Ankunft)</option>
                <option value="departure">Nur Abfahrtstafel</option>
                <option value="arrival">Nur Ankunftstafel</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Anzeigedesign
              </label>
              <select
                value={editing.theme}
                onChange={(e) => setEditing({ ...editing, theme: e.target.value as DisplayTheme })}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="db-classic">DB Klassik (Tiefblau / Gelb-Weiß)</option>
                <option value="db-dark-slate">Modern Anthrazit / Bernstein</option>
                <option value="split-flap-retro">Fallblatt-Optik (Schwarz / Gelb)</option>
                <option value="high-contrast">Hochkontrast Barrierefrei</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Schriftgröße
              </label>
              <select
                value={editing.fontSize}
                onChange={(e) => setEditing({ ...editing, fontSize: e.target.value as DisplayFontSize })}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="sm">Kompakt (Klein)</option>
                <option value="md">Standard (Mittel)</option>
                <option value="lg">Groß (Bahnsteig)</option>
                <option value="xl">Extra Groß (Halle)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Gleisfilter (leer = alle Gleise)
              </label>
              <input
                type="text"
                value={editing.platformFilter || ''}
                onChange={(e) => setEditing({ ...editing, platformFilter: e.target.value })}
                placeholder="z.B. 4"
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Wechselintervall (Sek.) &amp; Max. Zeilen
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={editing.autoSwitchSeconds}
                  onChange={(e) =>
                    setEditing({ ...editing, autoSwitchSeconds: Number(e.target.value) })
                  }
                  className="border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  min={4}
                  max={24}
                  value={editing.maxRows}
                  onChange={(e) => setEditing({ ...editing, maxRows: Number(e.target.value) })}
                  className="border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Lauftext / Hinweiszeile
              </label>
              <input
                type="text"
                value={editing.tickerText || ''}
                onChange={(e) => setEditing({ ...editing, tickerText: e.target.value })}
                placeholder="z.B. Bitte beachten Sie die Wagenreihung..."
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Lautstärke ({editing.volume}%)
              </label>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={editing.volume}
                  onChange={(e) => setEditing({ ...editing, volume: Number(e.target.value) })}
                  className="w-full"
                />
                <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={editing.audioEnabled}
                    onChange={(e) => setEditing({ ...editing, audioEnabled: e.target.checked })}
                  />
                  Audio
                </label>
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-slate-900 px-5 py-2 text-sm font-semibold text-white dark:bg-red-600"
            >
              {saving ? 'Speichert...' : 'Tafel speichern'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {displays.map((d) => (
          <div
            key={d.id}
            className="border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-bold text-slate-950 dark:text-white">{d.name}</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Modus: {d.mode} · Design: {d.theme} · Schrift: {d.fontSize.toUpperCase()} ·{' '}
                  {d.platformFilter ? `Gleis ${d.platformFilter}` : 'Alle Gleise'}
                </p>
              </div>
              <a
                href={getBoardUrl(d.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-red-600"
              >
                Öffnen
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditing({ ...d })}
                className="border border-slate-300 px-3 py-1 text-xs font-medium dark:border-slate-700"
              >
                Konfigurieren
              </button>
              <button
                type="button"
                onClick={() => void deleteDisplay(d.id)}
                className="border border-red-200 px-3 py-1 text-xs font-medium text-red-600 dark:border-red-900/50"
              >
                Löschen
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- BENUTZER & RECHTE ----------------
export function UsersAdminPanel() {
  const { users, roleGrants, upsertRoleGrant, deleteRoleGrant, updateUserAccount } = useStation();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [terminalName, setTerminalName] = useState('Schalter 1');
  const [saving, setSaving] = useState(false);

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    try {
      await upsertRoleGrant({ email, role, terminalName });
      setEmail('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">Benutzer &amp; Rechte</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Verwalten Sie Mitarbeiter- und Administratorrollen sowie Vorab-Freigaben per E-Mail-Konto.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleGrant(e)}
        className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
          Neues Konto vorab autorisieren
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            type="email"
            required
            placeholder="mitarbeiter@beispiel.de"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="staff">Mitarbeiter (Fahrkartenverkauf)</option>
            <option value="admin">Administrator (Vollzugriff)</option>
            <option value="display">Anzeigegerät (Nur Lesen)</option>
          </select>
          <input
            type="text"
            placeholder="Schalter / Arbeitsplatz"
            value={terminalName}
            onChange={(e) => setTerminalName(e.target.value)}
            className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="submit"
            disabled={saving}
            className="bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-red-600"
          >
            Freigabe speichern
          </button>
        </div>
      </form>

      {roleGrants.length > 0 && (
        <div className="border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3 text-sm font-bold dark:border-slate-800">
            Vorab-Freigaben ({roleGrants.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {roleGrants.map((g) => (
              <div key={g.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <span className="font-medium">{g.email}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-400">
                    Rolle: {g.role} {g.terminalName ? `(${g.terminalName})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteRoleGrant(g.id)}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Entfernen
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">E-Mail</th>
              <th className="px-4 py-3 font-semibold">Arbeitsplatz</th>
              <th className="px-4 py-3 font-semibold">Rolle</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u) => (
              <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3 font-medium">{u.displayName}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{u.email}</td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    defaultValue={u.terminalName || ''}
                    onBlur={(e) => {
                      if (e.target.value !== (u.terminalName || '')) {
                        void updateUserAccount(u.uid, {
                          role: u.role,
                          active: u.active,
                          displayName: u.displayName,
                          terminalName: e.target.value,
                        });
                      }
                    }}
                    className="w-40 border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </td>
                <td className="px-4 py-3">
                  <select
                    value={u.role}
                    onChange={(e) =>
                      void updateUserAccount(u.uid, {
                        role: e.target.value as UserRole,
                        active: u.active,
                        displayName: u.displayName,
                        terminalName: u.terminalName,
                      })
                    }
                    className="border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="admin">Administrator</option>
                    <option value="staff">Mitarbeiter</option>
                    <option value="display">Anzeigegerät</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      void updateUserAccount(u.uid, {
                        role: u.role,
                        active: !u.active,
                        displayName: u.displayName,
                        terminalName: u.terminalName,
                      })
                    }
                    className={`px-2.5 py-1 text-xs font-semibold ${
                      u.active
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                    }`}
                  >
                    {u.active ? 'Aktiv' : 'Gesperrt'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- EINSTELLUNGEN, IMPORT & DATENSICHERUNG ----------------
export function SettingsAdminPanel() {
  const {
    stationConfig,
    saveStationConfig,
    loadSampleData,
    exportBackupJson,
    importScheduleJson,
  } = useStation();

  const [form, setForm] = useState<StationConfig>(stationConfig);
  const [newOpName, setNewOpName] = useState('');
  const [newOpShort, setNewOpShort] = useState('');
  const [newOpColor, setNewOpColor] = useState('#0284C7');
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeLabel, setNewTypeLabel] = useState('');
  const [importJson, setImportJson] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(stationConfig);
  }, [stationConfig]);

  const handleTestVoice = () => {
    audioEngine.enqueueAnnouncement({
      eventId: `voice_test_${Date.now()}`,
      messageText: `Meine Damen und Herren, dies ist ein Stimmtest am Bahnhof ${form.stationName}. Der ICE 597 nach München Hauptbahnhof fährt heute planmäßig von Gleis 4.`,
      playGong: form.announcementDefaults.chimeEnabled,
      gongStyle: form.announcementDefaults.gongStyle || 'db-3tone',
      voiceId: form.announcementDefaults.voiceId || 'db-heike',
      customStyle: form.announcementDefaults.customVoiceStyle,
      hallReverb: form.announcementDefaults.hallReverb ?? true,
      volume: form.announcementDefaults.defaultVolume,
      pitch: form.announcementDefaults.voicePitch,
      rate: form.announcementDefaults.voiceRate,
      skipDedupe: true,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      await saveStationConfig(form);
      setStatusMsg('Bahnhofseinstellungen wurden gespeichert und auf alle Geräte übertragen.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Fehler beim Speichern.');
    } finally {
      setBusy(false);
    }
  };

  const addOperator = () => {
    if (!newOpName.trim() || !newOpShort.trim()) return;
    const op: OperatorConfig = {
      id: `op_${Date.now()}`,
      name: newOpName.trim(),
      shortName: newOpShort.trim(),
      color: newOpColor,
      logoSvgType: 'custom',
    };
    setForm({ ...form, operators: [...form.operators, op] });
    setNewOpName('');
    setNewOpShort('');
  };

  const addTrainType = () => {
    if (!newTypeCode.trim() || !newTypeLabel.trim()) return;
    const tt: TrainTypeConfig = {
      code: newTypeCode.trim().toUpperCase(),
      label: newTypeLabel.trim(),
      defaultColor: '#334155',
    };
    setForm({ ...form, trainTypes: [...form.trainTypes, tt] });
    setNewTypeCode('');
    setNewTypeLabel('');
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `station-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (!importJson.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const count = await importScheduleJson(importJson);
      setStatusMsg(`${count} Zugverbindungen erfolgreich importiert.`);
      setImportJson('');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">
          Bahnhofseinstellungen &amp; Datensicherung
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Bahnhofsname, Gleisanzahl, eigene Betreiberlogos, Zugtypen, Sprache und Datenimport/-export.
        </p>
      </div>

      {statusMsg && (
        <div className="border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {statusMsg}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-6 border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bahnhofsname
            </label>
            <input
              type="text"
              required
              value={form.stationName}
              onChange={(e) => setForm({ ...form, stationName: e.target.value })}
              className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              DS100-Kürzel
            </label>
            <input
              type="text"
              required
              value={form.stationCode}
              onChange={(e) => setForm({ ...form, stationCode: e.target.value.toUpperCase() })}
              className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Anzahl der Gleise
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={form.platformCount}
              onChange={(e) => setForm({ ...form, platformCount: Number(e.target.value) })}
              className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Bahnhofsstimmen (Eigene neuronale TTS) &amp; Gong
              </h3>
              <p className="text-xs text-slate-500">
                Wählen Sie die gewünschte Ansagestimme, den Bahnhofsgong und optionales Hallen-Profil für alle Anzeigetafeln.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTestVoice}
              className="inline-flex items-center gap-1.5 border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Volume2 className="h-3.5 w-3.5 text-red-600" />
              Stimmtest abspielen
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Ansagestimme (Deutsche Bahn TTS-Profil)
              </label>
              <select
                value={form.announcementDefaults.voiceId || 'db-heike'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcementDefaults: {
                      ...form.announcementDefaults,
                      voiceId: e.target.value as VoicePresetId,
                    },
                  })
                }
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {VOICE_PRESET_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Bahnhofsgong-Variante
              </label>
              <select
                value={form.announcementDefaults.gongStyle || 'db-3tone'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcementDefaults: {
                      ...form.announcementDefaults,
                      gongStyle: e.target.value as GongStyle,
                    },
                  })
                }
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {GONG_STYLE_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Standard-Lautstärke ({form.announcementDefaults.defaultVolume}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={form.announcementDefaults.defaultVolume}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcementDefaults: {
                      ...form.announcementDefaults,
                      defaultVolume: Number(e.target.value),
                    },
                  })
                }
                className="mt-3 w-full"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Eigener Stimmcharakter / Regieanweisung (optional)
              </label>
              <input
                type="text"
                placeholder="z.B. Sehr ruhig, feierlich, leicht bayrischer Klang..."
                value={form.announcementDefaults.customVoiceStyle || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcementDefaults: {
                      ...form.announcementDefaults,
                      customVoiceStyle: e.target.value,
                    },
                  })
                }
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Fallback-Sprechtempo ({form.announcementDefaults.voiceRate})
              </label>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.02}
                value={form.announcementDefaults.voiceRate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcementDefaults: {
                      ...form.announcementDefaults,
                      voiceRate: Number(e.target.value),
                    },
                  })
                }
                className="mt-3 w-full"
              />
            </div>

            <div className="flex flex-col justify-center gap-2 pt-2">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.announcementDefaults.chimeEnabled}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      announcementDefaults: {
                        ...form.announcementDefaults,
                        chimeEnabled: e.target.checked,
                      },
                    })
                  }
                />
                Bahnhofsgong aktiv
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.announcementDefaults.hallReverb ?? true}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      announcementDefaults: {
                        ...form.announcementDefaults,
                        hallReverb: e.target.checked,
                      },
                    })
                  }
                />
                Hallen-Akustik (Nachhall)
              </label>
            </div>
          </div>
        </div>

        {/* Betreiber & Logos */}
        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Eigene Betreiber &amp; Logos
          </h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {form.operators.map((op) => (
              <div
                key={op.id}
                className="flex items-center gap-2 border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                <OperatorLogo operator={op} size="sm" />
                <span>{op.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      operators: form.operators.filter((o) => o.id !== op.id),
                    })
                  }
                  className="ml-1 text-red-600 hover:underline"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Betreibername (z.B. Go-Ahead)"
              value={newOpName}
              onChange={(e) => setNewOpName(e.target.value)}
              className="border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Kürzel (z.B. GABW)"
              value={newOpShort}
              onChange={(e) => setNewOpShort(e.target.value)}
              className="w-28 border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="color"
              value={newOpColor}
              onChange={(e) => setNewOpColor(e.target.value)}
              className="h-8 w-10 border border-slate-300 p-0.5"
            />
            <button
              type="button"
              onClick={addOperator}
              className="border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Betreiber hinzufügen
            </button>
          </div>
        </div>

        {/* Zugtypen */}
        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Eigene Zugtypen</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {form.trainTypes.map((tt) => (
              <div
                key={tt.code}
                className="flex items-center gap-2 border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                <span className="font-mono font-bold">{tt.code}</span>
                <span>{tt.label}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      trainTypes: form.trainTypes.filter((x) => x.code !== tt.code),
                    })
                  }
                  className="text-red-600 hover:underline"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Kürzel (z.B. FLX)"
              value={newTypeCode}
              onChange={(e) => setNewTypeCode(e.target.value)}
              className="w-28 border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              placeholder="Bezeichnung (z.B. FlixTrain)"
              value={newTypeLabel}
              onChange={(e) => setNewTypeLabel(e.target.value)}
              className="border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={addTrainType}
              className="border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Zugtyp hinzufügen
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-red-600"
          >
            <Save className="h-4 w-4" />
            Einstellungen speichern
          </button>
        </div>
      </form>

      {/* Datensicherung, Testmodus & Fahrplanimport */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-950 dark:text-white">
            Datensicherung &amp; Testmodus
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Sichern Sie Linien, Züge, Tafeln und Ticketvorlagen als JSON-Datei oder stellen Sie den
            Testmodus mit realistischen deutschen Beispieldaten wieder her.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Datensicherung exportieren (JSON)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void loadSampleData().then(() =>
                  setStatusMsg('Testmodus-Beispieldaten wurden geladen.')
                )
              }
              className="inline-flex items-center gap-2 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-600"
            >
              <RefreshCw className="h-4 w-4" />
              Testmodus mit Beispieldaten laden
            </button>
          </div>
        </div>

        <div className="border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-950 dark:text-white">
            Fahrplan-Import (JSON)
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Fügen Sie ein JSON-Array oder eine Sicherungsdatei mit Zugdatensätzen ein, um mehrere
            Zugfahrten gesammelt zu importieren.
          </p>
          <textarea
            rows={4}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='[{"trainNumber":"ICE 612","trainType":"ICE","origin":"München Hbf","destination":"Köln Hbf","scheduledDeparture":"16:15","scheduledPlatform":"8"}]'
            className="mt-3 w-full border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={busy || !importJson.trim()}
              onClick={() => void handleImport()}
              className="inline-flex items-center gap-2 bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
            >
              <Upload className="h-4 w-4" />
              Fahrplan importieren
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- EREIGNISPROTOKOLL ----------------
export function AuditLogAdminPanel() {
  const { auditLogs } = useStation();
  const [cat, setCat] = useState<string>('all');

  const filtered = cat === 'all' ? auditLogs : auditLogs.filter((l) => l.category === cat);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">Ereignisprotokoll</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Revisionssichere Historie aller Änderungen im Bahnhofsbetrieb.
          </p>
        </div>
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">Alle Kategorien</option>
          <option value="train">Zugverkehr</option>
          <option value="announcement">Durchsagen</option>
          <option value="line">Linien</option>
          <option value="ticket">Fahrkartenverkauf</option>
          <option value="display">Anzeigetafeln</option>
          <option value="user">Benutzer</option>
          <option value="system">System</option>
        </select>
      </div>

      <div className="overflow-x-auto border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">Kategorie</th>
              <th className="px-4 py-3 font-semibold">Aktion</th>
              <th className="px-4 py-3 font-semibold">Details</th>
              <th className="px-4 py-3 font-semibold">Mitarbeiter</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2.5 font-mono text-xs uppercase text-slate-500">
                  {log.category}
                </td>
                <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                  {log.action}
                </td>
                <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{log.actorName || log.actorUid}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  Keine Protokolleinträge vorhanden.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
