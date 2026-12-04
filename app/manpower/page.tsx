import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ShiftStart } from "@/components/ShiftStart";
import { getSessionWithProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase-server";
import { validDate } from "@/lib/shift-dates";

export default async function ManpowerPage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (profile.role === "shop_user" && !profile.can_operate_both_lines) redirect("/shop");

  const supabase = createClient();
  const [today, current] = await Promise.all([
    supabase.rpc("shop_work_date"),
    profile.can_operate_both_lines ? supabase.rpc("current_station_shift") : Promise.resolve({ data: null, error: null }),
  ]);
  if (today.error || !validDate(today.data) || current.error) {
    return <AppShell profile={profile}><p role="alert">The shift date could not load. Refresh to try again.</p></AppShell>;
  }
  const station = current.data
    ? await supabase.from("station_shifts").select("work_date, shift_name").eq("id", current.data).maybeSingle()
    : { data: null, error: null };
  const date = station.data?.work_date ?? today.data;
  const [{ data: lines, error: lineError }, { data: shiftManpower, error: manpowerError }, shared] = await Promise.all([
    supabase.from("production_lines").select("*").order("sort_order"),
    supabase.from("shift_manpower").select("*").eq("shift_date", date),
    supabase.from("shared_shift_manpower").select("*").eq("shift_date", date),
  ]);

  return (
    <AppShell profile={profile}>
      {lineError || manpowerError || station.error || shared.error
        ? <p role="alert">Manpower could not load. Refresh to try again.</p>
        : <ShiftStart date={date} initialShift={station.data?.shift_name ?? "Day"} lines={lines ?? []}
            shiftManpower={shiftManpower ?? []} sharedManpower={shared.data ?? []} />}
    </AppShell>
  );
}
