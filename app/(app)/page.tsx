"use client";
// "/" is role-aware: employees get their personal survey dashboard, everyone else the fieldwork dashboard.
import { useAuth } from "@/components/auth";
import { EmployeeHome } from "@/components/employee/home";
import { Fieldwork } from "@/components/dashboard/fieldwork";

export default function Home() {
  const { user } = useAuth();
  return user.role === "employee" ? <EmployeeHome /> : <Fieldwork />;
}
