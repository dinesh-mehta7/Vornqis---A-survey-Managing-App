import { clearCookie, clientIp, json, rateLimited, sessionCookie, signSession } from "@/lib/server/auth";
import { authenticate } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (ip && rateLimited(`login:${ip}`, 30, 60_000)) return json({ ok: false, error: "Too many requests. Slow down." }, 429);
  const b = await req.json().catch(() => ({}));
  const r = await authenticate(String(b.email ?? ""), String(b.password ?? ""), ip);
  if (!r.ok) return json({ ok: false, error: r.error }, r.status, { "Set-Cookie": clearCookie(req) });
  const { token, maxAge } = await signSession(r.user);
  return json({ ok: true, user: r.user }, 200, { "Set-Cookie": sessionCookie(token, maxAge, req) });
}
