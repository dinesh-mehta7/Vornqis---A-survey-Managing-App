// Server-side data layer backed by PostgreSQL via Prisma.
// Drop-in replacement for the original JSON-file-based db.ts —
// all exported function names are identical.
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PROJECTS } from "../seed";
import { canSeeProject } from "../roles";
import { cleanBase, entryUrl, surveyTarget, validPanelUrl, validSurveyUrl, type OutcomeKey } from "../links";
import prisma from "./prisma";
import { cleanOverrides, listPanels, panelById, panelBySlug, resolvePanelRedirect } from "./panels";
import type {
  ActivityPoint, Approval, DispositionKey, EmployeeView, EventType, MonitorEvent, Panel, Project,
  ProjectStats, RedirectResult, Respondent, RespondentStatus, Snapshot, User,
} from "../types";

const MAX_INVITES = 20000;
const MAX_EVENTS = 300;
const BUCKETS = 30;

type SharedDbState = typeof globalThis & {
  __vornqisWriteVersion?: number;
  __vornqisSnapshotVersion?: number;
  __vornqisSubscribers?: Set<() => void>;
  __vornqisNotifyTimer?: ReturnType<typeof setTimeout> | null;
};
const sharedDb = globalThis as SharedDbState;
sharedDb.__vornqisWriteVersion ??= 0;
sharedDb.__vornqisSnapshotVersion ??= 0;
sharedDb.__vornqisSubscribers ??= new Set<() => void>();

const rand = (n: number) => randomBytes(n).toString("base64url").replace(/[-_]/g, "x").slice(0, n).toUpperCase();
const nowIso = () => new Date().toISOString();

const KEY_BY_STATUS: Partial<Record<RespondentStatus, DispositionKey>> = {
  completed: "completes", terminated: "terminates", overquota: "overquota", security: "securityTerminates",
};
const STATUS_ALIAS: Record<string, RespondentStatus> = {
  complete: "completed", completed: "completed", "10": "completed",
  terminate: "terminated", terminated: "terminated", term: "terminated", "20": "terminated",
  overquota: "overquota", oq: "overquota", "30": "overquota",
  security: "security", security_terminate: "security", "40": "security",
};
const isFinal = (s: RespondentStatus) => s in KEY_BY_STATUS;
/** Is this a status word the end redirect understands (complete, terminate, overquota, security, ...)? */
export const isEndStatus = (raw: string | null | undefined) => !!raw && raw.trim().toLowerCase() in STATUS_ALIAS;

// ── Type converters ───────────────────────────────────────────────────────────

function dbProjectToProject(p: {
  id: string; name: string; client: string; status: string; paymentStatus: string; expectedPaymentDate: string; paymentAmount: number;
  target: number; estIr: number; bidLoi: number; capturedLoi: number;
  completes: number; terminates: number; overquota: number; securityTerminates: number;
  surveyUrl: string; ridParam: string; invited: number; timeoutMin: number; approval: string;
  panelId?: string | null; redirectOverrides?: unknown;
}): Project {
  return {
    id: p.id, name: p.name, client: p.client,
    status: p.status as "Awarded" | "Live" | "Paused" | "Closed",
    paymentStatus: p.paymentStatus === "Done" ? "Done" : "Pending",
    expectedPaymentDate: p.expectedPaymentDate ?? "",
    paymentAmount: p.paymentAmount ?? 0,
    target: p.target, estIr: p.estIr, bidLoi: p.bidLoi, capturedLoi: p.capturedLoi,
    completes: p.completes, terminates: p.terminates, overquota: p.overquota,
    securityTerminates: p.securityTerminates, surveyUrl: p.surveyUrl, ridParam: p.ridParam,
    invited: p.invited, timeoutMin: p.timeoutMin, approval: p.approval as Approval,
    panelId: p.panelId ?? null, redirectOverrides: cleanOverrides(p.redirectOverrides),
  };
}

const OUTCOME_OF: Partial<Record<RespondentStatus, OutcomeKey>> = { completed: "complete", terminated: "terminate", overquota: "overquota", security: "security" };

function dbRespondentToRespondent(r: {
  rid: string; pid: string; status: string; source: string;
  invitedAt: Date | null; openedAt: Date | null; endedAt: Date | null; loi: number | null; opens: number;
  user?: { name: string } | null;
}, showEmployee = false): Respondent {
  return {
    rid: r.rid, pid: r.pid, status: r.status as RespondentStatus, source: r.source as "invite" | "open",
    invitedAt: r.invitedAt?.toISOString() ?? null,
    openedAt: r.openedAt?.toISOString() ?? null,
    endedAt: r.endedAt?.toISOString() ?? null,
    loi: r.loi, opens: r.opens,
    ...(showEmployee && r.user ? { employee: r.user.name } : {}),
  };
}

function dbEventToMonitorEvent(e: {
  id: string; pid: string; rid: string; type: string; loi: number | null; note: string | null; createdAt: Date;
}): MonitorEvent {
  return { id: e.id, pid: e.pid, rid: e.rid, type: e.type as EventType, loi: e.loi, note: e.note ?? undefined, at: e.createdAt.toISOString() };
}

// ── Subscriptions (SSE) ───────────────────────────────────────────────────────

const subs = sharedDb.__vornqisSubscribers!;
export function subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; }

function bumpSnapshotVersion() {
  sharedDb.__vornqisWriteVersion = (sharedDb.__vornqisWriteVersion ?? 0) + 1;
}

export function notify() {
  bumpSnapshotVersion();
  if (sharedDb.__vornqisNotifyTimer) return;
  sharedDb.__vornqisNotifyTimer = setTimeout(() => {
    sharedDb.__vornqisNotifyTimer = null;
    subs.forEach((f) => f());
  }, 150);
}

// ── Seed ──────────────────────────────────────────────────────────────────────

export const initEngine = async () => {
  if (process.env.SEED_DEMO !== "1") return;
  const count = await prisma.project.count();
  if (count > 0) return;
  for (const p of PROJECTS) {
    await prisma.project.create({ data: { ...normalizeProjectData(p as Partial<Project> & { id: string }) } });
  }
};

// ── Project helpers ───────────────────────────────────────────────────────────

export function normalizeProject(p: Partial<Project> & { id: string }): Project {
  return dbProjectToProject({ ...normalizeProjectData(p), approval: p.approval ?? "APPROVED" });
}

function normalizeProjectData(p: Partial<Project> & { id: string }) {
  const n = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const paymentDate = typeof p.expectedPaymentDate === "string" ? p.expectedPaymentDate : "";
  const parsedPaymentDate = /^\d{4}-\d{2}-\d{2}$/.test(paymentDate) ? new Date(`${paymentDate}T00:00:00.000Z`) : null;
  return {
    id: p.id, name: p.name ?? p.id, client: p.client ?? "",
    status: (p.status === "Awarded" || p.status === "Paused" || p.status === "Closed" ? p.status : "Live") as "Awarded" | "Live" | "Paused" | "Closed",
    paymentStatus: p.paymentStatus === "Done" ? "Done" : "Pending",
    expectedPaymentDate: parsedPaymentDate && !Number.isNaN(parsedPaymentDate.getTime()) && parsedPaymentDate.toISOString().slice(0, 10) === paymentDate ? paymentDate : "",
    paymentAmount: Math.max(0, n(p.paymentAmount)),
    target: Math.max(1, Math.floor(n(p.target, 1))),
    estIr: Math.min(100, Math.max(0, n(p.estIr))),
    bidLoi: Math.max(0, n(p.bidLoi)),
    capturedLoi: Math.max(0, n(p.capturedLoi)),
    completes: Math.max(0, Math.floor(n(p.completes))),
    terminates: Math.max(0, Math.floor(n(p.terminates))),
    overquota: Math.max(0, Math.floor(n(p.overquota))),
    securityTerminates: Math.max(0, Math.floor(n(p.securityTerminates))),
    surveyUrl: typeof p.surveyUrl === "string" ? p.surveyUrl.trim() : "",
    ridParam: typeof p.ridParam === "string" && /^[A-Za-z_][\w-]{0,31}$/.test(p.ridParam.trim()) ? p.ridParam.trim() : "rid",
    invited: Math.min(MAX_INVITES, Math.max(0, Math.floor(n(p.invited)))),
    timeoutMin: Math.min(1440, Math.max(5, Math.floor(n(p.timeoutMin, 30)))),
  };
}

// ── Automatic drop detection ──────────────────────────────────────────────────

/** Logs one short line instead of a page of Prisma output, at most once a minute (a down database would flood the console). */
let lastWarn = 0;
function quietError(what: string, e: unknown) {
  if (Date.now() - lastWarn < 60_000) return;
  lastWarn = Date.now();
  const msg = e instanceof Error ? e.message.split("\n").filter(Boolean).pop() : String(e);
  console.warn(`[surveyhub] ${what}: ${msg}`);
}

/** Marks respondents who opened a survey but never reported an end status within the project's timeout as dropped. */
async function sweep() {
  // One query for the candidates (timeouts are per project, so the exact cut-off is applied below).
  const older = new Date(Date.now() - 60_000);
  const open = await prisma.respondent.findMany({
    where: { status: "started", openedAt: { lt: older } },
    select: { id: true, pid: true, rid: true, openedAt: true, project: { select: { timeoutMin: true } } },
  });
  const now = Date.now();
  const dropped = open.filter((r) => r.openedAt && r.openedAt.getTime() < now - r.project.timeoutMin * 60_000);
  if (!dropped.length) return;
  await Promise.all([
    prisma.respondent.updateMany({ where: { id: { in: dropped.map((r) => r.id) }, status: "started" }, data: { status: "dropped", endedAt: new Date(now) } }),
    prisma.monitorEvent.createMany({ data: dropped.map((r) => ({ pid: r.pid, rid: r.rid, type: "dropped", loi: null, note: "No end status before the timeout" })) }),
  ]);
  notify();
}
// One timer per server process. A plain module-level setInterval is registered again on every hot reload in dev,
// so the sweeps pile up; keeping the handle on globalThis prevents that.
const sweepHost = globalThis as unknown as { __shSweep?: ReturnType<typeof setInterval> };
if (!sweepHost.__shSweep) {
  sweepHost.__shSweep = setInterval(() => { sweep().catch((e) => quietError("drop sweep skipped", e)); }, 30_000);
  (sweepHost.__shSweep as unknown as { unref?: () => void }).unref?.();
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function saveProject(input: Partial<Project> & { id: string }): Promise<{ ok: boolean; error?: string; created?: boolean; id?: string }> {
  const id = String(input.id ?? "").trim();
  if (!id || !/^[\w.-]{1,40}$/.test(id)) return { ok: false, error: "Project ID may only use letters, numbers, dot, dash and underscore." };
  const url = String(input.surveyUrl ?? "").trim();
  if (url && !validSurveyUrl(url)) return { ok: false, error: "The survey link must be a full http(s) address without a username or password." };
  const data = normalizeProjectData({ ...input, id });
  if (input.paymentStatus !== undefined && input.paymentStatus !== "Pending" && input.paymentStatus !== "Done") return { ok: false, error: "Payment status must be Pending or Done." };
  if (input.expectedPaymentDate && data.expectedPaymentDate !== input.expectedPaymentDate) return { ok: false, error: "Expected payment date must be a valid date." };

  // Panel and project-specific redirects are only touched when the caller sends them, so an older client or a
  // partial update can never wipe a project's panel by accident.
  const panelPatch: { panelId?: string | null; redirectOverrides?: Prisma.InputJsonValue | typeof Prisma.DbNull } = {};
  if ("panelId" in input) {
    const pid = typeof input.panelId === "string" && input.panelId ? input.panelId : null;
    if (pid && !(await prisma.panel.findUnique({ where: { id: pid }, select: { id: true } }))) return { ok: false, error: "That panel company no longer exists." };
    panelPatch.panelId = pid;
  }
  if ("redirectOverrides" in input) {
    const ov = cleanOverrides(input.redirectOverrides);
    for (const [k, v] of Object.entries(ov ?? {})) if (!validPanelUrl(v)) return { ok: false, error: `The project-specific ${k} URL must be a full http(s) address without a username or password.` };
    panelPatch.redirectOverrides = ov ? (ov as Prisma.InputJsonValue) : Prisma.DbNull;
  }

  const existing = await prisma.project.findUnique({ where: { id } });
  if (existing) {
    // A survey that was waiting for the company's link goes live the moment a link is saved, whichever screen saved it.
    const goLive = data.surveyUrl && existing.approval !== "APPROVED" ? { approval: "APPROVED" as const } : {};
    const awardBeforeStart = url && !existing.surveyUrl ? { status: "Awarded" as const } : {};
    const keepAwardedUntilExplicitStart = existing.status === "Awarded" && data.status === "Live" ? { status: "Awarded" as const } : {};
    await prisma.project.update({ where: { id }, data: { ...data, ...panelPatch, ...goLive, ...awardBeforeStart, ...keepAwardedUntilExplicitStart } });
  } else {
    await prisma.project.create({ data: { ...data, ...(url ? { status: "Awarded" as const } : {}), ...panelPatch } });
    if (data.invited > 0) await addInvites(id, data.invited);
  }
  if (existing) {
    const have = await prisma.respondent.count({ where: { pid: id, source: "invite" } });
    if (data.invited > have) await addInvites(id, data.invited - have);
  }
  forgetProjects();
  notify();
  return { ok: true, created: !existing, id };
}

export async function projectIds() { return (await prisma.project.findMany({ select: { id: true } })).map((p) => p.id); }

export async function deleteProject(id: string) {
  await prisma.project.delete({ where: { id } }).catch(() => null);
  forgetProjects();
  notify();
}

export async function clearEvents() {
  await prisma.monitorEvent.deleteMany();
  notify();
}

/** Removes simulated respondents (IDs starting SIM) and takes them back out of the counts. Pass a project ID to limit it to that project. */
export async function purgeTestData(onlyPid?: string): Promise<number> {
  const scope = onlyPid ? { pid: onlyPid } : {};
  const sims = await prisma.respondent.findMany({ where: { rid: { startsWith: "SIM" }, ...scope } });
  if (!sims.length) return 0;
  for (const r of sims) {
    const dk = KEY_BY_STATUS[r.status as RespondentStatus];
    if (dk) {
      const p = await prisma.project.findUnique({ where: { id: r.pid } });
      if (p) {
        const patch: Record<string, number | string> = { [dk]: Math.max(0, (p[dk as keyof typeof p] as number) - 1) };
        if (r.status === "completed" && r.loi) {
          const cl = p.capturedLoi;
          patch.capturedLoi = p.completes > 1 ? Math.max(0, +((cl * p.completes - r.loi) / (p.completes - 1)).toFixed(1)) : 0;
        }
        await prisma.project.update({ where: { id: r.pid }, data: patch });
      }
    }
  }
  await prisma.respondent.deleteMany({ where: { rid: { startsWith: "SIM" }, ...scope } });
  await prisma.monitorEvent.deleteMany({ where: { rid: { startsWith: "SIM" }, ...scope } });
  notify();
  return sims.length;
}

// ── Tracking ──────────────────────────────────────────────────────────────────

const res = (code: RedirectResult["code"], tone: RedirectResult["tone"], title: string, body: string): RedirectResult => ({ code, tone, title, body });
export const cleanRid = (v: string | null | undefined) => (v ?? "").trim().slice(0, 64).replace(/[^\w.\-:@]/g, "");
const callbackRidPrefix = (pid: string) => `P${pid}.`;
const ridForProject = (pid: string, ridIn: string | null) => {
  const rid = cleanRid(ridIn);
  const sharedPrefix = `SHARED.${pid}.`;
  if (rid.startsWith(sharedPrefix)) return rid.slice(sharedPrefix.length);
  const prefix = callbackRidPrefix(pid);
  return rid.startsWith(prefix) ? rid.slice(prefix.length) : rid;
};

export interface OpenResult { result: RedirectResult; project?: Project; rid?: string; redirectTo?: string }

async function addInvites(pid: string, n: number) {
  const invitedAt = new Date();
  const data = Array.from({ length: Math.min(n, MAX_INVITES) }, () => ({
    rid: `R${rand(7)}`, pid, status: "invited" as const, source: "invite",
    invitedAt, openedAt: null, endedAt: null, loi: null, opens: 0,
  }));
  await prisma.respondent.createMany({ data, skipDuplicates: true });
}

// ── Fast, database-independent respondent links ───────────────────────────────
// The entry link must forward the respondent at once, even when the database is slow or briefly unreachable.
// So it answers from a small cache of what it needs (status, approval, survey link) and records the open afterwards,
// retrying a few times. Cache entries last 10 s and are cleared when a project changes; if the database is down the
// last known copy keeps being served.
export interface EntryProject { id: string; status: string; approval: string; surveyUrl: string; ridParam: string; panelId: string | null; redirectOverrides: unknown }
const entryCache = new Map<string, { at: number; e: EntryProject | null }>();
export const forgetProjects = () => entryCache.clear();
export const newRid = () => `A${rand(9)}`;

export async function entryProject(pid: string): Promise<EntryProject | null> {
  const key = pid.toLowerCase();
  const hit = entryCache.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.e;
  try {
    const p = await prisma.project.findFirst({ where: { id: { equals: pid, mode: "insensitive" } }, select: { id: true, status: true, approval: true, surveyUrl: true, ridParam: true, panelId: true, redirectOverrides: true } });
    if (entryCache.size > 1000) entryCache.clear();
    entryCache.set(key, { at: Date.now(), e: p ?? null });
    return p ?? null;
  } catch (err) {
    if (hit) return hit.e; // database unreachable: serve the last known copy
    throw err;
  }
}

/** Runs `fn` again after 1 s, 4 s and 9 s if it fails (a dropped connection is the usual reason). Never throws. */
async function withRetry<T>(what: string, fn: () => Promise<T>): Promise<T | null> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= 3) { quietError(`${what}`, e); return null; }
      await new Promise((r) => setTimeout(r, 1000 * (i + 1) ** 2));
    }
  }
}
export const recordOpenLater = (pid: string, rid: string, panel?: string | null) => withRetry("open could not be recorded", () => recordOpen(pid, rid, { panel }));
export const recordEndLater = (pid: string, status: string | null, rid: string | null, loi: string | null) => withRetry("end status could not be recorded", () => recordEnd(pid, status, rid, loi));

/** Resolve the shared callback by respondent ID. Ambiguous IDs require an explicit project ID. */
export async function projectIdForRid(ridIn: string | null): Promise<string | null> {
  const rid = cleanRid(ridIn);
  if (!rid) return null;
  const encoded = /^P([\w.-]{1,40})\./.exec(rid);
  if (encoded) return encoded[1];
  const shared = /^SHARED\.([\w.-]{1,40})\.(.+)$/.exec(rid);
  if (shared) return shared[1];
  const rows = await prisma.respondent.findMany({ where: { rid }, select: { pid: true }, take: 2 });
  return rows.length === 1 ? rows[0].pid : null;
}

export async function recordOpen(pid: string, ridIn: string | null, opts: { prefetch?: boolean; panel?: string | null } = {}): Promise<OpenResult> {
  const p = await prisma.project.findFirst({ where: { id: { equals: pid, mode: "insensitive" } } });
  if (!p) return { result: res("invalid", "danger", "Unknown project", `"${pid}" is not in your project list.`) };
  const proj = dbProjectToProject(p);
  const rid = cleanRid(ridIn) || `A${rand(9)}`;
  if (p.approval !== "APPROVED") return { result: res("invalid", "warning", "Survey not active", `${p.id} is still waiting for the company's survey link; the open was not recorded.`), project: proj, rid };
  const redirectTo = surveyTarget(proj, rid) ?? undefined;
  if (opts.prefetch) return { result: res("ok", "success", "Ignored link preview", "Scanner or preview request, not counted."), project: proj, rid, redirectTo };
  if (p.status !== "Live") return { result: res("invalid", "warning", "Project not live", `${p.id} is ${p.status.toLowerCase()}; the open was not recorded.`), project: proj, rid, redirectTo };

  const at = new Date();
  // Which panel sent this respondent: the one named in the entry link (?panel=slug), else the project's own panel.
  // Fixed on the first open, so the outcome always goes back to the panel the respondent came from.
  const panelId = (await panelBySlug(opts.panel))?.id ?? p.panelId ?? null;
  const existing = await prisma.respondent.findUnique({ where: { pid_rid: { pid: p.id, rid } } });
  if (!existing) {
    try {
      await prisma.respondent.create({ data: { rid, pid: p.id, status: "started", source: "open", openedAt: at, opens: 1, panelId } });
      await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "opened", loi: null } });
    } catch (e) {
      // The same respondent opened the link twice at once: the other request created the row, so count this one as a re-open.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      await prisma.respondent.update({ where: { pid_rid: { pid: p.id, rid } }, data: { opens: { increment: 1 } } });
    }
  } else if (existing.status === "invited") {
    await prisma.respondent.update({ where: { pid_rid: { pid: p.id, rid } }, data: { status: "started", openedAt: at, opens: 1, panelId: existing.panelId ?? panelId } });
    await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "opened", loi: null } });
  } else {
    await prisma.respondent.update({ where: { pid_rid: { pid: p.id, rid } }, data: { opens: { increment: 1 }, ...(existing.panelId ? {} : { panelId }) } });
    if (isFinal(existing.status as RespondentStatus)) {
      await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "duplicate", loi: null, note: `Re-opened after ${existing.status}` } });
    }
  }
  notify();
  return { result: res("ok", "success", `Open recorded · ${p.id}`, `${rid} entered the survey.`), project: proj, rid, redirectTo };
}

export async function recordEnd(pid: string | null, statusIn: string | null, ridIn: string | null, loiIn: string | null): Promise<RedirectResult> {
  const raw = statusIn?.trim().toLowerCase();
  if (!raw) return res("invalid", "danger", "Missing parameters", "A redirect needs a status.");
  const status = STATUS_ALIAS[raw] as RespondentStatus | undefined;
  if (!status) return res("invalid", "danger", "Unknown status", `"${raw}" is not complete, terminate, overquota or security.`);
  const callbackRid = cleanRid(ridIn) || `A${rand(9)}`;
  const resolvedPid = pid?.trim() || await projectIdForRid(callbackRid);
  if (!resolvedPid) return res("invalid", "danger", "Survey not identified", "This respondent ID is not linked to exactly one survey. Include pid or use a unique respondent ID.");
  const rid = ridForProject(resolvedPid, callbackRid);
  const p = await prisma.project.findFirst({ where: { id: { equals: resolvedPid, mode: "insensitive" } } });
  if (!p) return res("invalid", "danger", "Unknown project", `"${resolvedPid}" is not in your project list.`);

  // DRAFT: the company's link has not arrived yet, so the company can only be testing its redirect URLs. Nothing is recorded until the link is saved.
  if (p.approval === "DRAFT") return res("invalid", "warning", "Survey link not saved yet", `${p.id} is still waiting for the company's survey link; the outcome was not recorded.`);
  if (p.status === "Awarded") return res("invalid", "warning", "Survey not started", `${p.id} is awarded, but fieldwork has not been started; the outcome was not recorded.`);

  const now = new Date();
  let r = await prisma.respondent.findUnique({ where: { pid_rid: { pid: p.id, rid } } });

  if (r && isFinal(r.status as RespondentStatus)) {
    await prisma.respondent.update({ where: { pid_rid: { pid: p.id, rid } }, data: { opens: { increment: 1 } } });
    await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "duplicate", loi: null, note: `Already ${r.status}` } });
    notify();
    return res("duplicate", "warning", "Duplicate ignored", `Respondent ${rid} was already logged for ${p.id}.`);
  }
  if (!r) {
    try { r = await prisma.respondent.create({ data: { rid, pid: p.id, status: "started", source: "open", openedAt: now, opens: 1, panelId: p.panelId } }); }
    catch (e) {
      // Two requests for the same new respondent arrived together: the other one created the row first.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      r = await prisma.respondent.findUnique({ where: { pid_rid: { pid: p.id, rid } } });
      if (!r) throw e;
    }
  } else if (!r.openedAt) {
    await prisma.respondent.update({ where: { pid_rid: { pid: p.id, rid } }, data: { openedAt: now, opens: Math.max(1, r.opens) } });
    r = { ...r, openedAt: now };
  }

  let loi: number | null = null;
  if (status === "completed") {
    const given = parseFloat(loiIn ?? "");
    if (given > 0) loi = given > 120 ? +(given / 60).toFixed(1) : +given.toFixed(1);
    else if (r.openedAt) loi = Math.max(0.1, +((now.getTime() - r.openedAt.getTime()) / 60_000).toFixed(1));
  }

  const late = r.status === "dropped";
  const dk = KEY_BY_STATUS[status]!;
  const FINALS = Object.keys(KEY_BY_STATUS) as RespondentStatus[];
  // One atomic transaction: either all three writes land or none do, so a retry after a dropped connection is always safe.
  // The respondent row is only changed while it has no final status yet, so two hits arriving together count once.
  const counted = await prisma.$transaction(async (tx) => {
    const upd = await tx.respondent.updateMany({ where: { pid: p.id, rid, status: { notIn: FINALS } }, data: { status, endedAt: now, loi } });
    if (upd.count === 0) return false;
    const fresh = await tx.project.findUnique({ where: { id: p.id }, select: { completes: true, capturedLoi: true } });
    await tx.project.update({ where: { id: p.id }, data: { [dk]: { increment: 1 }, ...(status === "completed" && loi && fresh ? { capturedLoi: +((fresh.capturedLoi * fresh.completes + loi) / (fresh.completes + 1)).toFixed(1) } : {}) } });
    await tx.monitorEvent.create({ data: { pid: p.id, rid, type: status as string, loi, note: late ? "Finished after being marked dropped" : null } });
    return true;
  }, { maxWait: 10_000, timeout: 20_000 }); // a remote database (Supabase) can be slow: do not give up after Prisma's 5 s default
  if (!counted) {
    await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "duplicate", loi: null, note: "Finished twice at the same moment" } });
    notify();
    return res("duplicate", "warning", "Duplicate ignored", `Respondent ${rid} was already logged for ${p.id}.`);
  }
  notify();

  const label = { completed: "Complete", terminated: "Terminate", overquota: "Overquota", security: "Security terminate" }[status as "completed"];
  return res("ok", "success", `${label} recorded · ${p.id}`, `${rid} logged${loi ? ` · LOI ${loi} min` : ""}.`);
}

/**
 * Where the respondent goes after the survey reports an outcome: the panel's saved URL for that outcome with the
 * respondent's ID filled in. null = nothing to forward to (employee attempt, project without a panel, panel URL
 * not set yet), and the caller shows the neutral thank-you page instead.
 *
 * The URL always comes from the panel record (set by an admin), never from the request, so this cannot be used as an
 * open redirect. If the respondent already has a final status, that status decides the URL, so a repeated or
 * conflicting hit sends them back with the outcome we recorded, not a different one.
 */
export async function endRedirect(pid: string | null, statusIn: string | null, ridIn: string | null): Promise<string | null> {
  const status = STATUS_ALIAS[(statusIn ?? "").trim().toLowerCase()];
  const callbackRid = cleanRid(ridIn);
  if (!status || !callbackRid) return null;
  const resolvedPid = pid?.trim() || await projectIdForRid(callbackRid);
  if (!resolvedPid) return null;
  const rid = ridForProject(resolvedPid, callbackRid);
  const project = await entryProject(resolvedPid).catch(() => null);
  if (!project) return null;

  let seen: { status: string; panelId: string | null; userId: string | null } | null = null;
  try { seen = await prisma.respondent.findUnique({ where: { pid_rid: { pid: project.id, rid } }, select: { status: true, panelId: true, userId: true } }); }
  catch { /* database unreachable: fall back to the project's own panel */ }

  if (seen?.userId) return null; // an employee's own attempt: back to the thank-you page, never to a panel
  const outcome = OUTCOME_OF[(seen && isFinal(seen.status as RespondentStatus) ? seen.status : status) as RespondentStatus];
  if (!outcome) return null;
  const panel = await panelById(seen?.panelId ?? project.panelId).catch(() => null);
  return resolvePanelRedirect(panel, project.redirectOverrides, outcome, rid);
}

// ── Reads ─────────────────────────────────────────────────────────────────────

export async function snapshot(retries = 0): Promise<Snapshot> {
  const writeVersion = sharedDb.__vornqisWriteVersion ?? 0;
  const version = Math.max(Date.now() * 1000, (sharedDb.__vornqisSnapshotVersion ?? 0) + 1);
  sharedDb.__vornqisSnapshotVersion = version;
  const minute = Math.floor(Date.now() / 60_000);
  // The activity chart only needs the last BUCKETS minutes.
  const since = new Date((minute - (BUCKETS - 1)) * 60_000);
  const approved = { project: { approval: { in: ["APPROVED", "DRAFT"] as ("APPROVED" | "DRAFT")[] } } };
  // Active surveys (link saved) and drafts (waiting for the company's link) are shown; drafts simply have no traffic yet.
  // Counts, averages and last-seen times are computed by the database (one grouped query), so this stays
  // fast with tens of thousands of respondents. Only the few rows inside the chart window are downloaded.
  const [projects, groups, recent, events, panels] = await Promise.all([
    prisma.project.findMany({ where: { approval: { in: ["APPROVED", "DRAFT"] } }, orderBy: { createdAt: "asc" } }),
    prisma.respondent.groupBy({
      by: ["pid", "status"], where: approved,
      _count: { _all: true, openedAt: true }, _max: { endedAt: true, openedAt: true }, _avg: { loi: true },
    }),
    prisma.respondent.findMany({
      where: { ...approved, OR: [{ openedAt: { gte: since } }, { endedAt: { gte: since } }] },
      select: { pid: true, status: true, openedAt: true, endedAt: true },
    }),
    prisma.monitorEvent.findMany({ where: approved, orderBy: { createdAt: "desc" }, take: MAX_EVENTS }),
    listPanels().catch((e) => { quietError("panels could not be loaded (run `npx prisma db push`)", e); return [] as Panel[]; }),
  ]);

  // A write may land while these reads are in flight. Retry so an older DB read cannot
  // be stamped with the newer version and overwrite the updated project list in clients.
  if (writeVersion !== sharedDb.__vornqisWriteVersion && retries < 2) return snapshot(retries + 1);

  const mk = () => Array.from({ length: BUCKETS }, (_, i) => ({ t: new Date((minute - (BUCKETS - 1 - i)) * 60_000).toISOString(), opened: 0, ended: 0 }));
  const stats: Record<string, ProjectStats> = {};
  const activity: Record<string, ActivityPoint[]> = {};
  activity.all = mk();
  for (const p of projects) {
    stats[p.id] = { total: 0, notOpened: 0, opened: 0, inProgress: 0, completed: 0, terminated: 0, overquota: 0, security: 0, dropped: 0, avgLoi: 0, lastAt: null };
    activity[p.id] = mk();
  }

  for (const g of groups) {
    const s = stats[g.pid]; if (!s) continue;
    const n = g._count._all;
    s.total += n;
    s.opened += g._count.openedAt;
    if (g.status === "invited") s.notOpened += n;
    else if (g.status === "started") s.inProgress += n;
    else if (g.status === "completed") { s.completed += n; if (g._avg.loi) s.avgLoi = +g._avg.loi.toFixed(1); }
    else if (g.status === "terminated") s.terminated += n;
    else if (g.status === "overquota") s.overquota += n;
    else if (g.status === "security") s.security += n;
    else if (g.status === "dropped") s.dropped += n;
    for (const t of [g._max.endedAt, g._max.openedAt]) {
      if (t && (!s.lastAt || t.toISOString() > s.lastAt)) s.lastAt = t.toISOString();
    }
  }

  const bump = (pid: string, at: Date | null, f: "opened" | "ended") => {
    if (!at) return;
    const i = BUCKETS - 1 - (minute - Math.floor(at.getTime() / 60_000));
    if (i >= 0 && i < BUCKETS) { activity.all[i][f]++; if (activity[pid]) activity[pid][i][f]++; }
  };
  for (const r of recent) {
    bump(r.pid, r.openedAt, "opened");
    bump(r.pid, r.status !== "dropped" ? r.endedAt : null, "ended");
  }

  const snap: Snapshot = {
    v: version,
    at: nowIso(),
    projects: projects.map(dbProjectToProject),
    stats,
    activity,
    events: events.map(dbEventToMonitorEvent),
    panels,
  };
  return snap;
}

/** What one employee sees: surveys they may start (never the link itself) and their own attempts. Rebuilt on every push, so redirects show up live. */
export async function employeeView(userId: string): Promise<EmployeeView> {
  const [open, mine] = await Promise.all([
    prisma.project.findMany({ where: { approval: "APPROVED", status: "Live", surveyUrl: { not: "" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, bidLoi: true } }),
    prisma.respondent.findMany({ where: { userId }, include: { project: { select: { name: true } } } }),
  ]);
  const last = (r: { endedAt: Date | null; openedAt: Date | null; invitedAt: Date | null }) => (r.endedAt ?? r.openedAt ?? r.invitedAt)?.getTime() ?? 0;
  mine.sort((a, b) => last(b) - last(a));
  const status = new Map(mine.map((r) => [r.pid, r.status as RespondentStatus]));
  return {
    available: open.map((p) => ({ pid: p.id, name: p.name, bidLoi: p.bidLoi, attemptStatus: status.get(p.id) ?? null })),
    attempts: mine.map((r) => ({
      pid: r.pid, name: r.project.name, rid: r.rid, status: r.status as RespondentStatus,
      invitedAt: r.invitedAt?.toISOString() ?? null, openedAt: r.openedAt?.toISOString() ?? null, endedAt: r.endedAt?.toISOString() ?? null, loi: r.loi,
    })),
  };
}

export async function snapshotFor(u: Pick<User, "id" | "role" | "projectIds">): Promise<Snapshot> {
  const s = await snapshot();
  if (u.role === "employee") {
    return { v: s.v, at: s.at, projects: [], stats: {}, activity: { all: s.activity.all.map((a) => ({ t: a.t, opened: 0, ended: 0 })) }, events: [], mine: await employeeView(u.id) }; // no panels
  }
  if (u.role === "admin") return s;
  if (u.role === "manager") return s;
  const ids = new Set(u.projectIds);
  const filteredProjects = s.projects.filter((p) => ids.has(p.id)).map((p) => ({ ...p, surveyUrl: p.surveyUrl ? "hidden" : "", ridParam: "", panelId: null, redirectOverrides: null }));
  const fStats: Snapshot["stats"] = {}, fActivity: Snapshot["activity"] = {};
  const all = s.activity.all.map((a) => ({ t: a.t, opened: 0, ended: 0 }));
  for (const p of filteredProjects) {
    fStats[p.id] = s.stats[p.id]; fActivity[p.id] = s.activity[p.id];
    s.activity[p.id].forEach((a, i) => { all[i].opened += a.opened; all[i].ended += a.ended; });
  }
  fActivity.all = all;
  return { ...s, projects: filteredProjects, stats: fStats, activity: fActivity, events: s.events.filter((e) => ids.has(e.pid)), panels: undefined };
}

export async function listRespondents(pid: string, opts: { status?: string; q?: string; limit?: number }, who?: Pick<User, "role" | "projectIds">) {
  if (who && (who.role === "employee" || (who.role === "client" && !who.projectIds.length))) return { total: 0, rows: [] as Respondent[] };
  const showEmployee = !who || who.role === "admin" || who.role === "manager"; // companies never learn which employee took a survey
  const q = (opts.q ?? "").trim().toLowerCase();
  const whereStatus = !opts.status || opts.status === "all" ? undefined :
    opts.status === "opened" ? { not: "invited" as const } : opts.status as RespondentStatus;
  const rows = await prisma.respondent.findMany({
    where: {
      ...(pid !== "all" ? { pid } : { project: { approval: "APPROVED" as const } }),
      ...(who?.role === "client" ? { pid: pid !== "all" ? pid : { in: who.projectIds } } : {}),
      ...(whereStatus ? { status: whereStatus } : {}),
      ...(q ? { rid: { contains: q, mode: "insensitive" as const } } : {}),
    },
    include: showEmployee ? { user: { select: { name: true } } } : undefined,
    orderBy: [{ endedAt: "desc" }, { openedAt: "desc" }, { invitedAt: "desc" }],
    take: Math.min(500, opts.limit ?? 200),
  });
  const filtered = who ? rows.filter((r) => canSeeProject(who, r.pid)) : rows;
  return { total: filtered.length, rows: filtered.map((r) => dbRespondentToRespondent(r as typeof r & { user?: { name: string } | null }, showEmployee)) };
}

export async function linksCsv(pid: string, base: string): Promise<string | null> {
  const p = await prisma.project.findUnique({ where: { id: pid } });
  if (!p) return null;
  const root = cleanBase(base);
  const invites = await prisma.respondent.findMany({ where: { pid, source: "invite" } });
  const safe = (v: string) => v.replace(/^[=+\-@]/, "'$&"); // spreadsheet formula guard
  return ["respondent_id,link,status", ...invites.map((r) => `${safe(r.rid)},${entryUrl(root, p.id, r.rid)},${r.status}`)].join("\n");
}

export async function respondentsCsv(pid: string, who?: Pick<User, "role">, range?: { from?: string | null; to?: string | null }): Promise<string | null> {
  const p = await prisma.project.findUnique({ where: { id: pid } });
  if (!p) return null;
  const withEmployee = !who || who.role === "admin" || who.role === "manager"; // never reveal employees to the company
  const q = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const from = range?.from && /^\d{4}-\d{2}-\d{2}$/.test(range.from) ? new Date(`${range.from}T00:00:00.000Z`) : undefined;
  const to = range?.to && /^\d{4}-\d{2}-\d{2}$/.test(range.to) ? new Date(`${range.to}T00:00:00.000Z`) : undefined;
  const inRange: Prisma.RespondentWhereInput = from || to ? { OR: (["invitedAt", "openedAt", "endedAt"] as const).map((field) => ({ [field]: { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86_400_000) } : {}) } })) } : {};
  const rows = await prisma.respondent.findMany({ where: { pid, ...inRange }, include: { user: { select: { name: true } } }, orderBy: [{ endedAt: "desc" }, { openedAt: "desc" }] });
  const lines = [`respondent_id,status,source,invited_at,opened_at,ended_at,loi_min,opens${withEmployee ? ",employee" : ""}`,
    ...rows.map((r) => [r.rid, r.status, r.source, r.invitedAt?.toISOString(), r.openedAt?.toISOString(), r.endedAt?.toISOString(), r.loi, r.opens, ...(withEmployee ? [r.user?.name ?? ""] : [])].map(q).join(","))];
  return lines.join("\n");
}

export async function respondentsWorkbook(pid: string, who?: Pick<User, "role">, range?: { from?: string | null; to?: string | null }) {
  const p = await prisma.project.findUnique({ where: { id: pid }, select: { id: true, name: true } });
  if (!p) return null;
  const from = range?.from ? new Date(`${range.from}T00:00:00.000Z`) : undefined;
  const to = range?.to ? new Date(new Date(`${range.to}T00:00:00.000Z`).getTime() + 86_400_000) : undefined;
  const dateWhere: Prisma.RespondentWhereInput = from || to ? { OR: (["invitedAt", "openedAt", "endedAt"] as const).map((field) => ({ [field]: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } })) } : {};
  const withEmployee = !who || who.role === "admin" || who.role === "manager";
  const rows = await prisma.respondent.findMany({ where: { pid, ...dateWhere }, include: { user: { select: { name: true } } }, orderBy: [{ endedAt: "desc" }, { openedAt: "desc" }] });
  const { Workbook } = await import("exceljs");
  const wb = new Workbook(); wb.creator = "VORNQIS"; wb.created = new Date();
  const ws = wb.addWorksheet("Respondents", { views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  const cols = [
    ["Respondent ID", 25], ["Status", 16], ["Source", 16], ["Invited at", 23], ["Opened at", 23], ["Ended at", 23], ["LOI (min)", 13], ["Entries", 11],
    ...(withEmployee ? [["Employee", 24] as [string, number]] : []),
  ] as [string, number][];
  ws.columns = cols.map(([header, width]) => ({ header, width }));
  ws.mergeCells(1, 1, 1, cols.length);
  ws.getCell(1, 1).value = `${p.id} · ${p.name} · Respondents`;
  ws.getCell(1, 1).font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF123B33" } };
  ws.getCell(2, 1).value = "Activity period"; ws.getCell(2, 2).value = `${range?.from || "Beginning"} to ${range?.to || "Today"}`;
  ws.getCell(3, 1).value = "Generated"; ws.getCell(3, 2).value = new Date(); ws.getCell(3, 2).numFmt = "dd mmm yyyy, hh:mm";
  for (const rowNo of [2, 3]) ws.getCell(rowNo, 1).font = { bold: true, color: { argb: "FF6B6A5E" } };
  const header = ws.getRow(4); header.height = 30;
  cols.forEach(([label], i) => {
    const c = header.getCell(i + 1); c.value = label;
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123B33" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = { bottom: { style: "medium", color: { argb: "FFB8923F" } } };
  });
  rows.forEach((r, index) => {
    const values: (string | number | Date | null)[] = [r.rid, r.status, r.source === "invite" ? "Unique link" : "Open link", r.invitedAt, r.openedAt, r.endedAt, r.loi, r.opens, ...(withEmployee ? [r.user?.name ?? ""] : [])];
    const row = ws.getRow(index + 5); row.height = 22;
    values.forEach((value, i) => {
      const c = row.getCell(i + 1); c.value = value;
      c.alignment = { horizontal: "center", vertical: "middle" };
      if (i >= 3 && i <= 5) c.numFmt = "dd mmm yyyy, hh:mm";
      if (i === 6) c.numFmt = "0.0";
      if (index % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8F4EA" } };
      c.border = { bottom: { style: "thin", color: { argb: "FFD9D1BE" } } };
    });
  });
  if (rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + rows.length, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Outcome counts from respondent records whose invite, open or end timestamp falls within the export period. */
export async function respondentCountsForRange(pids: string[], from: string | null, to: string | null) {
  const start = from ? new Date(`${from}T00:00:00.000Z`) : undefined;
  const end = to ? new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000) : undefined;
  const where: Prisma.RespondentWhereInput = start || end ? { OR: (["invitedAt", "openedAt", "endedAt"] as const).map((field) => ({ [field]: { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) } })) } : {};
  const groups = await prisma.respondent.groupBy({
    by: ["pid", "status"],
    where: { pid: { in: pids }, ...where },
    _count: { _all: true, loi: true },
    _avg: { loi: true },
  });
  const result: Record<string, { completes: number; terminates: number; overquota: number; securityTerminates: number; capturedLoi: number }> = {};
  for (const pid of pids) result[pid] = { completes: 0, terminates: 0, overquota: 0, securityTerminates: 0, capturedLoi: 0 };
  const loiTotals: Record<string, { sum: number; count: number }> = {};
  for (const g of groups) {
    const row = result[g.pid]; if (!row) continue;
    if (g.status === "completed") {
      row.completes += g._count._all;
      if (g._avg.loi && g._count.loi) { const acc = loiTotals[g.pid] ??= { sum: 0, count: 0 }; acc.sum += g._avg.loi * g._count.loi; acc.count += g._count.loi; }
    } else if (g.status === "terminated") row.terminates += g._count._all;
    else if (g.status === "overquota") row.overquota += g._count._all;
    else if (g.status === "security") row.securityTerminates += g._count._all;
  }
  for (const [pid, acc] of Object.entries(loiTotals)) if (acc.count) result[pid].capturedLoi = +(acc.sum / acc.count).toFixed(1);
  return result;
}

// ── Test traffic ──────────────────────────────────────────────────────────────

export async function simulate(pid: string, count: number): Promise<{ ok: boolean; started: number }> {
  const p = await prisma.project.findUnique({ where: { id: pid } });
  if (!p) return { ok: false, started: 0 };
  const proj = dbProjectToProject(p);
  const n = Math.min(60, Math.max(1, Math.floor(count)));
  for (let i = 0; i < n; i++) {
    const rid = `SIM${rand(6)}`;
    const t = setTimeout(async () => {
      await recordOpen(p.id, rid);
      const roll = Math.random();
      const dwell = 2500 + Math.random() * 20_000;
      const t2 = setTimeout(async () => {
        if (roll < Math.max(0.15, proj.estIr / 100 * 0.8)) await recordEnd(p.id, "complete", rid, null);
        else if (roll < 0.72) await recordEnd(p.id, "terminate", rid, null);
        else if (roll < 0.80) await recordEnd(p.id, "overquota", rid, null);
        else if (roll < 0.84) await recordEnd(p.id, "security", rid, null);
        else {
          await prisma.respondent.updateMany({ where: { pid: p.id, rid, status: "started" }, data: { status: "dropped", endedAt: new Date() } });
          await prisma.monitorEvent.create({ data: { pid: p.id, rid, type: "dropped", loi: null, note: "No end status before the timeout" } });
          notify();
        }
      }, dwell);
      (t2 as unknown as { unref?: () => void }).unref?.();
    }, Math.random() * 8000);
    (t as unknown as { unref?: () => void }).unref?.();
  }
  return { ok: true, started: n };
}
