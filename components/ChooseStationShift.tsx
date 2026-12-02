"use client";

import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";

export function ChooseStationShift({ station, today, yesterday }: { station: string; today: string; yesterday: string }) {
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  async function choose(shift: "Day" | "Night") {
    if (busy) return;
    setBusy(shift);
    setError("");
    const { error } = await createClient().rpc("start_station_shift", { p_work_date: date, p_shift_name: shift });
    if (error) {
      setError("Your shift could not start. Refresh the page and try again.");
      setBusy("");
      return;
    }
    router.replace("/shop");
    router.refresh();
  }

  return (
    <section data-app-update-blocked={Boolean(busy)} className="mx-auto grid max-w-2xl gap-6 py-8">
      <div>
        <p className="font-bold text-steel">{station}</p>
        <h1 className="text-3xl font-black text-ink">Choose your shift</h1>
      </div>
      <label className="grid gap-1 font-bold">
        Shift start date
        <select value={date} onChange={(event) => setDate(event.target.value)} disabled={!!busy}
          className="touch-target rounded-md border border-slate-300 bg-white px-4 text-lg">
          <option value={today}>Today ({today})</option>
          <option value={yesterday}>Yesterday ({yesterday})</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => void choose("Day")} disabled={!!busy}
          className="touch-target inline-flex min-w-0 items-center justify-center gap-2 rounded-md bg-shop px-4 py-5 text-xl font-black text-ink disabled:opacity-60">
          <Sun size={24} /> {busy === "Day" ? "Starting..." : "Day shift"}
        </button>
        <button onClick={() => void choose("Night")} disabled={!!busy}
          className="touch-target inline-flex min-w-0 items-center justify-center gap-2 rounded-md bg-ink px-4 py-5 text-xl font-black text-white disabled:opacity-60">
          <Moon size={24} /> {busy === "Night" ? "Starting..." : "Night shift"}
        </button>
      </div>
      {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
    </section>
  );
}
