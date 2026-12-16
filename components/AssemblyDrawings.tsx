"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { QaqcModal } from "@/components/ShopQueue";
import { createClient } from "@/lib/supabase-browser";
import { Maximize, Minimize } from "lucide-react";
import { useRouter } from "next/navigation";
import { ZoomableDrawing } from "@/components/ZoomableDrawing";

type WallChoice = {
  id: string;
  label: string;
  complete: boolean;
  projectId: string;
  projectLabel: string;
  level: string;
};

export function AssemblyDrawings({ reviewerId, choices, selectedId, drawing, material, materialUnavailable, note }: {
  reviewerId?: string;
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
            {walls.map((wall) => <option key={wall.id} value={wall.id}>{wall.complete ? "✓ " : ""}{wall.label}</option>)}
          </select>
        </label>
        {reviewerId && (
          <DrawingCompletion key={selected.id} wall={selected} reviewerId={reviewerId} pending={pending} />
        )}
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

function DrawingCompletion({ wall, reviewerId, pending }: {
  wall: WallChoice;
  reviewerId: string;
  pending: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function finish(checks: Record<string, boolean>) {
    if (busy || pending || saved || wall.complete) return;
    setBusy(true);
    setError("");
    try {
      const client = createClient();
      const current = await client.from("wall_panels").select("status").eq("id", wall.id).single();
      if (current.error) throw current.error;
      if (current.data.status !== "complete") {
        const qa = await client.from("wall_qaqc_checks").upsert({
          wall_panel_id: wall.id,
          checklist: checks,
          checked_by: reviewerId,
          checked_at: new Date().toISOString(),
        }, { onConflict: "wall_panel_id", ignoreDuplicates: true });
        if (qa.error) throw qa.error;
        const result = await client.rpc("complete_wall_panel", {
          p_wall_panel_id: wall.id,
          p_completed_by: reviewerId,
        });
        if (result.error) throw result.error;
      }
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
        ? cause.message
        : "Could not confirm completion. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (wall.complete || saved) return (
    <span role="status" className="touch-target flex items-center rounded-md bg-green-100 px-4 font-bold text-green-900">
      ✓ {wall.label} complete
    </span>
  );

  return (
    <>
      <button type="button" disabled={pending || busy}
        className="touch-target rounded-md bg-green-800 px-4 font-bold text-white disabled:opacity-50"
        onClick={() => { setError(""); setOpen(true); }}>
        Mark complete
      </button>
      {open && (
        <QaqcModal wallLabel={wall.label}
          pageLabel={wall.projectLabel + " / " + wall.level + " · Counts toward today’s production"}
          busy={busy || pending} error={error}
          onClose={() => setOpen(false)} onComplete={finish} />
      )}
    </>
  );
}
