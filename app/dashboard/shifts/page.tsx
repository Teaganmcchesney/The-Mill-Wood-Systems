import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StationShiftLabor } from "@/components/StationShiftLabor";
import { getSessionWithProfile } from "@/lib/data";
import { previousDate, validDate } from "@/lib/shift-dates";
import { matchesProject, summarizeShift, type ShiftCompletion, type ShiftName, type ShiftRecord } from "@/lib/shift-history";
import { createClient } from "@/lib/supabase-server";

const inputClass = "touch-target min-w-0 rounded-md border border-slate-300 bg-white px-3";
const shiftNames: ShiftName[] = ["Day", "Night"];

export default async function ShiftHistoryPage({ searchParams }: {
  searchParams: { from?: string; to?: string; project?: string };
}) {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  const manager = profile.role === "admin" || profile.role === "supervisor";
  if (!manager && !profile.can_operate_both_lines) redirect("/shop");

  const supabase = createClient();
  const { data: today } = await supabase.rpc("shop_work_date");
  if (!validDate(today)) return <AppShell profile={profile}><p role="alert">Shop date could not load.</p></AppShell>;
  const yesterday = previousDate(today);
  const from = validDate(searchParams.from) ? searchParams.from : yesterday;
  const to = validDate(searchParams.to) && searchParams.to >= from ? searchParams.to : from;
  const project = typeof searchParams.project === "string" ? searchParams.project.trim() : "";
  const shiftQuery = supabase.from("station_shifts")
    .select("id, work_date, shift_name, crew_count, shift_hours, profiles(full_name)")
    .gte("work_date", from).lte("work_date", to).order("work_date", { ascending: false }).order("id");
  const wallQuery = supabase.from("completion_logs")
    .select("id, station_shift_id, wall_id, wall_type, lineal_feet, project_code, project_name, station_shifts!inner(work_date)")
    .gte("station_shifts.work_date", from).lte("station_shifts.work_date", to)
    .order("completed_at", { ascending: false }).order("id");

  const earlierQuery = supabase.rpc("unshifted_completions", { p_from: from, p_through: to })
    .select("id, station_shift_id, wall_id, wall_type, lineal_feet, project_code, project_name");
  const sharedQuery = supabase.from("shared_shift_manpower").select("*").gte("shift_date", from).lte("shift_date", to)
    .order("shift_date").order("shift_name");
  const [shiftResult, wallResult, earlierResult, shared] = await Promise.all([
    readPages((start, end) => shiftQuery.range(start, end)),
    readPages((start, end) => wallQuery.range(start, end)),
    readPages(async (start, end) => {
      const { data, error } = await earlierQuery.range(start, end);
      return { data: Array.isArray(data) ? data : null, error };
    }),
    readPages((start, end) => sharedQuery.range(start, end)),
  ]);
  const shifts = (shiftResult ?? []).map(({ profiles, ...shift }) => ({
    ...shift,
    station: (Array.isArray(profiles) ? profiles[0] : profiles)?.full_name ?? "Shop line",
  })) as ShiftRecord[];
  const completions = (wallResult ?? []) as ShiftCompletion[];
  const unavailable = shiftResult === null || wallResult === null || shared === null;
  const earlier = ((earlierResult ?? []) as ShiftCompletion[]).filter((wall) => matchesProject(wall, project));
  const earlierFeet = earlier.reduce((sum, wall) => sum + Number(wall.lineal_feet), 0);

  return (
    <AppShell profile={profile}>
      <section className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-black text-ink">Shift history</h1>
          <Link href="/dashboard" className="touch-target inline-flex items-center font-bold underline">Back to Dashboard</Link>
        </div>
        <form action="/dashboard/shifts" className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 font-bold">From <input key={from} className={inputClass} type="date" name="from" defaultValue={from} required /></label>
          <label className="grid gap-1 font-bold">Through <input key={to} className={inputClass} type="date" name="to" defaultValue={to} required /></label>
          <label className="grid min-w-40 flex-1 gap-1 font-bold">Project <input key={project} className={inputClass} name="project" defaultValue={project} placeholder="Name or code" /></label>
          <button className="touch-target rounded-md bg-ink px-5 font-bold text-white">Apply filters</button>
          <Link href="/dashboard/shifts" className="touch-target inline-flex items-center px-3 font-bold underline">Yesterday</Link>
        </form>
        {unavailable ? <p role="alert">Shift history could not load. Refresh to try again.</p> : shiftNames.map((name) => {
          const report = summarizeShift(shifts.filter((shift) => shift.shift_name === name), completions, project, shared ?? []);
          const rate = report.laborHours && report.laborHours > 0 ? report.feet / report.laborHours : null;
          return (
            <section key={name} className="grid gap-4 border-t border-slate-300 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-2xl font-black">{name} shift</h2>
                <p className="text-lg font-bold">{report.feet.toFixed(1)} LF / {report.count} walls / {rate === null ? "KPI unavailable" : rate.toFixed(2) + " LF per man-hour"}</p>
              </div>
              {report.sharedHours > 0 && <p className="text-steel">
                {report.splitUnknown ? "Shared labor covers more than one project." : `${report.sharedHours.toFixed(1)} shared man-hours`}
              </p>}
              {!report.rows.length ? <p className="text-steel">No recorded shifts for these filters.</p> : (
                <>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {report.wallTypes.map(([type, value]) => (
                      <p key={type}><strong>{type}</strong> {value.feet.toFixed(1)} LF / {value.count} walls</p>
                    ))}
                  </div>
                  {report.rows.map(({ shift, walls, feet, laborHours, sharedLabor }) => (
                    <div key={shift.id} className="grid gap-3 rounded-md border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-lg font-black">{shift.work_date} / {shift.station}</p>
                        <p className="font-bold">{feet.toFixed(1)} LF / {laborHours ? (feet / laborHours).toFixed(2) + " LF per direct man-hour" : sharedLabor ? "Labor shared across projects" : "Crew hours unavailable"}</p>
                      </div>
                      {manager && <StationShiftLabor shiftId={shift.id} crewCount={shift.crew_count} hours={shift.shift_hours} />}
                      {walls.length > 0 && (
                        <details className="text-sm">
                          <summary className="touch-target flex cursor-pointer items-center font-bold underline">Walls completed ({walls.length})</summary>
                          <div className="max-h-72 overflow-auto">
                            <table className="w-full min-w-max text-left">
                              <thead><tr><th className="p-2">Project</th><th className="p-2">Wall</th><th className="p-2">Type</th><th className="p-2 text-right">LF</th></tr></thead>
                              <tbody>{walls.map((wall) => (
                                <tr key={wall.id} className="border-t border-slate-100">
                                  <td className="p-2">{[wall.project_code, wall.project_name].filter(Boolean).join(" / ") || "Unknown project"}</td>
                                  <td className="p-2">{wall.wall_id}</td><td className="p-2">{wall.wall_type}</td>
                                  <td className="p-2 text-right">{Number(wall.lineal_feet).toFixed(1)}</td>
                                </tr>
                              ))}</tbody>
                            </table>
                          </div>
                        </details>
                      )}
                    </div>
                  ))}
                </>
              )}
            </section>
          );
        })}
        {earlierResult === null && <p role="alert">Unassigned completions could not load.</p>}
        {earlier.length > 0 && (
          <section className="grid gap-2 border-t border-slate-300 py-4">
            <h2 className="text-2xl font-black">Unassigned shift</h2>
            <p className="text-lg font-bold">{earlierFeet.toFixed(1)} LF / {earlier.length} walls</p>
            <p className="text-steel">These completions have no recorded Day or Night assignment.</p>
          </section>
        )}
      </section>
    </AppShell>
  );
}

async function readPages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const result: T[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await read(offset, offset + size - 1);
    if (error || !data) return null;
    result.push(...data);
    if (data.length < size) return result;
  }
}
