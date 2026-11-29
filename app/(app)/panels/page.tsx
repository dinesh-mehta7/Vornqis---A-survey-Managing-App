import { redirect } from "next/navigation";
import { can } from "@/lib/roles";
import { userFromCookies } from "@/lib/server/auth";
import { PanelsConsole } from "@/components/panels/console";

export const dynamic = "force-dynamic";

// Admin and project manager: save each panel company's redirect URLs once, reuse them on every project.
export default async function PanelsPage() {
  const u = await userFromCookies();
  if (!u || !can(u.role, "panel.write")) redirect("/");
  return <PanelsConsole />;
}
