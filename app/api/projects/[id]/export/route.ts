// CSV of every respondent in a project with status, timestamps and LOI.
import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { respondentsCsv } from "@/lib/server/db";
import { canSeeProject } from "@/lib/roles";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  if (!canSeeProject(g.user, id)) return json({ ok: false, error: "No access to this project." }, 403);
  const csv = await respondentsCsv(id, g.user);
  if (csv === null) return json({ ok: false, error: "Unknown project" }, 404);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${id}-respondents.csv"`, "Cache-Control": "no-store" } });
}
