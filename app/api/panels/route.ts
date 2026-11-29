// Panel companies and their saved redirect URLs. Admin and manager manage them; everyone else is refused.
import { guard, json } from "@/lib/server/auth";
import { listPanels } from "@/lib/server/panels";
import { savePanel } from "@/lib/server/panel-admin";
import { snapshotFor } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req, "panel.write"); if (g.res) return g.res;
  return json({ ok: true, panels: await listPanels() });
}

/** Create (no id) or edit (with id) a panel company. */
export async function POST(req: Request) {
  const g = await guard(req, "panel.write"); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid body" }, 400);
  const r = await savePanel(g.user.email, body);
  return json(r.ok ? { ok: true, id: r.id, created: r.created, snapshot: await snapshotFor(g.user) } : r, r.ok ? 200 : 400);
}
