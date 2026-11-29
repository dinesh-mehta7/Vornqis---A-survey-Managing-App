import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";
import { EmployeesConsole } from "@/components/employee/console";

export const dynamic = "force-dynamic";

// Admin and project manager: who the employees are and how their surveys are going.
export default async function EmployeesPage() {
  const u = await userFromCookies();
  if (!u || (u.role !== "admin" && u.role !== "manager")) redirect("/");
  return <EmployeesConsole />;
}
