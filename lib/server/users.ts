// Accounts, password hashing, login throttling and audit log — backed by PostgreSQL via Prisma.
// Drop-in replacement for the original JSON-file-based users.ts.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { User as DbUser } from "@prisma/client";
import prisma from "./prisma";
import type { AuditEntry, Role, User } from "../types";

export const MIN_PASSWORD = 10;
const rid = (n = 10) => randomBytes(n).toString("base64url").slice(0, n);
const now = () => new Date();

// ── Passwords ──────────────────────────────────────────────────────────────────
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${scryptSync(pw, salt, 64).toString("base64")}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, s, h] = stored.split("$");
  if (alg !== "scrypt" || !s || !h) return false;
  const want = Buffer.from(h, "base64");
  const got = scryptSync(pw, Buffer.from(s, "base64"), want.length);
  return want.length === got.length && timingSafeEqual(want, got);
}
export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (pw.length > 200) return "Password is too long.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password needs at least one letter and one number.";
  return null;
}

// ── Session secret ─────────────────────────────────────────────────────────────
let _secret: string | null = null;
export async function sessionSecret(): Promise<string> {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (_secret) return _secret;
  let row = await prisma.appSecret.findUnique({ where: { key: "session_secret" } });
  if (!row) {
    const value = randomBytes(32).toString("base64url");
    row = await prisma.appSecret.create({ data: { key: "session_secret", value } });
  }
  _secret = row.value;
  return _secret;
}

// ── Token version (session invalidation) ──────────────────────────────────────
export async function tokenVersion(id: string): Promise<number> {
  const u = await prisma.user.findUnique({ where: { id }, select: { tokenVersion: true } });
  return u?.tokenVersion ?? -1;
}

// ── Bootstrap admin ───────────────────────────────────────────────────────────
export const initAuth = async () => {
  const adminCount = await prisma.user.count({ where: { role: "admin", active: true } });
  if (adminCount > 0) return;
  await bootstrapAdmin();
};

async function bootstrapAdmin() {
  const email = (process.env.ADMIN_EMAIL || "admin@surveyhub.local").trim().toLowerCase();
  const given = process.env.ADMIN_PASSWORD;
  const pw = given && !passwordProblem(given) ? given : `${rid(6)}-${rid(6)}9`;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({ where: { email }, data: { role: "admin", active: true, hash: hashPassword(pw), mustChange: !given, tokenVersion: { increment: 1 } } });
    forgetUsers();
  } else {
    await prisma.user.create({ data: { name: "Administrator", email, role: "admin", active: true, hash: hashPassword(pw), mustChange: !given, tokenVersion: 1, projectIds: [] } });
    forgetUsers();
  }
  await addAudit("system", "bootstrap", `Administrator account ${email} created`);
  const line = "─".repeat(58);
  console.log(`\n${line}\n  SurveyHub first start: administrator account created\n  Email:    ${email}\n  Password: ${given && !passwordProblem(given) ? "(from ADMIN_PASSWORD)" : pw}\n${given ? "" : "  You will be asked to change it at first sign-in.\n"}${line}\n`);
}

// ── Type converter ─────────────────────────────────────────────────────────────
function strip(u: { id: string; name: string; email: string; role: string; active: boolean; mustChange: boolean; projectIds: string[]; lastLoginAt: Date | null; createdAt: Date }): User {
  return {
    id: u.id, name: u.name, email: u.email, role: u.role as Role,
    active: u.active, mustChange: u.mustChange, projectIds: u.projectIds,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

// ── Audit ──────────────────────────────────────────────────────────────────────
let auditWritesSincePrune = 0;
async function addAudit(actorStr: string, action: string, detail: string) {
  await prisma.auditEntry.create({ data: { actorStr, action, detail } });
  // Keep writes to one round trip for ordinary actions; trim history in small batches.
  if (++auditWritesSincePrune % 100 !== 0) return;
  const count = await prisma.auditEntry.count();
  if (count > 2000) {
    const oldest = await prisma.auditEntry.findMany({ orderBy: { createdAt: "asc" }, take: count - 2000, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { id: { in: oldest.map((e) => e.id) } } });
  }
}
export async function audit(actor: string, action: string, detail: string) { await addAudit(actor, action, detail); }
export async function listAudit(limit = 300): Promise<AuditEntry[]> {
  const rows = await prisma.auditEntry.findMany({ orderBy: { createdAt: "desc" }, take: Math.min(1000, limit) });
  return rows.map((e) => ({ id: e.id, at: e.createdAt.toISOString(), actor: e.actorStr, action: e.action, detail: e.detail }));
}

// ── Reads ──────────────────────────────────────────────────────────────────────
export async function listUsers(): Promise<User[]> {
  const users = await prisma.user.findMany({ orderBy: { name: "asc" } });
  return users.map(strip);
}
export async function getUser(id: string): Promise<User | null> {
  const u = await prisma.user.findUnique({ where: { id } });
  return u ? strip(u) : null;
}
// Every request is authenticated, and each lookup is a round trip to the database. Keep the row for a few seconds;
// any change made here clears it at once (another server instance sees a change within USER_TTL_MS).
const USER_TTL_MS = 15_000;
const userCache = new Map<string, { at: number; row: DbUser | null }>();
export const forgetUsers = () => userCache.clear();
export async function getStoredUser(id: string) {
  const hit = userCache.get(id);
  if (hit && Date.now() - hit.at < USER_TTL_MS) return hit.row;
  const row = await prisma.user.findUnique({ where: { id } });
  if (userCache.size > 500) userCache.clear();
  userCache.set(id, { at: Date.now(), row });
  return row;
}

// ── Writes ─────────────────────────────────────────────────────────────────────
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const ROLES: Role[] = ["admin", "manager", "employee"];
type Res<T = User> = { ok: true; user: T } | { ok: false; error: string };
function cleanProjects(ids: unknown): string[] { return Array.isArray(ids) ? [...new Set(ids.map(String).filter(Boolean))].slice(0, 500) : []; }

export async function createUser(actor: string, input: { name?: unknown; email?: unknown; role?: unknown; password?: unknown; projectIds?: unknown }): Promise<Res> {
  const name = String(input.name ?? "").trim(), email = String(input.email ?? "").trim().toLowerCase();
  if (!name || name.length > 80) return { ok: false, error: "Enter a name (up to 80 characters)." };
  if (!EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (await prisma.user.findUnique({ where: { email } })) return { ok: false, error: "That email already has an account." };
  if (!ROLES.includes(input.role as Role)) return { ok: false, error: "Choose a role." };
  const bad = passwordProblem(input.password); if (bad) return { ok: false, error: bad };
  const u = await prisma.user.create({ data: { name, email, role: input.role as Role, active: true, projectIds: cleanProjects(input.projectIds), mustChange: true, hash: hashPassword(String(input.password)), tokenVersion: 1 } });
  forgetUsers();
  await addAudit(actor, "user.create", `${email} (${u.role})`);
  return { ok: true, user: strip(u) };
}

export async function updateUser(actor: string, id: string, patch: { name?: unknown; role?: unknown; active?: unknown; projectIds?: unknown; password?: unknown }): Promise<Res> {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) return { ok: false, error: "User not found." };
  const wasAdmin = u.role === "admin" && u.active;
  const changes: string[] = [];
  const data: Record<string, unknown> = {};
  if (patch.name !== undefined) { const n = String(patch.name).trim(); if (!n || n.length > 80) return { ok: false, error: "Enter a name (up to 80 characters)." }; if (n !== u.name) { data.name = n; changes.push("renamed"); } }
  if (patch.role !== undefined) { if (!ROLES.includes(patch.role as Role)) return { ok: false, error: "Choose a role." }; if (patch.role !== u.role) { data.role = patch.role; changes.push(`role ${u.role} → ${patch.role}`); } }
  if (patch.active !== undefined) { const a = !!patch.active; if (a !== u.active) { data.active = a; changes.push(a ? "reactivated" : "deactivated"); } }
  if (patch.projectIds !== undefined) { data.projectIds = cleanProjects(patch.projectIds); changes.push("project access changed"); }
  const nextRole = (data.role ?? u.role) as Role;
  const nextActive = data.active !== undefined ? data.active as boolean : u.active;
  if (wasAdmin && !(nextRole === "admin" && nextActive)) {
    const adminCount = await prisma.user.count({ where: { role: "admin", active: true } });
    if (adminCount <= 1) return { ok: false, error: "There must always be at least one active administrator." };
  }
  if (u.id === actor && nextActive === false) return { ok: false, error: "You cannot deactivate your own account." };
  if (patch.password !== undefined && patch.password !== "") {
    const bad = passwordProblem(patch.password); if (bad) return { ok: false, error: bad };
    data.hash = hashPassword(String(patch.password)); data.mustChange = true; changes.push("password reset");
  }
  if (data.hash || data.role !== undefined || data.active !== undefined) data.tokenVersion = { increment: 1 };
  const updated = await prisma.user.update({ where: { id }, data });
  forgetUsers();
  await addAudit(actor, "user.update", `${u.email}: ${changes.join(", ") || "no changes"}`);
  return { ok: true, user: strip(updated) };
}

export async function deleteUser(actor: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) return { ok: false, error: "User not found." };
  if (u.id === actor) return { ok: false, error: "You cannot delete your own account." };
  if (u.role === "admin" && u.active) {
    const adminCount = await prisma.user.count({ where: { role: "admin", active: true } });
    if (adminCount <= 1) return { ok: false, error: "There must always be at least one active administrator." };
  }
  await prisma.user.delete({ where: { id } });
  forgetUsers();
  await addAudit(actor, "user.delete", u.email);
  return { ok: true };
}

export async function changeOwnPassword(id: string, current: string, next: string): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || !verifyPassword(current, u.hash)) return { ok: false, error: "Current password is incorrect." };
  const bad = passwordProblem(next); if (bad) return { ok: false, error: bad };
  if (verifyPassword(next, u.hash)) return { ok: false, error: "Choose a password you have not used before." };
  const updated = await prisma.user.update({ where: { id }, data: { hash: hashPassword(next), mustChange: false, tokenVersion: { increment: 1 } } });
  forgetUsers();
  await addAudit(u.email, "password.change", "Own password changed");
  return { ok: true, user: strip(updated) };
}

export async function dropProjectAccess(pid: string) {
  const users = await prisma.user.findMany({ where: { projectIds: { has: pid } } });
  for (const u of users) {
    await prisma.user.update({ where: { id: u.id }, data: { projectIds: u.projectIds.filter((x) => x !== pid) } });
    forgetUsers();
  }
}

// ── Sign-in with throttling ───────────────────────────────────────────────────
const fails = new Map<string, { n: number; until: number; first: number }>();
const LIMIT = 5, LOCK_MS = 15 * 60_000;
const throttled = (k: string) => { const f = fails.get(k); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60_000) : 0; };
function fail(k: string) {
  const t = Date.now(); let f = fails.get(k);
  if (!f || t - f.first > LOCK_MS) f = { n: 0, until: 0, first: t };
  f.n++; if (f.n >= LIMIT) f.until = t + LOCK_MS; fails.set(k, f);
}

export async function authenticate(emailIn: string, password: string, ip: string | null): Promise<{ ok: true; user: User } | { ok: false; error: string; status: number }> {
  const email = emailIn.trim().toLowerCase();
  const keys = [`e:${email}`, ...(ip ? [`i:${ip}`] : [])];
  const wait = Math.max(...keys.map(throttled));
  if (wait) return { ok: false, status: 429, error: `Too many failed attempts. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` };
  const u = await prisma.user.findUnique({ where: { email } });
  const good = verifyPassword(password, u?.hash ?? "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==");
  if (!u || !good || !u.active) {
    keys.forEach(fail);
    await addAudit(email || "unknown", "login.fail", u && !u.active ? "Deactivated account" : "Bad credentials");
    return { ok: false, status: 401, error: "Incorrect email or password." };
  }
  keys.forEach((k) => fails.delete(k));
  await prisma.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
  forgetUsers();
  await addAudit(u.email, "login", "Signed in");
  return { ok: true, user: strip(u) };
}
