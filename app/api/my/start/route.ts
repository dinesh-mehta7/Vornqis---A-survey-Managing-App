// Employee: start an approved survey. Returns the tracked entry path to open; the survey link itself never reaches the browser.
import { guard, json, rateLimited } from "@/lib/server/auth";
import { startSurvey } from "@/lib/server/surveys";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "survey.take"); if (g.res) return g.res;
  if (rateLimited(`start:${g.user.id}`, 30, 60_000)) return json({ ok: false, error: "Too many requests. Wait a moment." }, 429);
  const b = await req.json().catch(() => ({}));
  const r = await startSurvey(g.user, b.pid);
  return json(r, r.ok ? 200 : 400);
}
