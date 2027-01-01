'use client';

import React, { useRef, useState } from 'react';
import { BookmarkPlus, Eraser, PenTool, Sparkles, X } from 'lucide-react';

export interface InkStroke {
  id: string;
  color: string;
  points: Array<[number, number]>;
}

export interface LaserPoint {
  x: number;
  y: number;
  active: boolean;
}

export type InkToolMode = 'off' | 'laser' | 'pen';

interface LiveInkOverlayProps {
  strokes: InkStroke[];
  laser: LaserPoint;
  whiteboardOpen: boolean;
  isInstructor?: boolean;
  toolMode?: InkToolMode;
  onToolModeChange?: (mode: InkToolMode) => void;
  onAddStroke?: (stroke: InkStroke) => void;
  onMoveLaser?: (point: LaserPoint) => void;
  onClearInk?: () => void;
  onToggleWhiteboard?: () => void;
  onPinWhiteboardToLibrary?: (strokes: InkStroke[]) => Promise<void>;
}

export function buildWhiteboardSvgDataUrl(strokes: InkStroke[]): string {
  const paths = strokes
    .map((s) => {
      if (s.points.length < 2) return '';
      const d = s.points
        .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
        .join(' ');
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600" style="background:#0f172a;border-radius:12px;">${paths}</svg>`;
  return svg;
}

export function LiveInkOverlay({
  strokes,
  laser,
  whiteboardOpen,
  isInstructor = false,
  toolMode = 'off',
  onToolModeChange,
  onAddStroke,
  onMoveLaser,
  onClearInk,
  onToggleWhiteboard,
  onPinWhiteboardToLibrary,
}: LiveInkOverlayProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [drawing, setDrawing] = useState(false);
  const [penColor, setPenColor] = useState('#F59E0B');
  const [savingPin, setSavingPin] = useState(false);
  const [pinnedMsg, setPinnedMsg] = useState(false);
  const lastBroadcastMs = useRef(0);

  const toNormalizedCoords = (
    e: React.PointerEvent<SVGSVGElement>
  ): [number, number] | null => {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.max(0, Math.min(1000, ((e.clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(0, Math.min(600, ((e.clientY - rect.top) / rect.height) * 600));
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  };

  const activePointerCapture =
    isInstructor && (whiteboardOpen || toolMode === 'laser' || toolMode === 'pen');

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activePointerCapture) return;
    const pt = toNormalizedCoords(e);
    if (!pt) return;

    if (toolMode === 'laser' && !whiteboardOpen) {
      onMoveLaser?.({ x: pt[0], y: pt[1], active: true });
      return;
    }

    if (toolMode === 'pen' || whiteboardOpen) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrawing(true);
      setDraftPoints([pt]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activePointerCapture) return;
    const pt = toNormalizedCoords(e);
    if (!pt) return;

    if (toolMode === 'laser' && !whiteboardOpen) {
      const now = Date.now();
      if (now - lastBroadcastMs.current >= 45) {
        lastBroadcastMs.current = now;
        onMoveLaser?.({ x: pt[0], y: pt[1], active: true });
      }
      return;
    }

    if (drawing) {
      setDraftPoints((prev) => [...prev, pt]);
    }
  };

  const finishStroke = () => {
    if (toolMode === 'laser' && !whiteboardOpen) {
      onMoveLaser?.({ x: laser.x, y: laser.y, active: false });
    }
    if (!drawing) return;
    setDrawing(false);
    if (draftPoints.length >= 2) {
      onAddStroke?.({
        id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        color: penColor,
        points: draftPoints,
      });
    }
    setDraftPoints([]);
  };

  const allStrokes =
    draftPoints.length >= 2
      ? [...strokes, { id: 'draft', color: penColor, points: draftPoints }]
      : strokes;

  const hasVisibleOverlay =
    whiteboardOpen || allStrokes.length > 0 || laser.active || activePointerCapture;

  return (
    <>
      {whiteboardOpen && (
        <div className="absolute inset-0 z-20 rounded-2xl border-2 border-[#F59E0B] dark:border-[#FACC15] bg-[#FAF8F2]/97 dark:bg-[#080B14]/97 backdrop-blur-sm flex flex-col justify-between p-4 pointer-events-none">
          <div className="flex flex-wrap items-center justify-between gap-2 pointer-events-auto relative z-30">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B] dark:bg-[#FACC15] px-3 py-1 text-xs font-bold text-[#0F172A]">
              <PenTool className="h-3.5 w-3.5" />
              Live Scratch Whiteboard (Synced to Hall)
            </span>
            {isInstructor && (
              <div className="flex flex-wrap items-center gap-1.5">
                {['#F59E0B', '#EF4444', '#10B981', '#3B82F6'].map((clr) => (
                  <button
                    key={clr}
                    type="button"
                    onClick={() => setPenColor(clr)}
                    className={`h-6 w-6 rounded-full border-2 cursor-pointer ${
                      penColor === clr
                        ? 'border-black dark:border-white scale-110'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: clr }}
                    title="Ink Color"
                  />
                ))}
                {onPinWhiteboardToLibrary && strokes.length > 0 && (
                  <button
                    type="button"
                    disabled={savingPin}
                    onClick={async () => {
                      setSavingPin(true);
                      try {
                        await onPinWhiteboardToLibrary(strokes);
                        setPinnedMsg(true);
                        window.setTimeout(() => setPinnedMsg(false), 2000);
                      } finally {
                        setSavingPin(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs font-bold hover:border-[#F59E0B] cursor-pointer"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {pinnedMsg ? 'Pinned to Library!' : savingPin ? 'Pinning...' : 'Pin Sketch to Library'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onClearInk?.()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWhiteboard?.()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-btn)] px-2.5 py-1 text-xs font-bold text-[var(--primary-btn-text)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Resume Slide (W)
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Draw directly over the board — annotations stream live to all connected students.
          </p>
        </div>
      )}

      {/* Synchronized SVG Ink & Laser Layer */}
      {hasVisibleOverlay && (
        <svg
          ref={svgRef}
          viewBox="0 0 1000 600"
          preserveAspectRatio="none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerLeave={finishStroke}
          className={`absolute inset-0 z-25 h-full w-full touch-none ${
            activePointerCapture
              ? toolMode === 'laser' && !whiteboardOpen
                ? 'cursor-crosshair pointer-events-auto'
                : 'cursor-crosshair pointer-events-auto'
              : 'pointer-events-none'
          }`}
        >
          {allStrokes.map((s) => {
            if (s.points.length < 2) return null;
            const d = s.points
              .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x} ${y}`)
              .join(' ');
            return (
              <path
                key={s.id}
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {laser.active && (
            <g>
              <circle
                cx={laser.x}
                cy={laser.y}
                r="14"
                fill="rgba(239,68,68,0.28)"
              />
              <circle
                cx={laser.x}
                cy={laser.y}
                r="6.5"
                fill="#EF4444"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      )}

      {/* Floating Tool Indicator when Pen/Laser active on slide */}
      {isInstructor && !whiteboardOpen && (toolMode === 'laser' || toolMode === 'pen') && (
        <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface)]/95 px-3 py-1.5 text-xs font-bold shadow-md">
          <Sparkles className="h-3.5 w-3.5 text-rose-500" />
          <span>{toolMode === 'laser' ? 'Laser Active (Hold/Move)' : 'Telestrator Pen Active'}</span>
          {strokes.length > 0 && (
            <button
              type="button"
              onClick={() => onClearInk?.()}
              className="ml-1 rounded px-1.5 py-0.5 border border-[var(--border-subtle)] hover:border-[#F59E0B] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => onToolModeChange?.('off')}
            className="ml-1 rounded-full p-0.5 hover:bg-[var(--surface-muted)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
