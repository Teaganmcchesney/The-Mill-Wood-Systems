"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Maximize, Minimize } from "lucide-react";
import { useRouter } from "next/navigation";
import { ZoomableDrawing } from "@/components/ZoomableDrawing";

type WallChoice = {
  id: string;
  label: string;
  projectId: string;
  projectLabel: string;
  level: string;
};

export function AssemblyDrawings({ choices, selectedId, drawing, material, materialUnavailable, note }: {
  choices: WallChoice[];
  selectedId: string;
  drawing?: string;
  material?: string;
  materialUnavailable: boolean;
  note: { note_text: string | null; markup_data: unknown } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [full, setFull] = useState(false);
  const drawingRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!full) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [full]);
  const selected = choices.find((wall) => wall.id === selectedId);
  if (!selected) return <p className="p-4 text-xl">No wall drawings uploaded.</p>;

  const projects = Array.from(new Map(choices.map((wall) => [wall.projectId, wall.projectLabel])).entries())
    .sort(([, a], [, b]) => a.localeCompare(b));
  const projectWalls = choices.filter((wall) => wall.projectId === selected.projectId);
  const levels = Array.from(new Set(projectWalls.map((wall) => wall.level)));
  const walls = projectWalls.filter((wall) => wall.level === selected.level);
  const selectStyle = "touch-target min-w-0 w-full rounded-md border border-slate-300 bg-white px-3 text-lg text-ink";

  function choose(wallId?: string) {
    if (!wallId || wallId === selectedId) return;
    drawingRef.current?.scrollTo({ top: 0 });
    startTransition(() => router.replace("/drawings?wall=" + encodeURIComponent(wallId), { scroll: false }));
  }

  return (
    <section ref={drawingRef} aria-label="Assembly drawings" aria-busy={pending}
      className={full ? "fixed inset-0 z-50 overflow-auto bg-white p-2 sm:p-4" : "grid gap-4"}>
      <div className="flex flex-wrap items-end gap-2 bg-white py-2">
        <label className="grid min-w-32 flex-1 gap-1 font-bold">
          Project
          <select className={selectStyle} value={selected.projectId} disabled={pending}
            onChange={(event) => choose(choices.find((wall) => wall.projectId === event.target.value)?.id)}>
            {projects.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="grid min-w-24 flex-1 gap-1 font-bold">
          Level
          <select className={selectStyle} value={selected.level} disabled={pending}
            onChange={(event) => choose(projectWalls.find((wall) => wall.level === event.target.value)?.id)}>
            {levels.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
        <label className="grid min-w-24 flex-1 gap-1 font-bold">
          Wall
          <select className={selectStyle} value={selectedId} disabled={pending}
            onChange={(event) => choose(event.target.value)}>
            {walls.map((wall) => <option key={wall.id} value={wall.id}>{wall.label}</option>)}
          </select>
        </label>
        <button type="button" aria-label={full ? "Exit full screen" : "Full screen"} aria-pressed={full}
          title={full ? "Exit full screen" : "Full screen"}
          className="touch-target grid w-12 place-items-center rounded-md bg-ink text-white"
          onClick={() => setFull(!full)}>
          {full ? <Minimize size={24} /> : <Maximize size={24} />}
        </button>
      </div>
      <div className="grid min-w-0 gap-3" key={selectedId}>
        <ZoomableDrawing scrollAndPan imageUrl={drawing} alt={selected.label + " wall drawing"}
          noteText={note?.note_text} markupData={note?.markup_data} className="min-h-[78dvh] bg-white" />
        {material ? (
          <section aria-label="Material list" className="grid gap-2">
            <h2 className="text-xl font-black text-ink">Material list</h2>
            <ZoomableDrawing scrollAndPan imageUrl={material} alt={selected.label + " material list"} className="min-h-[78dvh] bg-white" />
          </section>
        ) : (
          <p className="p-2 font-bold text-steel">
            {materialUnavailable ? "Material list could not load." : "No separate material list page found."}
          </p>
        )}
      </div>
    </section>
  );
}
