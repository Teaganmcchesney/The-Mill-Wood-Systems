import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ShopQueue } from "@/components/ShopQueue";
import { getSessionWithProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase-server";

export default async function ShopPage({
  searchParams,
}: {
  searchParams: { line?: string; project?: string };
}) {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");

  const supabase = createClient();
  let shiftId: string | null = null;
  if (profile.can_operate_both_lines) {
    const shift = await supabase.rpc("current_station_shift");
    if (shift.error) return <AppShell profile={profile}><p role="alert">Your shift could not load. Refresh to try again.</p></AppShell>;
    if (!shift.data) redirect("/shop/shift");
    shiftId = shift.data;
  }
  const [{ data: lines }, { data: projects }] = await Promise.all([
    supabase.from("production_lines").select("*").order("sort_order"),
    supabase.from("projects").select("*").order("code"),
  ]);
  const activeLineId =
    searchParams.line ?? profile.production_line_id ?? lines?.[0]?.id ?? "";
  const activeProjectId = searchParams.project ?? "all";

  if (!activeLineId) {
    return (
      <AppShell profile={profile}>
        <section className="rounded-md bg-white p-10 text-center shadow-touch">
          <h1 className="text-3xl font-black text-ink">
            No production lines found
          </h1>
          <p className="mt-2 text-xl text-steel">
            Add Sheathed and Interior lines in Supabase, then refresh this page.
          </p>
        </section>
      </AppShell>
    );
  }

  const wallQuery = supabase
    .rpc("production_queue", {
      p_line: activeLineId,
      p_project: activeProjectId === "all" ? null : activeProjectId,
    })
    .select(
      "*, production_lines(name), pdf_pages(page_number, image_url), projects(name, code), wall_notes(note_text, markup_data), bundle_panels(bundles(id,bundle_id,production_order))",
    );

  let completedWallQuery = supabase
    .from("wall_panels")
    .select(
      "*, production_lines(name), pdf_pages(page_number, image_url), projects(name, code), wall_notes(note_text, markup_data), bundle_panels(bundles(id,bundle_id,production_order))",
    )
    .eq("production_line_id", activeLineId)
    .eq("status", "complete")
    .order("updated_at", { ascending: false })
    .limit(1);

  if (activeProjectId !== "all") {
    completedWallQuery = completedWallQuery.eq("project_id", activeProjectId);
  }

  // Keep the full queue available so a bundle past the default API limit remains selectable.
  async function loadQueue() {
    const size = 500;
    const first = await wallQuery.range(0, size - 1);
    if (first.error || !first.data) return first;
    const walls = [...first.data];
    let count = first.data.length;
    while (count === size) {
      const next = await wallQuery.range(walls.length, walls.length + size - 1);
      if (next.error || !next.data) return next;
      walls.push(...next.data);
      count = next.data.length;
    }
    return { data: walls, error: null };
  }
  const [{ data: walls, error }, { data: completedWalls }, stationResult, { data: activeShift }] = await Promise.all([
    loadQueue(),
    completedWallQuery,
    profile.can_operate_both_lines
      ? supabase.from("active_station_bundles").select("operator_id, production_line_id, bundle_id")
      : Promise.resolve({ data: [], error: null }),
    shiftId
      ? supabase.from("station_shifts").select("shift_name, work_date").eq("id", shiftId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return (
    <AppShell profile={profile}>
      {error || stationResult.error ? <p role="alert">The production queue could not load. Refresh to try again.</p> : <ShopQueue
        key={activeLineId + "|" + activeProjectId}
        profile={profile}
        lines={lines ?? []}
        projects={projects ?? []}
        activeLineId={activeLineId}
        activeProjectId={activeProjectId}
        walls={walls ?? []}
        stations={stationResult.data ?? []}
        activeShift={activeShift}
        lastCompletedWall={completedWalls?.[0] ?? null}
      />}
    </AppShell>
  );
}
