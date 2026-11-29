import { redirect } from "next/navigation";
import { can } from "@/lib/roles";
import { userFromCookies } from "@/lib/server/auth";
import { AdminConsole } from "@/components/admin/console";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const u = await userFromCookies();
  if (!u || !can(u.role, "users")) redirect("/");
  return <AdminConsole />;
}
