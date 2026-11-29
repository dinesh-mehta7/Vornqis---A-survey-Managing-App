import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { deleteProject, snapshotFor } from "@/lib/server/db";
import { audit, dropProjectAccess } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "project.delete"); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  await Promise.all([deleteProject(id), dropProjectAccess(id)]);
  await audit(g.user.email, "project.delete", id);
  return json({ ok: true, snapshot: await snapshotFor(g.user) });
}
