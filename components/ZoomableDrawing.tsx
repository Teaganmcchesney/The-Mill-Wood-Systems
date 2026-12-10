"use client";

import { useRef, useState, type PointerEvent } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { moveDrawing, type DrawingView, type Point } from "@/lib/drawing-gestures";

type Line = { points: Point[]; color: string; width: number };

type ZoomableDrawingProps = {
  imageUrl?: string | null;
  alt: string;
  emptyText?: string;
  className?: string;
  markupData?: unknown;
  noteText?: string | null;
  scrollAndPan?: boolean;
};

export function ZoomableDrawing({
  imageUrl,
  alt,
  emptyText = "No drawing attached",
  className = "",
  markupData,
  noteText,
  scrollAndPan = false
}: ZoomableDrawingProps) {
  const pointers = useRef(new Map<number, Point>());
  const lastDistance = useRef(0);
  const [scale, setScale] = useState(1);
  const [view, setView] = useState<DrawingView>({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  const viewport = useRef<HTMLDivElement>(null);
  const lines = parseLines(markupData);
  const visibleNote = noteText?.trim();

  function changeView(ratio: number, from: Point, to: Point) {
    const bounds = viewport.current?.getBoundingClientRect();
    if (!bounds) return;
    const next = moveDrawing(viewRef.current, bounds, ratio, from, to);
    viewRef.current = next;
    setView(next);
  }

  function zoomBy(ratio: number) {
    const bounds = viewport.current?.getBoundingClientRect();
    if (!bounds) return;
    const center = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    changeView(ratio, center, center);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (scrollAndPan) {
      if (!imageUrl || event.button !== 0 || pointers.current.size >= 2 ||
          (event.target instanceof Element && event.target.closest("button"))) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (scrollAndPan) return;
    if (pointers.current.size >= 2) {
      event.currentTarget.setPointerCapture(event.pointerId);
      lastDistance.current = distance(Array.from(pointers.current.values()).slice(0, 2));
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    if (scrollAndPan) {
      const other = Array.from(pointers.current.entries()).find(([id]) => id !== event.pointerId)?.[1];
      pointers.current.set(event.pointerId, current);
      if (other) {
        const before = distance([previous, other]);
        if (before > 0) changeView(distance([current, other]) / before, midpoint(previous, other), midpoint(current, other));
      } else if (viewRef.current.scale > 1) {
        changeView(1, previous, current);
      }
      return;
    }
    pointers.current.set(event.pointerId, current);
    if (pointers.current.size < 2) return;

    const nextDistance = distance(Array.from(pointers.current.values()).slice(0, 2));
    if (!lastDistance.current) {
      lastDistance.current = nextDistance;
      return;
    }

    const delta = nextDistance / lastDistance.current;
    setScale((current) => Math.max(1, Math.min(4, current * delta)));
    lastDistance.current = nextDistance;
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) lastDistance.current = 0;
  }

  return (
    <div
      ref={viewport}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={scrollAndPan ? handlePointerUp : undefined}
      onDoubleClick={scrollAndPan ? undefined : () => setScale(1)}
      className={`relative grid overflow-hidden rounded-md border border-slate-200 bg-slate-100 ${scrollAndPan && view.scale === 1 ? "touch-pan-y" : "touch-none"} ${scrollAndPan ? "select-none" : ""} ${className}`}
    >
      {imageUrl ? (
        <div className={`relative m-auto h-full max-h-[78vh] min-h-[62vh] w-full ${scrollAndPan ? "pointer-events-none" : "transition-transform duration-100"}`} style={{ transform: scrollAndPan ? `translate(${view.x}px, ${view.y}px) scale(${view.scale})` : `scale(${scale})` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt={alt} draggable={false} className="absolute inset-0 h-full w-full object-contain" />
          {visibleNote ? (
            <div className="pointer-events-none absolute left-[5%] top-[4%] max-h-[20%] max-w-[42%] overflow-hidden whitespace-pre-wrap rounded-md bg-white/90 px-4 py-3 text-xl font-black leading-tight text-red-600 shadow-touch ring-2 ring-red-500/20 md:text-2xl">
              {visibleNote}
            </div>
          ) : null}
          {lines.length ? (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
              {lines.map((line, index) => (
                <polyline
                  key={`${line.points.length}-${index}`}
                  points={line.points.map(pointToString).join(" ")}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={line.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          ) : null}
        </div>
      ) : (
        <div className="grid h-[62vh] place-items-center p-4 text-center text-2xl font-black text-steel">{emptyText}</div>
      )}
      {scrollAndPan && imageUrl ? (
        <div className="absolute right-2 top-2 flex gap-1 rounded-md bg-white/95 p-1 shadow-touch">
          <ZoomControl label="Zoom out" disabled={view.scale === 1} onClick={() => zoomBy(1 / 1.5)}><Minus size={22} /></ZoomControl>
          <ZoomControl label="Reset zoom" disabled={view.scale === 1} onClick={() => zoomBy(0)}><RotateCcw size={20} /></ZoomControl>
          <ZoomControl label="Zoom in" disabled={view.scale === 4} onClick={() => zoomBy(1.5)}><Plus size={22} /></ZoomControl>
        </div>
      ) : scale > 1 ? (
        <button
          onClick={() => setScale(1)}
          className="absolute right-3 top-3 rounded-md bg-white/90 px-4 py-2 text-base font-black text-ink shadow-touch"
        >
          Reset zoom
        </button>
      ) : null}
    </div>
  );
}

function ZoomControl({ label, disabled, onClick, children }: {
  label: string; disabled: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}
    className="grid size-11 place-items-center rounded-md text-ink hover:bg-slate-100 disabled:opacity-30">
    {children}
  </button>;
}

function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(points: Point[]) {
  const [first, second] = points;
  if (!first || !second) return 0;
  return Math.hypot(first.x - second.x, first.y - second.y);
}

function pointToString(point: Point) {
  return `${point.x},${point.y}`;
}

function parseLines(value: unknown): Line[] {
  if (!value || typeof value !== "object" || !("lines" in value)) return [];
  const lines = (value as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) return [];
  return lines.map(normalizeLine).filter(Boolean) as Line[];
}

function normalizeLine(value: unknown): Line | null {
  if (!value || typeof value !== "object") return null;
  const color = typeof (value as { color?: unknown }).color === "string" ? (value as { color: string }).color : "#f2c94c";
  const width = typeof (value as { width?: unknown }).width === "number" ? (value as { width: number }).width : 7;
  const rawPoints = (value as { points?: unknown }).points;

  if (Array.isArray(rawPoints)) {
    const points = rawPoints.filter(isPoint);
    return points.length ? { points, color, width } : null;
  }

  if (typeof rawPoints === "string") {
    const points = rawPoints
      .split(/\s+/)
      .map((item) => {
        const [x, y] = item.split(",").map(Number);
        return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
      })
      .filter(Boolean) as Point[];
    return points.length ? { points, color, width } : null;
  }

  return null;
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { x?: unknown }).x === "number" &&
    typeof (value as { y?: unknown }).y === "number"
  );
}
