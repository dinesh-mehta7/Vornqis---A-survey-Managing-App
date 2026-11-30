import { canSeeProject } from "@/lib/roles";
import { guard, json } from "@/lib/server/auth";
import { respondentCountsForRange, snapshotFor } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

export async function POST(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  const body = await req.json().catch(() => null) as { ids?: unknown; from?: unknown; to?: unknown } | null;
  if (!body || !Array.isArray(body.ids) || body.ids.length > 2000 || body.ids.some((id) => typeof id !== "string")) return json({ ok: false, error: "Choose the projects to export." }, 400);
  const from = body.from === "" || body.from == null ? null : body.from;
  const to = body.to === "" || body.to == null ? null : body.to;
  if ((from !== null && !isDate(from)) || (to !== null && !isDate(to)) || (from && to && String(from) > String(to))) return json({ ok: false, error: "Choose a valid date range." }, 400);
  const ids = [...new Set(body.ids as string[])];
  if (ids.some((id) => !canSeeProject(g.user, id))) return json({ ok: false, error: "You do not have access to one or more projects." }, 403);
  const snapshot = await snapshotFor(g.user);
  const projects = snapshot.projects.filter((p) => ids.includes(p.id));
  const counts = await respondentCountsForRange(projects.map((p) => p.id), from as string | null, to as string | null);
  return json({ ok: true, projects: projects.map((p) => ({ ...p, ...(counts[p.id] ?? { completes: 0, terminates: 0, overquota: 0, securityTerminates: 0, capturedLoi: 0 }) })) });
}