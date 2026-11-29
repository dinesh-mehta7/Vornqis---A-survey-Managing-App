import type { DispositionKey, Project, RespondentStatus } from "./types";

export type IrFormula = "standard" | "inclusive";
export const IR_FORMULAS: Record<IrFormula, string> = {
  standard: "Completes ÷ (Completes + Terminates)",
  inclusive: "Completes ÷ (Completes + Terminates + Overquota)",
};

/** Single source for every disposition: labels, colours and the redirect `status` param.
 *  Colours are theme variables (see globals.css) so they adapt to Light and Black. */
export const DISPOSITIONS: {
  key: DispositionKey; label: string; singular: string; note: string; param: string; respondent: RespondentStatus;
  color: string; text: string; soft: string; dot: string;
}[] = [
  { key: "completes", label: "Completes", singular: "Complete", note: "Finished interviews", param: "complete", respondent: "completed", color: "hsl(var(--st-complete))", text: "text-st-complete", soft: "bg-st-complete/10", dot: "bg-st-complete" },
  { key: "terminates", label: "Terminates", singular: "Terminate", note: "Screened out", param: "terminate", respondent: "terminated", color: "hsl(var(--st-terminate))", text: "text-st-terminate", soft: "bg-st-terminate/10", dot: "bg-st-terminate" },
  { key: "overquota", label: "Overquota", singular: "Overquota", note: "Quota cell already full", param: "overquota", respondent: "overquota", color: "hsl(var(--st-overquota))", text: "text-st-overquota", soft: "bg-st-overquota/10", dot: "bg-st-overquota" },
  { key: "securityTerminates", label: "Security", singular: "Security terminate", note: "Speeders, bots, geo/IP flags", param: "security", respondent: "security", color: "hsl(var(--st-security))", text: "text-st-security", soft: "bg-st-security/10", dot: "bg-st-security" },
];
export const DISPOSITION = Object.fromEntries(DISPOSITIONS.map((d) => [d.key, d])) as Record<DispositionKey, (typeof DISPOSITIONS)[number]>;

export const clicks = (p: Record<DispositionKey, number>) => p.completes + p.terminates + p.overquota + p.securityTerminates;

export function irOf(p: Pick<Project, "completes" | "terminates" | "overquota">, f: IrFormula) {
  const base = p.completes + p.terminates + (f === "inclusive" ? p.overquota : 0);
  return base > 0 ? (p.completes / base) * 100 : 0;
}

export interface Summary extends Record<DispositionKey, number> {
  clicks: number; target: number; quotaPct: number; ir: number; estIr: number; loi: number; bidLoi: number;
}

export function summarize(list: Project[], f: IrFormula): Summary {
  const s = { completes: 0, terminates: 0, overquota: 0, securityTerminates: 0, target: 0 };
  let loi = 0, bid = 0, est = 0;
  for (const p of list) {
    s.completes += p.completes; s.terminates += p.terminates; s.overquota += p.overquota;
    s.securityTerminates += p.securityTerminates; s.target += p.target;
    loi += p.capturedLoi * p.completes; bid += p.bidLoi * p.completes; est += p.estIr * p.target;
  }
  return {
    ...s, clicks: clicks(s), ir: irOf(s, f),
    quotaPct: s.target ? Math.min(100, Math.round((s.completes / s.target) * 100)) : 0,
    estIr: s.target ? est / s.target : 0,
    loi: s.completes ? loi / s.completes : 0,
    bidLoi: s.completes ? bid / s.completes : 0,
  };
}

export const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);

/** Respondent lifecycle states shown on the live monitor, in funnel order. */
export const RESPONDENT_STATUS: { key: RespondentStatus; label: string; note: string; color: string; text: string; soft: string; dot: string }[] = [
  { key: "invited", label: "Not opened", note: "Link issued, never clicked", color: "hsl(var(--st-unopened))", text: "text-st-unopened", soft: "bg-st-unopened/10", dot: "bg-st-unopened" },
  { key: "started", label: "In progress", note: "Opened, no end status yet", color: "hsl(var(--st-progress))", text: "text-st-progress", soft: "bg-st-progress/10", dot: "bg-st-progress" },
  { key: "completed", label: "Completed", note: "Reached the complete redirect", color: "hsl(var(--st-complete))", text: "text-st-complete", soft: "bg-st-complete/10", dot: "bg-st-complete" },
  { key: "terminated", label: "Terminated", note: "Screened out", color: "hsl(var(--st-terminate))", text: "text-st-terminate", soft: "bg-st-terminate/10", dot: "bg-st-terminate" },
  { key: "overquota", label: "Overquota", note: "Quota full", color: "hsl(var(--st-overquota))", text: "text-st-overquota", soft: "bg-st-overquota/10", dot: "bg-st-overquota" },
  { key: "security", label: "Security", note: "Flagged by the survey", color: "hsl(var(--st-security))", text: "text-st-security", soft: "bg-st-security/10", dot: "bg-st-security" },
  { key: "dropped", label: "Dropped", note: "Opened, then went silent past the timeout", color: "hsl(var(--st-dropped))", text: "text-st-dropped", soft: "bg-st-dropped/10", dot: "bg-st-dropped" },
];
export const RESPONDENT = Object.fromEntries(RESPONDENT_STATUS.map((d) => [d.key, d])) as Record<RespondentStatus, (typeof RESPONDENT_STATUS)[number]>;
