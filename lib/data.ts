import { createClient } from "@/lib/supabase-server";
import type { Profile } from "@/lib/types";

export async function getSessionWithProfile() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, production_line_id")
    .eq("id", user.id)
    .single();

  return {
    user,
    profile: profile
      ? {
          ...profile,
          role: profile.role === "shop_user" && user.app_metadata?.app_access === "assembly" ? "assembly" : profile.role,
          can_operate_both_lines: profile.role === "shop_user" && user.app_metadata?.app_access === "line_operator",
        } as Profile
      : null,
  };
}

export async function getReferenceData() {
  const supabase = createClient();
  const [{ data: projects }, { data: lines }, { data: pages }] = await Promise.all([
    supabase.from("projects").select("*").order("created_at", { ascending: false }),
    supabase.from("production_lines").select("*").order("sort_order"),
    supabase.from("pdf_pages").select("*").order("page_number")
  ]);

  return { projects: projects ?? [], lines: lines ?? [], pages: pages ?? [] };
}
