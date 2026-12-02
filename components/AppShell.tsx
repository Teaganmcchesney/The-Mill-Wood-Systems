import Link from "next/link";
import { BarChart3, ClipboardList, Factory, FileSearch, LogOut, Users, Warehouse } from "lucide-react";
import type { Profile } from "@/lib/types";
import { SignOutButton } from "@/components/SignOutButton";

export function AppShell({ profile, children, wide = false }: { profile: Profile | null; children: React.ReactNode; wide?: boolean }) {
  const canManage = profile?.role === "admin" || profile?.role === "supervisor";
  const canUseWorkTabs = canManage || profile?.can_operate_both_lines;
  const home = profile?.role === "assembly" ? "/drawings" : profile?.role === "shop_user" ? "/shop" : "/manpower";

  return (
    <main className="min-h-screen bg-[#f3f5f7]">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <Link href={home} className="flex items-center gap-3" aria-label="The Mill Wood Systems tracker">
            <img src="/brand/mill-mark.svg" alt="" className="brand-mark rounded-full bg-[#ffffff] p-1" />
            <span className="grid leading-none">
              <span className="text-xl font-black tracking-[0.18em] text-ink">THE MILL</span>
              <span className="text-xs font-black tracking-[0.32em] text-steel">WOOD SYSTEMS</span>
            </span>
          </Link>
          <nav className="flex items-center gap-2 overflow-x-auto">
            {canUseWorkTabs && <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/manpower">
              <Users size={24} /> Manpower
            </Link>}
            {profile?.role !== "assembly" && <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/shop">
              <Factory size={24} /> Shop
            </Link>}
            {(canUseWorkTabs || profile?.role === "assembly") && <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/drawings">
              <FileSearch size={24} /> Drawings
            </Link>}
            {canUseWorkTabs && <>
            <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/yard">
              <Warehouse size={24} /> Yard
            </Link>
            <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/dashboard">
              <BarChart3 size={24} /> Dashboard
            </Link>
            </>}
            {canManage &&
              <Link className="touch-target inline-flex items-center gap-2 rounded-md px-4 py-3 text-lg font-bold text-ink hover:bg-slate-100" href="/admin">
                <ClipboardList size={24} /> Admin
              </Link>
            }
            <SignOutButton>
              <LogOut size={22} /> Sign out
            </SignOutButton>
          </nav>
        </div>
      </header>
      <div className={wide ? "px-2 py-3 sm:px-4" : "mx-auto max-w-7xl px-5 py-6"}>{children}</div>
    </main>
  );
}
