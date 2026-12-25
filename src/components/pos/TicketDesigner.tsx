import { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, ImagePlus, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { useStation } from '../../contexts/StationContext';
import { printTicketViaA4Printer, printTicketViaBluetooth } from '../../lib/printService';
import { buildDefaultTicketTemplates } from '../../lib/seedData';
import type {
  PaperFormat,
  TicketElement,
  TicketElementType,
  TicketSale,
  TicketTemplate,
} from '../../types/station';
import { TicketPreviewCanvas } from './TicketPreviewCanvas';

const AVAILABLE_ELEMENT_TYPES: Array<{ type: TicketElementType; label: string }> = [
  { type: 'logo', label: 'Logo' },
  { type: 'image', label: 'Bild / Grafik' },
  { type: 'operatorName', label: 'Betreibername' },
  { type: 'origin', label: 'Startbahnhof' },
  { type: 'destination', label: 'Zielbahnhof' },
  { type: 'departureTime', label: 'Abfahrtszeit' },
  { type: 'arrivalTime', label: 'Ankunftszeit' },
  { type: 'trainNumber', label: 'Zugnummer' },
  { type: 'coach', label: 'Wagen' },
  { type: 'seat', label: 'Sitzplatz' },
  { type: 'price', label: 'Preis' },
  { type: 'travelDate', label: 'Reisedatum' },
  { type: 'qrCode', label: 'QR-Code' },
  { type: 'barcode', label: 'Barcode' },
  { type: 'ticketNumber', label: 'Ticketnummer' },
  { type: 'travelClass', label: 'Reiseklasse' },
  { type: 'notes', label: 'Hinweise' },
  { type: 'footer', label: 'Fußzeile' },
];

const SAMPLE_PREVIEW_TICKET: TicketSale = {
  id: 'preview',
  ticketNumber: 'TS-2026-841920',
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
  notes: 'Wagen 24 ruhiger Bereich',
  operatorName: 'DB Fernverkehr AG',
  status: 'active',
  reprintCount: 0,
  soldByUid: 'preview',
};

export function TicketDesigner() {
  const { ticketTemplates, saveTicketTemplate, deleteTicketTemplate } = useStation();

  const fallbackTpl = buildDefaultTicketTemplates('local')[0];
  const [activeTpl, setActiveTpl] = useState<Omit<TicketTemplate, 'updatedAt'>>(
    () => ticketTemplates[0] || fallbackTpl
  );
  const [selectedElId, setSelectedElId] = useState<string | null>(
    () => activeTpl.elements[0]?.id || null
  );
  const [zoom, setZoom] = useState(0.95);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (ticketTemplates.length > 0 && !ticketTemplates.some((t) => t.id === activeTpl.id)) {
      setActiveTpl(ticketTemplates[0]);
      setSelectedElId(ticketTemplates[0].elements[0]?.id || null);
    }
  }, [ticketTemplates, activeTpl.id]);

  const selectedEl = activeTpl.elements.find((el) => el.id === selectedElId) || null;

  const updateElement = (id: string, patch: Partial<TicketElement>) => {
    setActiveTpl((prev) => ({
      ...prev,
      elements: prev.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    }));
  };

  const handlePaperFormatChange = (fmt: PaperFormat) => {
    let widthMm = activeTpl.widthMm;
    let heightMm = activeTpl.heightMm;
    if (fmt === 'a4') {
      widthMm = 210;
      heightMm = 148;
    } else if (fmt === 'db-online-ticket') {
      widthMm = 210;
      heightMm = 297;
    } else if (fmt === 'thermal-80mm') {
      widthMm = 80;
      heightMm = 160;
    } else if (fmt === 'thermal-58mm') {
      widthMm = 58;
      heightMm = 140;
    }
    setActiveTpl({ ...activeTpl, paperFormat: fmt, widthMm, heightMm });
  };

  const addMissingElement = (type: TicketElementType, label: string) => {
    const newEl: TicketElement = {
      id: `el_${type}_${Date.now()}`,
      type,
      label,
      x: 10,
      y: 10,
      width: type === 'qrCode' ? 22 : type === 'image' ? 28 : 40,
      height: type === 'qrCode' ? 22 : type === 'image' ? 18 : 9,
      fontSize: 12,
      fontWeight: 'semibold',
      color: '#0F172A',
      visible: true,
      align: 'left',
    };
    setActiveTpl((prev) => ({ ...prev, elements: [...prev.elements, newEl] }));
    setSelectedElId(newEl.id);
  };

  const handleImageFileSelect = (elId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxSide = 600;
        let w = img.naturalWidth || 300;
        let h = img.naturalHeight || 300;
        if (w > maxSide || h > maxSide) {
          const ratio = Math.min(maxSide / w, maxSide / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/png');
          updateElement(elId, { imageUrl: compressed });
        } else {
          updateElement(elId, { imageUrl: dataUrl });
        }
      };
      img.onerror = () => {
        setFeedback('Bilddatei konnte nicht geladen werden.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (asNew = false) => {
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Omit<TicketTemplate, 'updatedAt'> = asNew
        ? {
            ...activeTpl,
            id: `tpl_${Date.now()}`,
            name: `${activeTpl.name} (Kopie)`,
            isDefault: false,
            createdBy: activeTpl.createdBy || 'local',
          }
        : activeTpl;
      await saveTicketTemplate(payload);
      setActiveTpl(payload);
      setFeedback(`Vorlage „${payload.name}“ gespeichert.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Visueller Fahrkartendesigner
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Verschieben und skalieren Sie alle Ticketelemente per Drag-and-drop und speichern Sie eigene Druckvorlagen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeTpl.id}
            onChange={(e) => {
              const found = ticketTemplates.find((t) => t.id === e.target.value);
              if (found) {
                setActiveTpl(found);
                setSelectedElId(found.elements[0]?.id || null);
              }
            }}
            className="border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            {(ticketTemplates.length > 0 ? ticketTemplates : [activeTpl]).map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.widthMm}×{tpl.heightMm} mm)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            <Save className="h-4 w-4" />
            Vorlage speichern
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Copy className="h-4 w-4" />
            Als Kopie
          </button>

          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              void printTicketViaA4Printer(SAMPLE_PREVIEW_TICKET, activeTpl as TicketTemplate)
                .then(() =>
                  setFeedback(`DIN-A4-Druckdialog für Vorlage „${activeTpl.name}“ geöffnet.`)
                )
                .catch((err) =>
                  setFeedback(err instanceof Error ? err.message : 'A4-Druck fehlgeschlagen.')
                );
            }}
            className="inline-flex items-center gap-1.5 border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            A4 drucken
          </button>

          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              void printTicketViaBluetooth(SAMPLE_PREVIEW_TICKET, activeTpl as TicketTemplate)
                .then((name) =>
                  setFeedback(
                    `Vorlage „${activeTpl.name}“ über Bluetooth-Drucker „${name}“ gedruckt.`
                  )
                )
                .catch((err) =>
                  setFeedback(err instanceof Error ? err.message : 'Bluetooth-Druck fehlgeschlagen.')
                );
            }}
            className="inline-flex items-center gap-1.5 border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Bluetooth drucken
          </button>
        </div>
      </div>

      {feedback && (
        <div className="border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Linke Spalte: Vorlage & Elemente */}
        <div className="space-y-4 border border-slate-200 bg-white p-4 xl:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Seiteneinstellungen
            </h3>
            <div>
              <label className="block text-xs font-medium">Vorlagenname</label>
              <input
                type="text"
                value={activeTpl.name}
                onChange={(e) => setActiveTpl({ ...activeTpl, name: e.target.value })}
                className="mt-1 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium">Papierformat</label>
              <select
                value={activeTpl.paperFormat}
                onChange={(e) => handlePaperFormatChange(e.target.value as PaperFormat)}
                className="mt-1 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="a4">DIN A4 Quer (210×148 mm)</option>
                <option value="db-online-ticket">DIN A4 Hoch (210×297 mm)</option>
                <option value="thermal-80mm">Thermopapier 80mm</option>
                <option value="thermal-58mm">Thermopapier 58mm</option>
                <option value="custom">Individuelle Größe (mm)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500">Breite (mm)</label>
                <input
                  type="number"
                  min={30}
                  max={420}
                  value={activeTpl.widthMm}
                  onChange={(e) =>
                    setActiveTpl({ ...activeTpl, widthMm: Number(e.target.value), paperFormat: 'custom' })
                  }
                  className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">Höhe (mm)</label>
                <input
                  type="number"
                  min={30}
                  max={594}
                  value={activeTpl.heightMm}
                  onChange={(e) =>
                    setActiveTpl({ ...activeTpl, heightMm: Number(e.target.value), paperFormat: 'custom' })
                  }
                  className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500">Papierfarbe</label>
                <input
                  type="color"
                  value={activeTpl.backgroundColor}
                  onChange={(e) => setActiveTpl({ ...activeTpl, backgroundColor: e.target.value })}
                  className="mt-0.5 h-8 w-full border border-slate-300 p-0.5"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">Akzentfarbe</label>
                <input
                  type="color"
                  value={activeTpl.accentColor}
                  onChange={(e) => setActiveTpl({ ...activeTpl, accentColor: e.target.value })}
                  className="mt-0.5 h-8 w-full border border-slate-300 p-0.5"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Elemente ({activeTpl.elements.length})
              </h3>
              <select
                value=""
                onChange={(e) => {
                  const found = AVAILABLE_ELEMENT_TYPES.find((t) => t.type === e.target.value);
                  if (found) addMissingElement(found.type, found.label);
                }}
                className="border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">+ Element</option>
                {AVAILABLE_ELEMENT_TYPES.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
              {activeTpl.elements.map((el) => (
                <div
                  key={el.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 text-xs ${
                    selectedElId === el.id
                      ? 'bg-slate-900 text-white dark:bg-red-600'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedElId(el.id)}
                    className="flex-1 truncate text-left font-medium"
                  >
                    {el.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElement(el.id, { visible: !el.visible })}
                    title={el.visible ? 'Ausblenden' : 'Einblenden'}
                    className="ml-2 p-1 opacity-80 hover:opacity-100"
                  >
                    {el.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                </div>
              ))}
            </div>

            {ticketTemplates.length > 1 && (
              <button
                type="button"
                onClick={() => void deleteTicketTemplate(activeTpl.id)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 border border-red-200 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Aktuelle Vorlage löschen
              </button>
            )}
          </div>
        </div>

        {/* Mitte: Drag-and-Drop Zeichenfläche */}
        <div className="flex flex-col items-center justify-start border border-slate-200 bg-slate-200/70 p-6 xl:col-span-6 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-4 flex w-full items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Ziehen zum Verschieben · Blaues Eckquadrat zum Skalieren</span>
            <div className="flex items-center gap-2">
              <span>Zoom: {Math.round(zoom * 100)}%</span>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-24"
              />
            </div>
          </div>

          <div className="max-w-full overflow-auto p-2">
            <TicketPreviewCanvas
              template={activeTpl as TicketTemplate}
              ticket={SAMPLE_PREVIEW_TICKET}
              interactive
              selectedElementId={selectedElId}
              onSelectElement={setSelectedElId}
              onElementChange={updateElement}
              scale={zoom}
            />
          </div>
        </div>

        {/* Rechte Spalte: Element-Inspektor */}
        <div className="border border-slate-200 bg-white p-4 xl:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-200 pb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800">
            Element-Eigenschaften
          </h3>

          {selectedEl ? (
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Anzeigename</label>
                <input
                  type="text"
                  value={selectedEl.label}
                  onChange={(e) => updateElement(selectedEl.id, { label: e.target.value })}
                  className="mt-1 w-full border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500">X (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={selectedEl.x}
                    onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })}
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Y (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={selectedEl.y}
                    onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })}
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Breite (%)</label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={selectedEl.width}
                    onChange={(e) => updateElement(selectedEl.id, { width: Number(e.target.value) })}
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Höhe (%)</label>
                  <input
                    type="number"
                    min={4}
                    max={100}
                    value={selectedEl.height}
                    onChange={(e) => updateElement(selectedEl.id, { height: Number(e.target.value) })}
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500">Schriftgröße (px)</label>
                  <input
                    type="number"
                    min={7}
                    max={48}
                    value={selectedEl.fontSize}
                    onChange={(e) =>
                      updateElement(selectedEl.id, { fontSize: Number(e.target.value) })
                    }
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Schriftstärke</label>
                  <select
                    value={selectedEl.fontWeight}
                    onChange={(e) =>
                      updateElement(selectedEl.id, {
                        fontWeight: e.target.value as TicketElement['fontWeight'],
                      })
                    }
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="normal">Normal</option>
                    <option value="semibold">Halbfett</option>
                    <option value="bold">Fett</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500">Schriftfarbe</label>
                  <input
                    type="color"
                    value={selectedEl.color}
                    onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                    className="mt-0.5 h-8 w-full border border-slate-300 p-0.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Ausrichtung</label>
                  <select
                    value={selectedEl.align}
                    onChange={(e) =>
                      updateElement(selectedEl.id, {
                        align: e.target.value as TicketElement['align'],
                      })
                    }
                    className="mt-0.5 w-full border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="left">Links</option>
                    <option value="center">Zentriert</option>
                    <option value="right">Rechts</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium">Vorsatz / Präfix (optional)</label>
                <input
                  type="text"
                  placeholder="z.B. Von: oder Ab "
                  value={selectedEl.customPrefix || ''}
                  onChange={(e) => updateElement(selectedEl.id, { customPrefix: e.target.value })}
                  className="mt-1 w-full border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              {(selectedEl.type === 'footer' || selectedEl.type === 'logo') && (
                <div>
                  <label className="block font-medium">Eigener Text / Kürzel</label>
                  <input
                    type="text"
                    value={selectedEl.customText || ''}
                    onChange={(e) => updateElement(selectedEl.id, { customText: e.target.value })}
                    className="mt-1 w-full border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}

              {(selectedEl.type === 'logo' || selectedEl.type === 'image') && (
                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <label className="block font-medium">
                    {selectedEl.type === 'logo' ? 'Logo-Bild (optional)' : 'Bilddatei / Grafik'}
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Bild hochladen (PNG / JPG)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        handleImageFileSelect(selectedEl.id, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    placeholder="oder Bild-URL eingeben..."
                    value={
                      selectedEl.imageUrl?.startsWith('data:') ? '' : selectedEl.imageUrl || ''
                    }
                    onChange={(e) => updateElement(selectedEl.id, { imageUrl: e.target.value })}
                    className="w-full border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  {selectedEl.imageUrl && (
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={selectedEl.objectFit || 'contain'}
                        onChange={(e) =>
                          updateElement(selectedEl.id, {
                            objectFit: e.target.value as 'contain' | 'cover',
                          })
                        }
                        className="flex-1 border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="contain">Einpassen (Seitenverhältnis)</option>
                        <option value="cover">Ausfüllen (Zuschneiden)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { imageUrl: undefined })}
                        className="border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50"
                      >
                        Bild entfernen
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={selectedEl.visible}
                    onChange={(e) => updateElement(selectedEl.id, { visible: e.target.checked })}
                  />
                  Auf Ticket sichtbar
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTpl((prev) => ({
                      ...prev,
                      elements: prev.elements.filter((el) => el.id !== selectedEl.id),
                    }));
                    setSelectedElId(null);
                  }}
                  className="inline-flex items-center gap-1 text-red-600 hover:underline"
                >
                  <Plus className="h-3 w-3 rotate-45" />
                  Entfernen
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              Wählen Sie ein Element auf der Fahrkarte oder in der Elementliste aus, um Schriftgröße,
              Farbe und Position anzupassen.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
