import { guard, json } from "@/lib/server/auth";
import { createUser, listUsers } from "@/lib/server/users";
import { projectIds } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req, "users"); if (g.res) return g.res;
  return json({ ok: true, users: await listUsers(), projects: await projectIds() });
}
export async function POST(req: Request) {
  const g = await guard(req, "users"); if (g.res) return g.res;
  const r = await createUser(g.user.email, await req.json().catch(() => ({})));
  return json(r.ok ? { ok: true, user: r.user, users: await listUsers() } : r, r.ok ? 201 : 400);
}
