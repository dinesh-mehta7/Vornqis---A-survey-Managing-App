import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { listRespondents } from "@/lib/server/db";
import { canSeeProject } from "@/lib/roles";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  if (id !== "all" && !canSeeProject(g.user, id)) return json({ ok: false, error: "No access to this project." }, 403);
  const q = new URL(req.url).searchParams;
  return json(await listRespondents(id, { status: q.get("status") ?? undefined, q: q.get("q") ?? undefined, limit: Number(q.get("limit")) || 200 }, g.user));
}
