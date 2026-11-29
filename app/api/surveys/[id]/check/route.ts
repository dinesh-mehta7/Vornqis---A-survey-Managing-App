// Re-test whether the saved company link is reachable (server-side, SSRF-guarded).
import { safeDecode } from "@/lib/links";
import { guard, json, rateLimited } from "@/lib/server/auth";
import { runLinkCheck } from "@/lib/server/surveys";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "survey.create"); if (g.res) return g.res;
  if (rateLimited(`linkcheck:${g.user.id}`, 20, 60_000)) return json({ ok: false, error: "Too many checks. Wait a minute." }, 429);
  const r = await runLinkCheck(g.user, safeDecode((await ctx.params).id));
  return json(r, r.ok ? 200 : 404);
}
