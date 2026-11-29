import { guard, json } from "@/lib/server/auth";
import { deleteUser, listUsers, updateUser } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const g = await guard(req, "users"); if (g.res) return g.res;
  const r = await updateUser(g.user.id, (await ctx.params).id, await req.json().catch(() => ({})));
  return json(r.ok ? { ok: true, users: await listUsers() } : r, r.ok ? 200 : 400);
}
export async function DELETE(req: Request, ctx: Ctx) {
  const g = await guard(req, "users"); if (g.res) return g.res;
  const r = await deleteUser(g.user.id, (await ctx.params).id);
  return json(r.ok ? { ok: true, users: await listUsers() } : r, r.ok ? 200 : 400);
}
