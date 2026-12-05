// The public address redirect URLs are built from. APP_URL wins; otherwise the address of this request (behind a proxy: the forwarded one).
import { cleanBase } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const fromEnv = cleanBase(process.env.APP_URL || (vercelHost ? `https://${vercelHost}` : ""));
  const trust = process.env.TRUST_PROXY === "1";
  const host = (trust && req.headers.get("x-forwarded-host")) || req.headers.get("host") || new URL(req.url).host;
  const proto = (trust && req.headers.get("x-forwarded-proto")) || new URL(req.url).protocol.replace(":", "");
  return json({ ok: true, appUrl: fromEnv, requestUrl: cleanBase(`${proto}://${host}`), configured: !!fromEnv });
}
