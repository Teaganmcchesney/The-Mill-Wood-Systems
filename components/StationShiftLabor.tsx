"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";

export function StationShiftLabor({ shiftId, crewCount, hours }: { shiftId: string; crewCount: number | null; hours: number | null }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const inputClass = "touch-target w-24 rounded-md border border-slate-300 px-3";

  return (
    <form data-app-update-blocked={saving} className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
      event.preventDefault();
      if (saving) return;
      const form = new FormData(event.currentTarget);
      setSaving(true);
      setMessage("");
      const { data, error } = await createClient().from("station_shifts").update({
        crew_count: Number(form.get("crew")),
        shift_hours: Number(form.get("hours")),
      }).eq("id", shiftId).select("id").maybeSingle();
      setSaving(false);
      if (error || !data) {
        setMessage("Could not save crew hours.");
        return;
      }
      setMessage("Saved.");
      router.refresh();
    }}>
      <label className="grid gap-1 text-sm font-bold">Crew size
        <input className={inputClass} name="crew" type="number" min="0" max="100" step="1" defaultValue={crewCount ?? ""} required />
      </label>
      <label className="grid gap-1 text-sm font-bold">Hours per person
        <input className={inputClass} name="hours" type="number" min="0" max="24" step="0.01" defaultValue={hours ?? ""} required />
      </label>
      <button disabled={saving} className="touch-target inline-flex items-center gap-2 rounded-md bg-ink px-4 font-bold text-white disabled:opacity-60">
        <Save size={18} /> {saving ? "Saving..." : "Save labor"}
      </button>
      {message && <span role="status" className="self-center text-sm font-bold">{message}</span>}
    </form>
  );
}
