// CSV of every respondent in a project with status, timestamps and LOI.
import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { respondentsWorkbook } from "@/lib/server/db";
import { canSeeProject } from "@/lib/roles";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  if (!canSeeProject(g.user, id)) return json({ ok: false, error: "No access to this project." }, 403);
  const q = new URL(req.url).searchParams;
  const from = q.get("from"), to = q.get("to");
  const isDate = (v: string | null) => {
    if (!v) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(`${v}T00:00:00.000Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  };
  if (!isDate(from) || !isDate(to) || (from && to && from > to)) return json({ ok: false, error: "Choose a valid date range." }, 400);
  const workbook = await respondentsWorkbook(id, g.user, { from, to });
  if (workbook === null) return json({ ok: false, error: "Unknown project" }, 404);
  const filenameId = id.replace(/[^A-Za-z0-9_-]/g, "_");
  return new Response(new Uint8Array(workbook), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filenameId}-respondents${from || to ? `-${from || "start"}-to-${to || "today"}` : ""}.xlsx"`, "Cache-Control": "no-store" } });
}
