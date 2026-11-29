import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

// Employees only have their own dashboard; the live monitor is for admins, managers and companies.
export default async function MonitorLayout({ children }: { children: React.ReactNode }) {
  const u = await userFromCookies();
  if (!u || u.role === "employee") redirect("/");
  return <>{children}</>;
}
