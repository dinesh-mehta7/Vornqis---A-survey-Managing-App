// Sessions, request guards, CSRF check and rate limiting. Node runtime only.
// Updated to use async sessionSecret() and tokenVersion() from Prisma-backed users.ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { can, type Action } from "../roles";
import type { Role, User } from "../types";
import { getStoredUser, sessionSecret, tokenVersion } from "./users";

export const COOKIE = "sh_session";
const HOURS = Math.max(1, Number(process.env.SESSION_HOURS) || 24 * 7);
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const mac = async (body: string) => createHmac("sha256", await sessionSecret()).update(body).digest("base64url");

export async function signSession(user: User): Promise<{ token: string; maxAge: number }> {
  const maxAge = HOURS * 3600;
  const body = b64(JSON.stringify({ u: user.id, e: Math.floor(Date.now() / 1000) + maxAge, t: await tokenVersion(user.id) }));
  return { token: `${body}.${await mac(body)}`, maxAge };
}

export async function userFromToken(token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(await mac(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { u: string; e: number; t: number };
    if (p.e < Date.now() / 1000) return null;
    const u = await getStoredUser(p.u);
    if (!u || !u.active || p.t !== u.tokenVersion) return null;
    return {
      id: u.id, name: u.name, email: u.email, role: u.role as Role,
      active: u.active, mustChange: u.mustChange, projectIds: u.projectIds,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    };
  } catch { return null; }
}

const readCookie = (header: string | null) => header?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
export const userFromRequest = (req: Request) => userFromToken(readCookie(req.headers.get("cookie")));
export async function userFromCookies() { return userFromToken((await cookies()).get(COOKIE)?.value); }

const secure = (req: Request) => process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "1" : (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
export const sessionCookie = (token: string, maxAge: number, req: Request) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? "; Secure" : ""}`;
export const clearCookie = (req: Request) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(req) ? "; Secure" : ""}`;

// ── Request helpers ──────────────────────────────────────────────────────────
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
export function clientIp(req: Request): string | null {
  if (!TRUST_PROXY) return null;
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || null;
}

export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

function sameOrigin(req: Request) {
  const o = req.headers.get("origin"); if (!o) return true;
  try { const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host"); return !host || new URL(o).host === host; } catch { return false; }
}

export type Guarded = { user: User; res?: undefined } | { user?: undefined; res: Response };
export async function guard(req: Request, need?: Action | Role[]): Promise<Guarded> {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !sameOrigin(req)) return { res: json({ ok: false, error: "Cross-site request blocked." }, 403) };
  const user = await userFromRequest(req);
  if (!user) return { res: json({ ok: false, error: "Not signed in." }, 401) };
  if (user.mustChange && !new URL(req.url).pathname.startsWith("/api/auth/")) return { res: json({ ok: false, error: "Change your password first." }, 403) };
  const allowed = !need ? true : Array.isArray(need) ? need.includes(user.role) : can(user.role, need);
  return allowed ? { user } : { res: json({ ok: false, error: "You do not have permission to do that." }, 403) };
}

// ── Rate limiting ─────────────────────────────────────────────────────────────
const buckets = new Map<string, { n: number; reset: number }>();
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const t = Date.now(); let b = buckets.get(key);
  if (!b || b.reset < t) { b = { n: 0, reset: t + windowMs }; buckets.set(key, b); }
  if (buckets.size > 20000) for (const [k, v] of buckets) if (v.reset < t) buckets.delete(k);
  return ++b.n > max;
}
