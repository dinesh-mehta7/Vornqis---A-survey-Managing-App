// Shared end-of-survey redirect: /r?status=[STATUS]&rid=[RESP_ID]&loi=[LOI_MIN]. Optional pid is supported for older setups.
// 1. Records the outcome in the background (retrying if the database drops the connection, so a finished respondent
//    is never lost to a network hiccup).
// 2. Sends the respondent back to the panel company: the panel's saved Complete / Terminate / Overquota / Security
//    URL with the respondent's ID filled in. If there is no panel URL to use (employee attempt, project without a panel,
//    URL not set yet), shows the neutral thank-you page instead.
import { NextResponse } from "next/server";
import { endRedirect, entryProject, isEndStatus, projectIdForRid, recordEndLater } from "@/lib/server/db";
import { html } from "@/lib/server/page";
import { clientIp, rateLimited } from "@/lib/server/auth";
import { later } from "@/lib/server/background";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const ip = clientIp(req);
  if (ip && rateLimited(`end:${ip}`, 600, 60_000)) return html("Too many requests", "Please wait a moment and try again.", false, 429);
  const q = new URL(req.url).searchParams;
  let pid = q.get("pid")?.trim() ?? "";
  const invalid = () => html("This link is not valid", "Please contact the person who sent you the survey.", false, 400);
  if (!isEndStatus(q.get("status")) || !q.get("rid")) return invalid();

  if (!pid) {
    try { pid = await projectIdForRid(q.get("rid")) ?? ""; } catch { /* handled as an unrecognized respondent below */ }
  }
  if (!pid) return html("Survey not identified", "This ID was not issued by a tracked survey link. Configure a project redirect that includes pid=SH-101, or return the exact respondent ID from the /s/SH-101 link.", false, 400);

  let known = true; // if the database cannot answer right now, trust the link and let the retry sort it out
  try { known = (await entryProject(pid)) !== null; } catch { /* unreachable: keep going */ }
  if (!known) return invalid();

  later(() => recordEndLater(pid, q.get("status"), q.get("rid"), q.get("loi")));

  let to: string | null = null;
  try { to = await endRedirect(pid, q.get("status"), q.get("rid")); } catch { /* could not look the panel up: thank-you page */ }
  if (to) return NextResponse.redirect(to, { status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  return html("Thank you", "Your response has been recorded. You can close this tab.", true);
}
