// CSV of unique tracked links, one per invited respondent.
import { guard, json } from "@/lib/server/auth";
import { linksCsv } from "@/lib/server/db";
import { cleanBase, safeDecode } from "@/lib/links";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "links"); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  const url = new URL(req.url);
  const csv = await linksCsv(id, cleanBase(url.searchParams.get("base")) || cleanBase(process.env.APP_URL) || url.origin);
  if (csv === null) return json({ ok: false, error: "Unknown project" }, 404);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${id}-links.csv"` } });
}
