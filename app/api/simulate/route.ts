import { guard, json } from "@/lib/server/auth";
import { simulate } from "@/lib/server/db";
import { audit } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "simulate"); if (g.res) return g.res;
  const b = await req.json().catch(() => ({}));
  const r = await simulate(String(b.pid ?? ""), Number(b.count) || 10);
  if (r.ok) await audit(g.user.email, "simulate", `${r.started} test respondents on ${b.pid}`);
  return json(r, r.ok ? 200 : 404);
}
