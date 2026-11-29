import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { snapshotFor } from "@/lib/server/db";
import { deletePanel } from "@/lib/server/panel-admin";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "panel.delete"); if (g.res) return g.res;
  const r = await deletePanel(g.user.email, safeDecode((await ctx.params).id));
  return json(r.ok ? { ok: true, snapshot: await snapshotFor(g.user) } : r, r.ok ? 200 : 400);
}
