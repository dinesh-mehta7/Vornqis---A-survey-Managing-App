import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell";
import { userFromCookies } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await userFromCookies();
  if (!user) redirect("/login");
  return <AppShell user={user}>{children}</AppShell>;
}
