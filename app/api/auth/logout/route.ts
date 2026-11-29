import { clearCookie, json, userFromRequest } from "@/lib/server/auth";
import { audit } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const u = await userFromRequest(req);
  if (u) await audit(u.email, "logout", "Signed out");
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(req) });
}
