import React, { useEffect, useState } from 'react';
import {
  buildTicketQrPayload,
  generateBarcodeDataUrl,
  generateQrDataUrl,
  resolveElementDisplayText,
} from '../../lib/printService';
import type { TicketElement, TicketSale, TicketTemplate } from '../../types/station';

interface TicketPreviewCanvasProps {
  template: TicketTemplate;
  ticket: Partial<TicketSale>;
  interactive?: boolean;
  selectedElementId?: string | null;
  onSelectElement?: (id: string) => void;
  onElementChange?: (id: string, patch: Partial<TicketElement>) => void;
  scale?: number;
}

export function TicketPreviewCanvas({
  template,
  ticket,
  interactive = false,
  selectedElementId = null,
  onSelectElement,
  onElementChange,
  scale = 1,
}: TicketPreviewCanvasProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [barcodeUrl, setBarcodeUrl] = useState<string>('');
  const [dragState, setDragState] = useState<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    containerW: number;
    containerH: number;
  } | null>(null);

  const qrPayload = buildTicketQrPayload(ticket);
  const ticketNum = ticket.ticketNumber || 'DB-2026-000001';

  useEffect(() => {
    let active = true;
    void generateQrDataUrl(qrPayload).then((url) => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    setBarcodeUrl(generateBarcodeDataUrl(ticketNum));
  }, [ticketNum]);

  useEffect(() => {
    if (!dragState || !onElementChange) return;

    const handleMove = (e: PointerEvent) => {
      const dxPct = ((e.clientX - dragState.startX) / dragState.containerW) * 100;
      const dyPct = ((e.clientY - dragState.startY) / dragState.containerH) * 100;

      if (dragState.mode === 'move') {
        const nextX = Math.max(0, Math.min(100 - dragState.origW, Math.round(dragState.origX + dxPct)));
        const nextY = Math.max(0, Math.min(100 - dragState.origH, Math.round(dragState.origY + dyPct)));
        onElementChange(dragState.id, { x: nextX, y: nextY });
      } else {
        const nextW = Math.max(8, Math.min(100 - dragState.origX, Math.round(dragState.origW + dxPct)));
        const nextH = Math.max(4, Math.min(100 - dragState.origY, Math.round(dragState.origH + dyPct)));
        onElementChange(dragState.id, { width: nextW, height: nextH });
      }
    };

    const handleUp = () => {
      setDragState(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragState, onElementChange]);

  // 1mm ≈ 3.1px for comfortable screen representation
  const pxPerMm = 3.1 * scale;
  const canvasWidthPx = Math.round(template.widthMm * pxPerMm);
  const canvasHeightPx = Math.round(template.heightMm * pxPerMm);

  const startPointer = (
    e: React.PointerEvent<HTMLElement>,
    el: TicketElement,
    mode: 'move' | 'resize'
  ) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectElement?.(el.id);
    const parent = (e.currentTarget.closest('[data-ticket-canvas="true"]') as HTMLElement) || null;
    const rect = parent?.getBoundingClientRect();
    if (!rect) return;
    setDragState({
      id: el.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
      containerW: rect.width,
      containerH: rect.height,
    });
  };

  return (
    <div
      data-ticket-canvas="true"
      className="relative overflow-hidden border shadow-sm select-none"
      style={{
        width: `${canvasWidthPx}px`,
        height: `${canvasHeightPx}px`,
        backgroundColor: template.backgroundColor || '#FFFFFF',
        borderColor: template.accentColor || '#EC0016',
        borderWidth: '2px',
      }}
    >
      {interactive && (
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
      )}

      {template.elements
        .filter((el) => el.visible)
        .map((el) => {
          const isSelected = interactive && selectedElementId === el.id;
          const fontScale = scale;
          return (
            <div
              key={el.id}
              onPointerDown={(e) => startPointer(e, el, 'move')}
              style={{
                position: 'absolute',
                left: `${el.x}%`,
                top: `${el.y}%`,
                width: `${el.width}%`,
                height: `${el.height}%`,
                fontSize: `${Math.max(8, el.fontSize * fontScale)}px`,
                fontWeight:
                  el.fontWeight === 'bold' ? 700 : el.fontWeight === 'semibold' ? 600 : 400,
                color: el.color,
                backgroundColor: el.backgroundColor || 'transparent',
                textAlign: el.align,
                cursor: interactive ? 'move' : 'default',
                outline: isSelected ? '2px solid #2563EB' : interactive ? '1px dashed rgba(100,116,139,0.4)' : 'none',
                padding: '2px 4px',
                overflow: 'hidden',
                lineHeight: 1.25,
              }}
            >
              {el.type === 'qrCode' ? (
                <div className="flex h-full w-full items-center justify-center">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt="Ticket QR Code"
                      className="max-h-full max-w-full object-contain pointer-events-none"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">QR</span>
                  )}
                </div>
              ) : el.type === 'barcode' ? (
                <div className="flex h-full w-full items-center">
                  {barcodeUrl ? (
                    <img
                      src={barcodeUrl}
                      alt="Ticket Barcode"
                      className="h-full w-full object-contain pointer-events-none"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">BARCODE</span>
                  )}
                </div>
              ) : el.type === 'logo' ? (
                <div
                  className={`flex h-full w-full items-center ${
                    el.align === 'center'
                      ? 'justify-center'
                      : el.align === 'right'
                        ? 'justify-end'
                        : 'justify-start'
                  }`}
                >
                  {el.imageUrl ? (
                    <img
                      src={el.imageUrl}
                      alt={el.label || 'Logo'}
                      className={`max-h-full max-w-full pointer-events-none ${
                        el.objectFit === 'cover' ? 'h-full w-full object-cover' : 'object-contain'
                      }`}
                    />
                  ) : (
                    <span
                      className="inline-flex items-center justify-center rounded-[3px] border-2 px-1.5 py-0.5 font-extrabold tracking-tight"
                      style={{
                        borderColor: template.accentColor,
                        color: template.accentColor,
                      }}
                    >
                      {resolveElementDisplayText(el, ticket)}
                    </span>
                  )}
                </div>
              ) : el.type === 'image' ? (
                <div className="flex h-full w-full items-center justify-center">
                  {el.imageUrl ? (
                    <img
                      src={el.imageUrl}
                      alt={el.label || 'Ticket Grafik'}
                      className={`pointer-events-none ${
                        el.objectFit === 'cover'
                          ? 'h-full w-full object-cover'
                          : 'max-h-full max-w-full object-contain'
                      }`}
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">
                      {interactive ? 'Bild wählen' : ''}
                    </span>
                  )}
                </div>
              ) : (
                <div className="h-full w-full break-words">
                  {resolveElementDisplayText(el, ticket)}
                </div>
              )}

              {isSelected && (
                <div
                  onPointerDown={(e) => startPointer(e, el, 'resize')}
                  title="Größe ändern"
                  className="absolute right-0 bottom-0 h-3 w-3 cursor-nwse-resize bg-blue-600"
                />
              )}
            </div>
          );
        })}
    </div>
  );
}
