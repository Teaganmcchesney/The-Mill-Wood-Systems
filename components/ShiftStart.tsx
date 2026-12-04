"use client";

import Link from "next/link";
import { ArrowRight, Save, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";
import type { ProductionLine, ShiftManpower } from "@/lib/types";
import type { SharedShiftManpower } from "@/lib/shared-labor";

const SHARED = "shared";

export function ShiftStart({ lines, shiftManpower, sharedManpower, date, initialShift }: {
  lines: ProductionLine[];
  shiftManpower: ShiftManpower[];
  sharedManpower: SharedShiftManpower[];
  date: string;
  initialShift: string;
}) {
  const [shiftName, setShiftName] = useState(initialShift);
  const [crewCounts, setCrewCounts] = useState<Record<string, string>>(() => valuesFor(lines, shiftManpower, sharedManpower, date, initialShift, "crew"));
  const [shiftHours, setShiftHours] = useState<Record<string, string>>(() => valuesFor(lines, shiftManpower, sharedManpower, date, initialShift, "hours"));
  const [savedValues,setSavedValues]=useState(()=>JSON.stringify({crewCounts,shiftHours}));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  useEffect(() => {
    const crewCounts=valuesFor(lines,shiftManpower,sharedManpower,date,shiftName,"crew"),shiftHours=valuesFor(lines,shiftManpower,sharedManpower,date,shiftName,"hours");
    setCrewCounts(crewCounts);setShiftHours(shiftHours);setSavedValues(JSON.stringify({crewCounts,shiftHours}));
  }, [lines, shiftManpower, sharedManpower, shiftName, date]);

  async function saveAll() {
    if (saving) return;
    const sharedCount = Number(crewCounts[SHARED]);
    const sharedHours = Number(shiftHours[SHARED]);
    if (!Number.isInteger(sharedCount) || sharedCount < 0 || sharedCount > 100 ||
        !Number.isFinite(sharedHours) || sharedHours < 0 || sharedHours > 24 || (sharedCount > 0 && sharedHours === 0)) {
      setMessage("Enter 0 to 100 other shop workers and up to 24 hours per person.");
      return;
    }
    const submitted = JSON.stringify({crewCounts,shiftHours});
    const previous = JSON.parse(savedValues) as { crewCounts: Record<string, string>; shiftHours: Record<string, string> };
    const changedShared = previous.crewCounts[SHARED] !== crewCounts[SHARED] || previous.shiftHours[SHARED] !== shiftHours[SHARED];
    setSaving(true);
    setMessage("");
    const supabase = createClient();
    const payload = lines.map((line) => ({
      production_line_id: line.id,
      crew_count: Math.max(0, Number.parseInt(crewCounts[line.id] || "0", 10) || 0),
      shift_hours: Math.max(0, Number.parseFloat(shiftHours[line.id] || "0") || 0)
    }));

    const { error } = await supabase.rpc("save_shop_manpower", {
      p_date: date, p_shift: shiftName, p_lines: payload,
      p_shared_count: changedShared ? sharedCount : null,
      p_shared_hours: changedShared ? sharedHours : null,
    });

    if (!error) {
      setSavedValues(submitted);
      router.refresh();
    }
    setSaving(false);
    setMessage(error ? error.message : "Shift manpower saved. You can start production.");
  }

  return (
    <div data-app-update-blocked={saving||JSON.stringify({crewCounts,shiftHours})!==savedValues} className="mx-auto grid max-w-5xl gap-6">
      <section className="rounded-md bg-white p-6 shadow-touch">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="grid size-16 place-items-center rounded-md bg-ink text-white">
              <Users size={34} />
            </div>
            <div>
              <p className="text-lg font-bold text-steel">Start of shift / {date}</p>
              <h1 className="text-4xl font-black text-ink">Enter manpower first</h1>
            </div>
          </div>
          <select disabled={saving} className="touch-target rounded-md border border-slate-300 px-5 text-2xl font-black text-ink" value={shiftName} onChange={(event) => setShiftName(event.target.value)}>
            <option value="Day">Day shift</option>
            <option value="Night">Night shift</option>
          </select>
        </div>
      </section>

      <section className="grid gap-4">
        {[...lines, { id: SHARED, name: "Other shop workers" }].map((line) => (
          <div key={line.id} className="grid gap-4 rounded-md bg-white p-5 shadow-touch md:grid-cols-[1fr_12rem_12rem] md:items-end">
            <div>
              <p className="text-lg font-bold text-steel">{line.id === SHARED ? "Shared shop labor" : "Production line"}</p>
              <h2 className="text-2xl font-black text-ink">{line.name}</h2>
            </div>
            <label className="grid gap-2 text-lg font-bold text-ink">
              Employees
              <input
                className="touch-target rounded-md border border-slate-300 px-4 text-3xl font-black"
                type="number"
                disabled={saving}
                min="0"
                inputMode="numeric"
                value={crewCounts[line.id] ?? "0"}
                onChange={(event) => setCrewCounts({ ...crewCounts, [line.id]: event.target.value })}
              />
            </label>
            <label className="grid gap-2 text-lg font-bold text-ink">
              Shift hours
              <input
                className="touch-target rounded-md border border-slate-300 px-4 text-3xl font-black"
                type="number"
                disabled={saving}
                min="0"
                step="0.5"
                inputMode="decimal"
                value={shiftHours[line.id] ?? "8"}
                onChange={(event) => setShiftHours({ ...shiftHours, [line.id]: event.target.value })}
              />
            </label>
          </div>
        ))}
      </section>

      <section className="grid gap-3 md:grid-cols-[1fr_auto] md:items-center">
        <button disabled={saving} onClick={saveAll} className="touch-target inline-flex items-center justify-center gap-3 rounded-md bg-pass px-6 py-5 text-3xl font-black text-white">
          <Save size={34} /> {saving ? "Saving" : "Save manpower"}
        </button>
        <Link href="/shop" className="touch-target inline-flex items-center justify-center gap-3 rounded-md bg-ink px-6 py-5 text-2xl font-black text-white">
          Go to shop <ArrowRight size={30} />
        </Link>
      </section>
      {message ? <p className="rounded-md bg-white p-4 text-xl font-black text-ink shadow-touch">{message}</p> : null}
    </div>
  );
}

function valuesFor(lines: ProductionLine[], shifts: ShiftManpower[], shared: SharedShiftManpower[], date: string, shiftName: string, mode: "crew" | "hours") {
  const match = shared.find((row) => row.shift_date === date && row.shift_name === shiftName);
  const values = Object.fromEntries(
    lines.map((line) => {
      const shift = shifts.find((item) => item.production_line_id === line.id && item.shift_date === date && item.shift_name === shiftName);
      const value = mode === "crew" ? shift?.crew_count ?? line.crew_count ?? 0 : shift?.shift_hours ?? 8;
      return [line.id, String(value)];
    })
  );
  return { ...values, [SHARED]: String(mode === "crew" ? match?.crew_count ?? 0 : match?.shift_hours ?? 8) };
}
