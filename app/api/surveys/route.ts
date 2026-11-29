// Step 1 of the flow: create a survey. The reply carries its ID (and the fresh snapshot); the four redirect URLs follow from the ID.
import { guard, json } from "@/lib/server/auth";
import { snapshotFor } from "@/lib/server/db";
import { createSurvey } from "@/lib/server/surveys";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "survey.create"); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid body" }, 400);
  const r = await createSurvey(g.user, body);
  return json(r.ok ? { ok: true, id: r.id, snapshot: await snapshotFor(g.user) } : r, r.ok ? 201 : 400);
}
