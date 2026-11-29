// Step 2 of the flow: the company's active survey link arrives. Saving it makes the survey live; nothing else to do.
import { safeDecode } from "@/lib/links";
import { guard, json, rateLimited } from "@/lib/server/auth";
import { snapshotFor } from "@/lib/server/db";
import { attachLink } from "@/lib/server/surveys";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "survey.create"); if (g.res) return g.res;
  if (rateLimited(`attach:${g.user.id}`, 30, 60_000)) return json({ ok: false, error: "Too many requests. Wait a minute." }, 429);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid body" }, 400);
  const r = await attachLink(g.user, safeDecode((await ctx.params).id), body);
  return json(r.ok ? { ok: true, ridParam: r.ridParam, check: r.check, snapshot: await snapshotFor(g.user) } : r, r.ok ? 200 : 400);
}
