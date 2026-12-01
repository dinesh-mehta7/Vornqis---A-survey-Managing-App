// The ONE place that builds or checks a URL. Pure helpers, used by the server and the browser.
//
// The link flow:
//   1. Us      → company        the four fixed status redirects, reusable across surveys                 (fixedOutcomeUrls)
//   2. Company → us             its ACTIVE survey link                                                   (saved on the project)
//   3. Us      → respondents    the main link   {base}/s/{pid}   opens are logged, respondent is forwarded (mainLink)
//   4. Survey  → outcome link   {base}/r?pid={pid}&status=...&rid=[RESP_ID]  (or a postback to {base}/api/hit) → status updates by itself
//   5. Us      → panel link     optional: a panel's own Complete / Terminate / Overquota URL, with the respondent ID filled in
//                               (panelRedirectUrl). The panel's URLs are saved once per panel and reused by all its projects.
import type { Project } from "./types";

/** Placeholders the company / panel replaces with its own variable. */
export const RESP_ID = "[RESP_ID]";
export const LOI_MIN = "[LOI_MIN]";

const enc = encodeURIComponent;
const HAS_RID = /\[RID\]|\{rid\}/i;          // test only: a /g regex keeps state between .test() calls
const RID_PLACEHOLDER = /\[RID\]|\{rid\}/gi;  // replace only

// ── Base address of this system ────────────────────────────────────────────────

/** Tidies what a person typed into a "base URL" box: http(s) only, no query/hash, no trailing slash. "" when unusable. */
export function cleanBase(raw: string | null | undefined): string {
  let s = (raw ?? "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`; // "survey.mycompany.com" → https://…
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return "";
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
  } catch { return ""; }
}

/** Best-effort suggestions from a pasted provider link. Query values take priority; the host/path are only sensible fallbacks. */
export function suggestSurveyDetails(raw: string): { name: string; client: string } {
  const clean = (s: string) => s.replace(/[+_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
  try {
    const u = new URL(raw);
    const pick = (keys: string[]) => { for (const k of keys) { const v = u.searchParams.get(k); if (v?.trim()) return clean(v.trim()); } return ""; };
    const labels = u.hostname.replace(/^www\./, "").split(".");
    const providers = /^(qualtrics|surveymonkey|typeform|alchemer|surveygizmo|questionpro|forms|formstack)$/i;
    const provider = labels.some((part) => providers.test(part));
    const generic = /^(survey|surveys|forms|research|panel|app|portal)$/i;
    const host = provider ? "" : (generic.test(labels[0]) ? labels[1] : labels[0]);
    const path = decodeURIComponent(u.pathname.split("/").filter(Boolean).at(-1) ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
    const pathName = /^[a-z0-9]{1,20}$/i.test(path) && !/[-_]/.test(path) ? "" : clean(path);
    return {
      name: pick(["survey", "survey_name", "title", "project", "campaign", "name"]) || pathName,
      client: pick(["company", "client", "brand", "advertiser", "organization", "org"]) || (host ? clean(host) : ""),
    };
  } catch { return { name: "", client: "" }; }
}

// ── Our own links ──────────────────────────────────────────────────────────────

/** Path of the tracked entry link. Without `rid` an ID is created automatically on open. */
export const entryPath = (pid: string, rid?: string) => `/s/${enc(pid)}${rid ? `?rid=${enc(rid)}` : ""}`;

/** Entry link to hand to a panel: the panel replaces [RESP_ID] with its own respondent variable.
 *  Pass the panel's slug so every respondent from that link is sent back to that panel at the end. */
export const entryTemplate = (base: string, pid: string, panelSlug?: string | null) =>
  `${cleanBase(base)}/s/${enc(pid)}?${panelSlug ? `panel=${enc(panelSlug)}&` : ""}rid=${RESP_ID}`;

/** Entry link for one known respondent (used in the exported links file). */
export const entryUrl = (base: string, pid: string, rid: string) => `${cleanBase(base)}${entryPath(pid, rid)}`;

/** THE link respondents are given. It needs no ID: one is created on open. A panel can still add its own with `?rid=`. */
export const mainLink = (base: string, pid: string) => `${cleanBase(base)}/s/${enc(pid)}`;

export type OutcomeKey = "complete" | "terminate" | "overquota" | "security";
export const OUTCOMES: { key: OutcomeKey; label: string; note: string }[] = [
  { key: "complete", label: "Complete URL", note: "Respondent finished the survey" },
  { key: "terminate", label: "Terminate URL", note: "Respondent was screened out" },
  { key: "overquota", label: "Overquota URL", note: "The quota is already full" },
  { key: "security", label: "Security Terminate URL", note: "Flagged: speeder, bot, bad IP or geo" },
];

/** End-of-survey redirect for one outcome. Only "complete" carries the optional interview length. */
export const outcomeUrl = (base: string, pid: string, status: OutcomeKey) =>
  `${cleanBase(base)}/r?pid=${enc(pid)}&status=${status}&rid=${RESP_ID}${status === "complete" ? `&loi=${LOI_MIN}` : ""}`;

/** One reusable callback for every survey. A unique respondent ID resolves its project when the callback arrives. */
export const fixedOutcomeUrl = (base: string) =>
  `${cleanBase(base)}/r?status=[STATUS]&rid=${RESP_ID}&loi=${LOI_MIN}`;

/** Four fixed, reusable redirects. The respondent ID marker routes each result to its survey automatically. */
export const fixedOutcomeUrls = (base: string) =>
  Object.fromEntries(OUTCOMES.map((o) => [o.key, `${cleanBase(base)}/r?status=${o.key}&rid=${RESP_ID}${o.key === "complete" ? `&loi=${LOI_MIN}` : ""}`])) as Record<OutcomeKey, string>;

export const outcomeUrls = (base: string, pid: string) =>
  Object.fromEntries(OUTCOMES.map((o) => [o.key, outcomeUrl(base, pid, o.key)])) as Record<OutcomeKey, string>;

/** Server-to-server alternative to the outcome redirects. Same query string. */
export const postbackUrl = (base: string) => `${cleanBase(base)}/api/hit`;

// ── The company's survey link ──────────────────────────────────────────────────

/** Valid http(s) survey link? ([RID] / {rid} placeholders are allowed.) */
export function validSurveyUrl(raw: string): boolean {
  try {
    const u = new URL(raw.replace(RID_PLACEHOLDER, "x"));
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && raw.length <= 2000; // no embedded credentials
  } catch { return false; }
}

/** Finds which query parameter of the company's link is meant to carry the respondent ID, so nobody has to type it.
 *  A `[RID]` / `{rid}` placeholder anywhere wins (the parameter name is then not used). Otherwise the first parameter whose value is
 *  empty, a placeholder (`[ID]`, `{pid}`, `<id>`, `XXXX`) or a bare ID-like word; otherwise a parameter literally named
 *  rid / pid / id / uid / respid / respondent... Falls back to `rid`. */
export function detectRidParam(raw: string): string {
  const fallback = "rid";
  if (HAS_RID.test(raw)) return fallback;
  try {
    const u = new URL(raw.replace(RID_PLACEHOLDER, "x"));
    const NAMED = /^(rid|pid|id|uid|respid|resp_id|respondent|respondentid|respondent_id|participant|participantid|psid|user_id|userid|ref)$/i;
    const PLACEHOLDER = /^(|\[.*\]|\{.*\}|<.*>|%7b.*%7d|x{3,}|\*+|id|rid|pid|uid|respid|your_?id|respondent_?id|participant_?id)$/i;
    for (const [k, v] of u.searchParams) if (PLACEHOLDER.test(v.trim()) && /^[A-Za-z_][\w-]{0,31}$/.test(k)) return k;
    for (const [k] of u.searchParams) if (NAMED.test(k) && /^[A-Za-z_][\w-]{0,31}$/.test(k)) return k;
  } catch { /* invalid link: caller validates separately */ }
  return fallback;
}

/** Where a respondent is sent: the survey link with the respondent ID filled in, through a [RID]/{rid} placeholder
 *  or the project's ID parameter. Returns null when the stored link is unusable, so callers never crash on bad data. */
export function surveyTarget(p: Pick<Project, "surveyUrl" | "ridParam">, rid: string): string | null {
  if (!p.surveyUrl || !validSurveyUrl(p.surveyUrl)) return null;
  if (HAS_RID.test(p.surveyUrl)) return p.surveyUrl.replace(RID_PLACEHOLDER, enc(rid));
  const u = new URL(p.surveyUrl);
  u.searchParams.set(p.ridParam || "rid", rid);
  return u.toString();
}

/** decodeURIComponent that never throws on a stray "%". */
export function safeDecode(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }

// ── The panel company's redirect URLs ──────────────────────────────────────────

/** Where we send the respondent after the survey: one saved URL per outcome. "security" is optional (falls back to terminate). */
export type PanelUrls = Partial<Record<OutcomeKey, string>>;
export const PANEL_URL_FIELD: Record<OutcomeKey, "completeUrl" | "terminateUrl" | "overquotaUrl" | "securityUrl"> = {
  complete: "completeUrl", terminate: "terminateUrl", overquota: "overquotaUrl", security: "securityUrl",
};
export const PANEL_OUTCOMES = OUTCOMES.map((o) => ({
  ...o, field: PANEL_URL_FIELD[o.key], required: o.key !== "security",
  label: o.key === "overquota" ? "Quota Full URL" : o.label,
}));

// Every spelling a panel might use for "put the respondent's ID here".
const PANEL_ID_PLACEHOLDER = /\[(?:PID|RID|RESP_ID|RESPID)\]|\{(?:pid|rid|resp_id|respid)\}/gi;
const HAS_PANEL_ID = /\[(?:PID|RID|RESP_ID|RESPID)\]|\{(?:pid|rid|resp_id|respid)\}/i;

/** Valid panel redirect URL? Same rules as a survey link (http(s), no embedded credentials); placeholders are allowed. */
export function validPanelUrl(raw: string): boolean {
  try {
    const u = new URL(raw.replace(PANEL_ID_PLACEHOLDER, "x"));
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && raw.length <= 2000;
  } catch { return false; }
}

/** The panel's URL with the respondent's ID filled in: through a placeholder if the URL has one, otherwise as `?<idParam>=<id>`. */
export function panelRedirectUrl(template: string, idParam: string, rid: string): string | null {
  if (!template || !validPanelUrl(template)) return null;
  if (HAS_PANEL_ID.test(template)) return template.replace(PANEL_ID_PLACEHOLDER, enc(rid));
  const u = new URL(template);
  u.searchParams.set(/^[A-Za-z_][\w-]{0,31}$/.test(idParam) ? idParam : "pid", rid);
  return u.toString();
}

/** Which saved URL applies to an outcome. A project-specific override wins over the panel's standard URL;
 *  a missing Security URL falls back to Terminate (a flagged respondent is a screen-out to the panel). */
export function pickPanelUrl(outcome: OutcomeKey, panel: Partial<Record<(typeof PANEL_URL_FIELD)[OutcomeKey], string>>, overrides?: PanelUrls | null): string {
  const own = (k: OutcomeKey) => (overrides?.[k] || "").trim() || (panel[PANEL_URL_FIELD[k]] || "").trim();
  return own(outcome) || (outcome === "security" ? own("terminate") : "");
}

// ── One URL from the panel ─────────────────────────────────────────────────────
// Most panels give a single redirect URL. We add the outcome to it: through a [STATUS] placeholder if the URL has one,
// otherwise as `?<statusParam>=<word>`. The respondent ID goes in the same way as for the separate URLs.
export const STATUS_WORD: Record<OutcomeKey, string> = { complete: "complete", terminate: "terminate", overquota: "overquota", security: "security" };
const STATUS_PLACEHOLDER = /\[STATUS\]|\{status\}/gi;
const HAS_STATUS = /\[STATUS\]|\{status\}/i;

export interface PanelLike { completeUrl: string; terminateUrl: string; overquotaUrl: string; securityUrl: string; singleUrl: string; statusParam: string; idParam: string }

/** The panel can return respondents for this outcome: it has its own URL for it, or one single URL. */
export const panelHasUrl = (panel: Pick<PanelLike, "singleUrl" | "completeUrl" | "terminateUrl" | "overquotaUrl" | "securityUrl">, outcome: OutcomeKey, overrides?: PanelUrls | null) =>
  !!(pickPanelUrl(outcome, panel, overrides) || panel.singleUrl.trim());

/** Final URL for one respondent and outcome, or null when there is nothing usable (caller shows the thank-you page).
 *  Order: project-specific URL, the panel's own URL for that outcome, then the panel's single URL. */
export function panelOutcomeRedirect(panel: PanelLike, outcome: OutcomeKey, rid: string, overrides?: PanelUrls | null): string | null {
  const own = pickPanelUrl(outcome, panel, overrides);
  if (own) return panelRedirectUrl(own, panel.idParam, rid);
  const single = panel.singleUrl.trim();
  if (!single) return null;
  const word = STATUS_WORD[outcome];
  const out = panelRedirectUrl(single.replace(STATUS_PLACEHOLDER, enc(word)), panel.idParam, rid);
  if (!out || HAS_STATUS.test(single)) return out;
  const u = new URL(out);
  u.searchParams.set(/^[A-Za-z_][\w-]{0,31}$/.test(panel.statusParam) ? panel.statusParam : "status", word);
  return u.toString();
}

// ── The message to send the company ────────────────────────────────────────────

/** Ready-to-send text for the company: four status-specific redirect URLs and the server postback address. */
export function companyMessage(base: string, pid: string, surveyName: string): string {
  const urls = fixedOutcomeUrls(base);
  return [
    `Survey: ${surveyName}${pid ? ` (${pid})` : ""}`,
    ``,
    `Please set the matching fixed redirect URL for each survey outcome. Each URL already includes its status.`,
    ``,
    ...OUTCOMES.map((o) => `${o.label}: ${urls[o.key]}`),
    ``,
    `Replace ${RESP_ID} with the respondent ID received from our main link. On the Complete link, replace ${LOI_MIN} with interview length in minutes (or remove loi if unavailable). Return the respondent ID unchanged.`,
    ``,
    `If your platform can call a URL instead of redirecting the respondent, use the same query on: ${postbackUrl(base)}`,
    ``,
    `Then send us your ACTIVE survey link. That is the only thing we still need.`,
  ].join("\n");
}
