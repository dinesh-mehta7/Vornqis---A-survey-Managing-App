// Quick-add lets the operator choose Awarded or Live. Awarded links stay inactive until explicitly started.
// Projects edited through the separate setup flow can also use attachLink and runLinkCheck.
// Survey platforms redirect to /r (or post to /api/hit); recordEnd() updates respondent status live.
// Reads that feed the live stream are in db.ts; everything that changes setup state is here.
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { forgetProjects, notify } from "./db";
import { checkLink, type LinkCheck } from "./linkcheck";
import { audit } from "./users";
import prisma from "./prisma";
import { detectRidParam, entryPath, surveyTarget, validSurveyUrl } from "../links";
import type { Approval, User } from "../types";

const rand = (n: number) => randomBytes(n).toString("base64url").replace(/[-_]/g, "x").slice(0, n).toUpperCase();
type Ok<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

interface SurveyInput { name?: unknown; client?: unknown; target?: unknown; bidLoi?: unknown; estIr?: unknown; surveyUrl?: unknown; ridParam?: unknown; status?: unknown }

function parseBasics(input: SurveyInput): Ok<{ data: { name: string; client: string; target: number; bidLoi: number; estIr: number } }> {
  const name = String(input.name ?? "").trim();
  if (name.length < 3 || name.length > 120) return fail("Enter a survey name (3 to 120 characters).");
  const client = String(input.client ?? "").trim();
  if (client.length < 2 || client.length > 120) return fail("Enter the company's name.");
  const target = Math.floor(Number(input.target));
  if (!Number.isFinite(target) || target < 1 || target > 1_000_000) return fail("Enter how many completes are needed (at least 1).");
  const loi = Number(input.bidLoi ?? 0);
  if (!Number.isFinite(loi) || loi < 0 || loi > 600) return fail("Survey length must be between 0 and 600 minutes.");
  const ir = Number(input.estIr ?? 0);
  if (!Number.isFinite(ir) || ir < 0 || ir > 100) return fail("Estimated incidence must be between 0 and 100 %.");
  return { ok: true, data: { name, client, target, bidLoi: loi, estIr: ir } };
}

async function nextProjectId(): Promise<string> {
  const ids = await prisma.project.findMany({ select: { id: true } });
  const max = Math.max(100, ...ids.map((p) => parseInt(p.id.split("-")[1] ?? "", 10) || 0));
  return `SH-${max + 1}`;
}

// ── Step 1 ──────────────────────────────────────────────────────────────────────
/** Creates a survey and its tracked respondent link, in the chosen Awarded or Live state. */
export async function createSurvey(u: Pick<User, "email">, input: SurveyInput): Promise<Ok<{ id: string; ridParam: string }>> {
  const p = parseBasics(input); if (!p.ok) return p;
  const status = String(input.status ?? "Awarded");
  if (status !== "Awarded" && status !== "Live") return fail("Choose Awarded or Live.");
  const surveyUrl = String(input.surveyUrl ?? "").trim();
  if (!surveyUrl) return fail("Paste the company's survey link.");
  if (!validSurveyUrl(surveyUrl)) return fail("The survey link must be a full http(s) address without a username or password.");
  const givenRidParam = String(input.ridParam ?? "").trim();
  if (givenRidParam && !/^[A-Za-z_][\w-]{0,31}$/.test(givenRidParam)) return fail("The respondent ID parameter may use letters, numbers, dash and underscore only.");
  const ridParam = givenRidParam || detectRidParam(surveyUrl);
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = await nextProjectId();
    try {
      await prisma.project.create({ data: {
        id, ...p.data, status, approval: "APPROVED", surveyUrl,
        ridParam,
      } });
      after(() => audit(u.email, "survey.create", `${id} · ${p.data.name} · ${p.data.client}`).catch((error) => console.error("[surveyhub] survey create audit failed", error)));
      forgetProjects();
      notify();
      return { ok: true, id, ridParam };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // two requests raced for the same ID
      throw e;
    }
  }
  return fail("Could not allocate a survey ID. Try again.");
}

// ── Step 2 ──────────────────────────────────────────────────────────────────────
const CHECK_WAIT_MS = 9_000;
async function checkWithin(target: string | null): Promise<LinkCheck> {
  if (!target) return { ok: false, note: "The link is not a valid http(s) address." };
  const slow: LinkCheck = { ok: false, note: "The check took too long. The link was saved anyway; open it once yourself to confirm." };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const r = await Promise.race([checkLink(target), new Promise<LinkCheck>((res) => { timer = setTimeout(() => res(slow), CHECK_WAIT_MS); })]);
  clearTimeout(timer);
  return r;
}

/**
 * The company's ACTIVE survey link arrives. It is saved, the respondent-ID parameter is worked out from the link (unless one is
 * given), and the survey goes live on its own (DRAFT -> APPROVED). A link already saved can be replaced when the company sends a
 * new one. The reachability check only informs: a link that blocks bots must not stop the survey from going live.
 */
export async function attachLink(u: Pick<User, "email">, id: string, input: SurveyInput): Promise<Ok<{ approval: Approval; ridParam: string; check: { at: string; ok: boolean; note: string } }>> {
  const cur = await prisma.project.findUnique({ where: { id } });
  if (!cur) return fail("Survey not found.");
  const surveyUrl = String(input.surveyUrl ?? "").trim();
  if (!surveyUrl) return fail("Paste the company's active survey link.");
  if (!validSurveyUrl(surveyUrl)) return fail("The survey link must be a full http(s) address without a username or password.");
  const given = String(input.ridParam ?? "").trim();
  if (given && !/^[A-Za-z_][\w-]{0,31}$/.test(given)) return fail("The respondent ID parameter may use letters, numbers, dash and underscore only.");
  const ridParam = given || detectRidParam(surveyUrl);

  const at = new Date();
  await prisma.project.update({
    where: { id },
    data: { surveyUrl, ridParam, approval: "APPROVED", ...(!cur.surveyUrl ? { status: "Awarded" as const } : {}), linkCheckedAt: null, linkCheckOk: null, linkCheckNote: "Reachability check is running in the background." },
  });
  forgetProjects();
  notify();
  const target = surveyTarget({ surveyUrl, ridParam }, "SHLINKCHECK");
  after(() => audit(u.email, cur.surveyUrl ? "survey.link.change" : "survey.link", id).catch((error) => console.error("[surveyhub] survey link audit failed", error)));
  after(async () => {
    try {
      const check = await checkWithin(target);
      const updated = await prisma.project.updateMany({
        where: { id, surveyUrl, ridParam },
        data: { linkCheckedAt: new Date(), linkCheckOk: check.ok, linkCheckNote: check.note },
      });
      if (updated.count) { forgetProjects(); notify(); }
    } catch (error) { console.error("[surveyhub] background survey link check failed", error); }
  });
  return { ok: true, approval: "APPROVED", ridParam, check: { at: at.toISOString(), ok: true, note: "Reachability check is running in the background." } };
}

/** Starts a project only after its external survey link has been saved. */
export async function startAwardedProject(u: Pick<User, "email">, id: string): Promise<Ok> {
  const p = await prisma.project.findUnique({ where: { id } });
  if (!p) return fail("Survey not found.");
  if (p.approval !== "APPROVED" || !p.surveyUrl) return fail("Save the company's survey link before starting fieldwork.");
  if (p.status === "Live") return { ok: true };
  if (p.status !== "Awarded" && p.status !== "Paused") return fail("Only an awarded or paused project can be started.");
  await prisma.project.update({ where: { id }, data: { status: "Live" } });
  after(() => audit(u.email, "survey.start", id).catch((e) => console.error("[surveyhub] survey start audit could not be recorded", e)));
  forgetProjects();
  notify();
  return { ok: true };
}

/** Re-runs the reachability check on the saved link. */
export async function runLinkCheck(u: Pick<User, "email">, id: string): Promise<Ok<{ check: { at: string; ok: boolean; note: string } }>> {
  const p = await prisma.project.findUnique({ where: { id } });
  if (!p || !p.surveyUrl) return fail("This survey has no company link yet.");
  const r = await checkWithin(surveyTarget({ surveyUrl: p.surveyUrl, ridParam: p.ridParam }, "SHLINKCHECK"));
  const at = new Date();
  await prisma.project.update({ where: { id }, data: { linkCheckedAt: at, linkCheckOk: r.ok, linkCheckNote: r.note } });
  await audit(u.email, "survey.check", `${id}: ${r.ok ? "reachable" : "problem"} · ${r.note}`);
  return { ok: true, check: { at: at.toISOString(), ok: r.ok, note: r.note } };
}

// ── Employee ────────────────────────────────────────────────────────────────────
const FINAL = new Set(["completed", "terminated", "overquota", "security"]);

/**
 * Gives the employee a personal respondent ID for an approved, live survey and returns the tracked entry path.
 * Opening it records the start, forwards to the company's survey with that ID, and the later outcome redirect
 * (which carries the same ID) updates this employee's status. One attempt per employee per survey.
 */
export async function startSurvey(u: Pick<User, "id" | "email">, pidIn: unknown): Promise<Ok<{ path: string; resumed: boolean }>> {
  const pid = String(pidIn ?? "").trim();
  const p = await prisma.project.findUnique({ where: { id: pid } });
  if (!p || p.approval !== "APPROVED" || !p.surveyUrl) return fail("This survey is not available.");
  const existing = await prisma.respondent.findUnique({ where: { pid_userId: { pid, userId: u.id } } });
  if (existing && FINAL.has(existing.status)) return fail("You have already finished this survey. It can only be taken once.");
  if (p.status !== "Live") return fail("This survey is not accepting responses right now.");
  if (existing) return { ok: true, path: entryPath(pid, existing.rid), resumed: true };

  const rid = `EMP${rand(8)}`;
  try {
    await prisma.respondent.create({ data: { rid, pid, userId: u.id, status: "invited", source: "invite", invitedAt: new Date(), opens: 0 } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") { // double click: the first request won
      const again = await prisma.respondent.findUnique({ where: { pid_userId: { pid, userId: u.id } } });
      if (again) return { ok: true, path: entryPath(pid, again.rid), resumed: true };
    }
    throw e;
  }
  await prisma.monitorEvent.create({ data: { pid, rid, type: "invited", loi: null, note: "Employee started the survey" } });
  forgetProjects();
  notify();
  return { ok: true, path: entryPath(pid, rid), resumed: false };
}
