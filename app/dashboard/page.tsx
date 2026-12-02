import { redirect } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DashboardCharts } from "@/components/DashboardCharts";
import { getSessionWithProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase-server";

export default async function DashboardPage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (profile.role === "shop_user" && !profile.can_operate_both_lines) redirect("/shop");

  const supabase = createClient();
  const monthStart = startOfMonthIso();
  const [{ data: completions }, { data: walls }, { data: lines }, { data: shiftManpower }] = await Promise.all([
    supabase
      .from("completion_logs")
      .select("*, production_lines(name), wall_panels(projects(code, name))")
      .gte("completed_at", monthStart)
      .order("completed_at", { ascending: false }),
    supabase.from("wall_panels").select("wall_type, lineal_feet, status, production_lines(name), projects(code, name)"),
    supabase.from("production_lines").select("*").order("sort_order"),
    supabase.from("shift_manpower").select("*").gte("shift_date", monthStart.slice(0, 10)).order("shift_date", { ascending: false })
  ]);

  return (
    <AppShell profile={profile}>
      <Link href="/dashboard/shifts" className="touch-target mb-4 inline-flex items-center rounded-md bg-ink px-5 text-lg font-bold text-white">
        Shift history
      </Link>
      <DashboardCharts completions={completions ?? []} walls={walls ?? []} lines={lines ?? []} shiftManpower={shiftManpower ?? []} />
    </AppShell>
  );
}

function startOfMonthIso() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}
