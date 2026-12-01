import { redirect } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { AdminPanel } from "@/components/AdminPanel";
import { getReferenceData, getSessionWithProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase-server";

export default async function AdminPage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (profile.role === "shop_user") redirect("/shop");

  const supabase = createClient();
  const [{ projects, lines, pages }, { data: walls }] = await Promise.all([
    getReferenceData(),
    supabase.from("wall_panels").select("*").order("sort_order")
  ]);

  return (
    <AppShell profile={profile}>
      <Link href="/admin/drawings" className="touch-target mb-4 inline-flex items-center font-bold text-ink underline">
        Manage wall drawings
      </Link>
      <AdminPanel projects={projects} lines={lines} pages={pages} walls={walls ?? []} />
    </AppShell>
  );
}
