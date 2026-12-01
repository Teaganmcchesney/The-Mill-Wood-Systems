import { redirect } from "next/navigation";
import { getSessionWithProfile } from "@/lib/data";

export default async function HomePage() {
  const { profile } = await getSessionWithProfile();
  if (!profile) redirect("/login");
  if (profile.role === "assembly") redirect("/drawings");
  if (profile.role === "shop_user") redirect("/shop");
  redirect("/manpower");
}
