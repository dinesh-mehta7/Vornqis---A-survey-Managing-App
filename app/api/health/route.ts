// Unauthenticated liveness probe for Docker / load balancers. Reveals nothing but "up".
import { projectIds } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  await projectIds();
  return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
