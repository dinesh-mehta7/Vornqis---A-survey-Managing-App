import { guard, json } from "@/lib/server/auth";
import { inspectSurveyLink } from "@/lib/server/linkcheck";
import { validSurveyUrl } from "@/lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "survey.create"); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  const url = String(body?.url ?? "").trim();
  if (!validSurveyUrl(url)) return json({ ok: false, error: "Enter a valid public http(s) survey link." }, 400);
  try {
    const details = await inspectSurveyLink(url);
    return json({ ok: true, details });
  } catch {
    // Login walls, bot protection and JavaScript-only survey apps often hide their page title.
    return json({ ok: true, details: { title: "", description: "", finalUrl: url } });
  }
}
