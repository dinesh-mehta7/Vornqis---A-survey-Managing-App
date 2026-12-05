import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

// Employees have their own dashboard; live monitoring is for admins and managers.
export default async function MonitorLayout({ children }: { children: React.ReactNode }) {
  const u = await userFromCookies();
  if (!u || u.role === "employee") redirect("/");
  return <>{children}</>;
}
