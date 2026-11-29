import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";
import { MoneyTrackConsole } from "@/components/finance/console";

export const dynamic = "force-dynamic";

// Admin and project manager: project payments, payroll and operating expenses.
export default async function EmployeesPage() {
  const u = await userFromCookies();
  if (!u || (u.role !== "admin" && u.role !== "manager")) redirect("/");
  return <MoneyTrackConsole />;
}
