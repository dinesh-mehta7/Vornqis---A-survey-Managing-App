import { guard, json } from "@/lib/server/auth";
import { listAudit } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req, "audit"); if (g.res) return g.res;
  return json({ ok: true, entries: await listAudit(Number(new URL(req.url).searchParams.get("limit")) || 300) });
}
