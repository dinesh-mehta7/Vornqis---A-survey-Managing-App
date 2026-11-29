import { guard, json, rateLimited, sessionCookie, signSession } from "@/lib/server/auth";
import { changeOwnPassword } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  if (rateLimited(`pw:${g.user.id}`, 10, 15 * 60_000)) return json({ ok: false, error: "Too many attempts. Try again later." }, 429);
  const b = await req.json().catch(() => ({}));
  const r = await changeOwnPassword(g.user.id, String(b.current ?? ""), String(b.next ?? ""));
  if (!r.ok) return json(r, 400);
  const { token, maxAge } = await signSession(r.user);
  return json({ ok: true, user: r.user }, 200, { "Set-Cookie": sessionCookie(token, maxAge, req) });
}
