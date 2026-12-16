import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AssemblyDrawings } from "@/components/AssemblyDrawings";
import { getSessionWithProfile } from "@/lib/data";
import { isMaterialPage } from "@/lib/drawing-pages";
import { createClient } from "@/lib/supabase-server";

function first<T>(value: T | T[] | null) {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function DrawingsPage({ searchParams }: { searchParams: { wall?: string } }) {
  const { user, profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "shop_user" && !profile.can_operate_both_lines) redirect("/shop");
  const canReview = profile.role === "admin" || profile.role === "supervisor"
    || (profile.can_operate_both_lines && user?.email?.toLowerCase() === "line1@themillwoodsystems.com");

  const supabase = createClient();
  const query = supabase.from("wall_panels")
    .select("id, wall_id, status, project_id, level, projects(code, name)")
    .not("pdf_page_id", "is", null)
    .order("project_id").order("level").order("sort_order").order("id");
  const choices = [];
  let unavailable = false;
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await query.range(offset, offset + size - 1);
    if (error || !data) {
      unavailable = true;
      break;
    }
    choices.push(...data.map((wall) => ({
      id: wall.id,
      label: wall.wall_id,
      complete: wall.status === "complete",
      projectId: wall.project_id,
      projectLabel: [first(wall.projects)?.code, first(wall.projects)?.name].filter(Boolean).join(" / "),
      level: wall.level,
    })));
    if (data.length < size) break;
  }
  const selectedId = choices.find((wall) => wall.id === searchParams.wall)?.id ?? choices[0]?.id ?? "";
  let drawing = null;
  let material = null;
  let note = null;
  let materialUnavailable = false;
  if (!unavailable && selectedId) {
    const { data, error } = await supabase.from("wall_panels")
      .select("project_id, pdf_pages(level, page_number, image_url), wall_notes(note_text, markup_data)")
      .eq("id", selectedId)
      .single();
    unavailable = Boolean(error);
    drawing = first(data?.pdf_pages ?? null);
    note = first(data?.wall_notes ?? null);
    if (drawing && data) {
      const { data: next, error: pageError } = await supabase.from("pdf_pages")
        .select("id, page_number, image_url")
        .eq("project_id", data.project_id)
        .eq("level", drawing.level)
        .eq("page_number", drawing.page_number + 1)
        .maybeSingle();
      materialUnavailable = Boolean(pageError);
      if (next) {
        const { count, error: wallError } = await supabase.from("wall_panels")
          .select("id", { count: "exact", head: true })
          .eq("pdf_page_id", next.id);
        materialUnavailable = Boolean(wallError);
        if (!wallError && isMaterialPage(drawing, next, Boolean(count))) material = next;
      }
    }
  }

  return (
    <AppShell profile={profile} wide>
      {unavailable ? <p role="alert">Drawings could not load. Refresh to try again.</p> : (
        <AssemblyDrawings
          choices={choices}
          reviewerId={canReview ? profile.id : undefined}
          selectedId={selectedId}
          drawing={drawing?.image_url}
          material={material?.image_url}
          materialUnavailable={materialUnavailable}
          note={note}
        />
      )}
    </AppShell>
  );
}
