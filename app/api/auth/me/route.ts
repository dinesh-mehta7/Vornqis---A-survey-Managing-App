import { guard, json } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  return json({ ok: true, user: g.user });
}
