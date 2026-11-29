import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { snapshotFor } from "@/lib/server/db";
import { startAwardedProject } from "@/lib/server/surveys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "survey.create");
  if (g.res) return g.res;
  const result = await startAwardedProject(g.user, safeDecode((await ctx.params).id));
  return json({ ...result, snapshot: await snapshotFor(g.user) }, result.ok ? 200 : 400);
}
