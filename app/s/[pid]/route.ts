// Tracked entry link: /s/SH-101?panel=acme-panel&rid=ABC (panel is optional: the project's own panel is used without it). Forwards the respondent to the real survey immediately and records the
// open in the background, so a slow or briefly unreachable database never delays or breaks the link.
import { NextResponse } from "next/server";
import { cleanRid, entryProject, newRid, recordOpenLater } from "@/lib/server/db";
import { html } from "@/lib/server/page";
import { later } from "@/lib/server/background";
import { clientIp, rateLimited } from "@/lib/server/auth";
import { safeDecode, surveyTarget } from "@/lib/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PREFETCH = /bot|crawl|spider|preview|slurp|facebookexternalhit|whatsapp|slack|skypeuri|safelinks|protection|barracuda|proofpoint|mimecast|headlesschrome/i;

async function handle(req: Request, ctx: { params: Promise<{ pid: string }> }) {
  const ip = clientIp(req);
  if (ip && rateLimited(`open:${ip}`, 600, 60_000)) return html("Too many requests", "Please wait a moment and try again.", false, 429);
  const pid = safeDecode((await ctx.params).pid);
  const prefetch = req.method === "HEAD" || PREFETCH.test(req.headers.get("user-agent") ?? "");

  let project;
  try { project = await entryProject(pid); }
  catch { return html("Temporarily unavailable", "Please try this link again in a minute.", false, 503); }

  if (!project) return html("This link is not valid", "Please contact the person who sent you the survey.", false, 404);
  if (project.approval !== "APPROVED" && !prefetch) return html("Survey not open yet", "This survey is not open yet. Please try again later.", false, 503);
  if (project.status === "Awarded") return html("Survey not started", "This project is awarded. Please wait until fieldwork is started.", false, 410);
  if (project.status !== "Live" && !prefetch) return html("Survey not available", "This survey is not accepting responses right now.", false, 410);

  const q = new URL(req.url).searchParams;
  const prefix = `SHARED.${project.id}.`;
  const rid = (cleanRid(q.get("rid")) || newRid()).slice(0, Math.max(1, 64 - prefix.length));
  // Carry the project marker in the respondent ID so shared fixed /r callbacks can route without a pid parameter.
  const callbackRid = `SHARED.${project.id}.${rid}`;
  const target = surveyTarget(project, callbackRid);
  if (!target) return html("Survey not ready", "This survey has no destination link yet. Please try again later.", false, 503);

  if (!prefetch) later(() => recordOpenLater(project.id, rid, q.get("panel")));
  return NextResponse.redirect(target, 302);
}
export const GET = handle;
export const HEAD = handle;
