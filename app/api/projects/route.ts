import { guard, json } from "@/lib/server/auth";
import { saveProject, snapshotFor } from "@/lib/server/db";
import { audit } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "project.write"); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid body" }, 400);
  const r = await saveProject(body);
  if (r.ok) await audit(g.user.email, r.created ? "project.create" : "project.update", `${r.id} · ${String(body.name ?? "").slice(0, 80)}`);
  return json({ ok: r.ok, error: r.error, snapshot: await snapshotFor(g.user) }, r.ok ? 200 : 400);
}
