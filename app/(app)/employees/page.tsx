import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";
import { MoneyTrackConsole } from "@/components/finance/console";

export const dynamic = "force-dynamic";

// Admin and manager: survey payments, employee salaries, and expenses.
export default async function EmployeesPage() {
  const u = await userFromCookies();
  if (!u || (u.role !== "admin" && u.role !== "manager")) redirect("/");
  return <MoneyTrackConsole />;
}
