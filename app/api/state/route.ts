import { guard, json } from "@/lib/server/auth";
import { snapshotFor } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  return json(await snapshotFor(g.user));
}
