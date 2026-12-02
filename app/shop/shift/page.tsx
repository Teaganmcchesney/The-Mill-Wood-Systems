import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ChooseStationShift } from "@/components/ChooseStationShift";
import { getSessionWithProfile } from "@/lib/data";
import { previousDate, validDate } from "@/lib/shift-dates";
import { createClient } from "@/lib/supabase-server";

export default async function ShiftChooserPage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (!profile.can_operate_both_lines) redirect("/shop");
  const supabase = createClient();
  const [current, date] = await Promise.all([
    supabase.rpc("current_station_shift"), supabase.rpc("shop_work_date"),
  ]);
  if (current.data) redirect("/shop");
  const today = date.data;
  if (current.error || date.error || !validDate(today)) {
    return <AppShell profile={profile}><p role="alert">Shift setup could not load. Refresh to try again.</p></AppShell>;
  }
  return (
    <AppShell profile={profile}>
      <ChooseStationShift station={profile.full_name} today={today} yesterday={previousDate(today)} />
    </AppShell>
  );
}
