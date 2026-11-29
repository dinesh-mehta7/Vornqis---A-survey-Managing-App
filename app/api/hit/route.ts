// Server-to-server postback for platforms that call a URL instead of redirecting the respondent.
import { clientIp, json, rateLimited, userFromRequest } from "@/lib/server/auth";
import { endRedirect, recordEnd } from "@/lib/server/db";
import { can } from "@/lib/roles";
import { timingSafeEqual } from "node:crypto";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function handle(req: Request) {
  const ip = clientIp(req);
  if (ip && rateLimited(`hit:${ip}`, 600, 60_000)) return json({ ok: false, error: "Rate limit" }, 429);
  const q = new URL(req.url).searchParams;
  let b: Record<string, unknown> = {};
  if (req.method === "POST") b = await req.json().catch(() => ({}));
  const get = (k: string) => (q.get(k) ?? (b[k] != null ? String(b[k]) : null));

  const secret = process.env.HIT_SECRET;
  if (secret) {
    const given = req.headers.get("x-surveyhub-key") ?? get("key") ?? "";
    const u = await userFromRequest(req);
    if (!same(given, secret) && !(u && can(u.role, "simulate"))) return json({ ok: false, error: "Missing or wrong key." }, 401);
  }
  const r = await recordEnd(get("pid"), get("status"), get("rid"), get("loi"));
  // Say where the panel redirect would send the respondent, so an admin's test shows whether the panel URLs are set up.
  const to = r.code === "invalid" ? null : await endRedirect(get("pid"), get("status"), get("rid")).catch(() => null);
  return json(to ? { ...r, redirectTo: to, body: `${r.body} Panel redirect: ${to}` } : r, r.code === "invalid" ? 400 : 200);
}
export const GET = handle;
export const POST = handle;
