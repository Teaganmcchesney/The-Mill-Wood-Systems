import { redirect } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DashboardCharts } from "@/components/DashboardCharts";
import { getSessionWithProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase-server";
import { mondayOfWeek, validDate } from "@/lib/shift-dates";

export default async function DashboardPage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (profile.role === "shop_user" && !profile.can_operate_both_lines) redirect("/shop");

  const supabase = createClient();
  const { data: today } = await supabase.rpc("shop_work_date");
  if (!validDate(today)) return <AppShell profile={profile}><p role="alert">Shop date could not load.</p></AppShell>;
  const start = [today.slice(0, 7) + "-01", mondayOfWeek(today)].sort()[0];
  const query = supabase
      .from("completion_logs")
      .select("*, production_lines(name), wall_panels(projects(code, name)), station_shifts(work_date, shift_name)")
      .gte("completed_at", start + "T00:00:00Z")
      .order("completed_at", { ascending: false }).order("id");
  async function readCompletions() {
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await query.range(offset, offset + pageSize - 1);
      if (error || !data) return null;
      rows.push(...data);
      if (data.length < pageSize) return rows;
    }
  }
  const [completions, { data: walls }, { data: lines }, { data: shiftManpower }, shared] = await Promise.all([
    readCompletions(),
    supabase.from("wall_panels").select("wall_type, lineal_feet, status, production_lines(name), projects(code, name)"),
    supabase.from("production_lines").select("*").order("sort_order"),
    supabase.from("shift_manpower").select("*").gte("shift_date", start).order("shift_date", { ascending: false }),
    supabase.from("shared_shift_manpower").select("*").gte("shift_date", start),
  ]);

  return (
    <AppShell profile={profile}>
      <Link href="/dashboard/shifts" className="touch-target mb-4 inline-flex items-center rounded-md bg-ink px-5 text-lg font-bold text-white">
        Shift history
      </Link>
      {completions === null || shared.error ? <p role="alert">Production results could not load. Refresh to try again.</p>
        : <DashboardCharts completions={completions} walls={walls ?? []} lines={lines ?? []}
            shiftManpower={shiftManpower ?? []} sharedManpower={shared.data ?? []} today={today} />}
    </AppShell>
  );
}
