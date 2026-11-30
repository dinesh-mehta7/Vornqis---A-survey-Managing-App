"use client";
// One dialog for the whole setup flow, top to bottom:
//   (new)  name, company, completes needed  ->  Create
//   1  Redirect URLs for the company   built automatically from the survey ID, nothing to configure
//   2  The company's active link      save it: the project becomes Awarded without accepting traffic
//   3  Start survey                   explicitly switch the project to Live, then share its main link
import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Circle, Copy, Mail, RefreshCw } from "lucide-react";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";
import { BaseUrlField, Code, PlaceholderHelp, UrlRow, useBaseUrl } from "@/components/links";
import { DISPOSITIONS } from "@/lib/metrics";
import { companyMessage, entryTemplate, fixedOutcomeUrl, mainLink, PANEL_OUTCOMES, panelHasUrl, panelOutcomeRedirect, postbackUrl, RESP_ID, suggestSurveyDetails, validSurveyUrl, type OutcomeKey } from "@/lib/links";
import { api, testRedirect, usePanels, useStore } from "@/lib/store";
import { useNow } from "@/lib/hooks";
import type { RedirectResult } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

interface LinkCheckInfo { at: string; ok: boolean; note: string }

const isLocal = (base: string) => { try { const h = new URL(base).hostname; return h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".local") || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h); } catch { return false; } };

function Step({ n, done, active, title, children }: { n: number; done: boolean; active: boolean; title: string; children: React.ReactNode }) {
  return (
    <section className={cn("rounded-lg border p-4", active ? "border-primary/50" : "", !active && !done && "opacity-70")}>
      <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
        {done ? <CheckCircle2 className="h-4 w-4 text-st-complete" /> : <Circle className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} />}
        <span>{n} · {title}</span>
      </h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function CopyAll({ text, label, icon }: { text: string; label: string; icon?: "mail" }) {
  const [done, setDone] = useState(false);
  async function copy() { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* clipboard blocked */ } }
  const Icon = done ? Check : icon === "mail" ? Mail : Copy;
  return <Button onClick={copy}><Icon className="h-4 w-4" />{done ? "Copied" : label}</Button>;
}

export function SurveyDialog({ pid: start, onClose, onResult }: { pid?: string; onClose: () => void; onResult: (r: RedirectResult) => void }) {
  const { projects, snapshot } = useStore();
  const panels = usePanels();
  const b = useBaseUrl();
  const now = useNow(5000);
  const [pid, setPid] = useState<string | undefined>(start);
  const [intakeUrl, setIntakeUrl] = useState("");
  const [suggestedName, setSuggestedName] = useState("");
  const [suggestedClient, setSuggestedClient] = useState("");
  const project = projects.find((p) => p.id === pid);
  const stats = pid ? snapshot?.stats[pid] : undefined;

  // create form
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  // step 2
  const [link, setLink] = useState("");
  const [ridParam, setRidParam] = useState("");
  const [changing, setChanging] = useState(false);
  const [check, setCheck] = useState<LinkCheckInfo | null>(null);
  // step 3 / panel (display only: which panel's slug goes into the entry link)
  const [panelSel, setPanelSel] = useState<string | null>(null);
  const panel = panels.find((p) => p.id === (panelSel ?? project?.panelId));
  const ov = panelSel === null ? project?.redirectOverrides : null;
  const missing = panel ? PANEL_OUTCOMES.filter((o) => o.required && !panelHasUrl(panel, o.key, ov)) : [];
  const panelUrl = (k: OutcomeKey) => (panel ? panelOutcomeRedirect(panel, k, "[PID]", ov) ?? "" : "");

  const linkSaved = project?.approval === "APPROVED" && !!project.surveyUrl;
  const running = linkSaved && project?.status === "Live";
  const editingLink = !!project && (!linkSaved || changing);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const errors: Record<string, string> = {};
    if (!validSurveyUrl(intakeUrl)) errors.surveyUrl = "Paste a valid http(s) survey link";
    if (text("name").length < 3) errors.name = "Please enter a survey name";
    if (text("client").length < 2) errors.client = "Please enter the company name";
    if (!(Math.floor(Number(f.get("target"))) >= 1)) errors.target = "At least 1";
    setErr(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const r = await api("/api/surveys", "POST", { name: text("name"), client: text("client"), surveyUrl: intakeUrl, target: Number(f.get("target")), bidLoi: Number(f.get("bidLoi")) || 0, estIr: Number(f.get("estIr")) || 0 });
    setBusy(false);
    if (!r.ok) return setErr({ form: String(r.error ?? "Could not create the survey.") });
    setPid(String(r.id));
  }

  async function saveLink() {
    if (!pid) return;
    if (!link.trim()) return setErr({ link: "Paste the company's active link" });
    setErr({}); setBusy(true);
    const r = await api(`/api/surveys/${encodeURIComponent(pid)}`, "PATCH", { surveyUrl: link.trim(), ridParam: ridParam.trim() || undefined });
    setBusy(false);
    if (!r.ok) return setErr({ link: String(r.error ?? "Could not save the link.") });
    const c = r.check as LinkCheckInfo;
    setCheck(c); setChanging(false); setLink("");
    onResult({ code: "ok", tone: c.ok ? "success" : "warning", title: `${pid} awarded`, body: c.ok ? "Company link saved and checked. Start the survey when you are ready to field." : `Link saved and checked, but: ${c.note}. Start fieldwork when you are ready.` });
  }

  async function startFieldwork() {
    if (!pid) return;
    setBusy(true);
    const r = await api(`/api/surveys/${encodeURIComponent(pid)}/start`, "POST");
    setBusy(false);
    if (!r.ok) return setErr({ form: String(r.error ?? "Could not start the survey.") });
    onResult({ code: "ok", tone: "success", title: `${pid} is live`, body: "Fieldwork started. The respondent link is now active." });
  }

  async function recheck() {
    if (!pid) return;
    setBusy(true);
    const r = await api(`/api/surveys/${encodeURIComponent(pid)}/check`, "POST");
    setBusy(false);
    if (r.ok) setCheck(r.check as LinkCheckInfo); else setErr({ link: String(r.error ?? "Check failed.") });
  }

  async function simulate(param: string) {
    if (!pid) return;
    const loi = ((project?.bidLoi || 10) * (0.85 + Math.random() * 0.3)).toFixed(1);
    onResult(await testRedirect({ pid, status: param, rid: `SIM_${Math.floor(100000 + Math.random() * 900000)}`, loi }));
  }

  // ── Create ──
  if (!pid) {
    return (
      <Dialog open onClose={onClose} title="Add a survey link">
        <form onSubmit={create} className="space-y-4" noValidate>
          <p className="text-xs text-muted-foreground">First share this reusable callback URL with each company and ask them to configure it for all end outcomes. Then paste their configured survey link here.</p>
          <BaseUrlField state={b} label="Your public SurveyHub address" />
          {b.base && <div className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
            <p className="text-xs font-semibold">Same redirect URL for every company and survey</p>
            <UrlRow label="End-of-survey callback" url={fixedOutcomeUrl(b.base)} />
            <p className="text-[11px] text-muted-foreground">Their platform must replace <Code>[STATUS]</Code> with the outcome and <Code>{RESP_ID}</Code> with the respondent ID it receives from our main link. SurveyHub carries the project marker in that ID automatically.</p>
          </div>}
          <p className="text-xs text-muted-foreground">After they send their live survey link, paste it below. We’ll infer the name and company where the URL allows; the completes target and anything else unavailable will be requested.</p>
          <Field label="Configured survey link" error={err.surveyUrl}><Input value={intakeUrl} onChange={(e) => { const value = e.target.value; setIntakeUrl(value); const hints = suggestSurveyDetails(value); setSuggestedName(hints.name); setSuggestedClient(hints.client); }} placeholder="https://survey.client.com/s/abc123" autoFocus inputMode="url" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={suggestedName ? "Survey name · suggested" : "Survey name"} error={err.name}><Input name="name" value={suggestedName} onChange={(e) => setSuggestedName(e.target.value)} placeholder="B2B cloud security" /></Field>
            <Field label={suggestedClient ? "Company · suggested from URL" : "Company name"} error={err.client}><Input name="client" value={suggestedClient} onChange={(e) => setSuggestedClient(e.target.value)} placeholder="Gartner" /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Completes needed" error={err.target}><Input name="target" type="number" min={1} placeholder="Required" /></Field>
            <Field label="Length (min)"><Input name="bidLoi" type="number" step="0.1" min={0} placeholder="Optional" /></Field>
            <Field label="Est. incidence %"><Input name="estIr" type="number" step="0.1" min={0} max={100} placeholder="optional" /></Field>
          </div>
          {err.form && <p className="text-xs text-destructive">{err.form}</p>}
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Adding survey…" : "Add survey and start tracking"}</Button>
          </div>
        </form>
      </Dialog>
    );
  }

  if (!project) return <Dialog open onClose={onClose} title="Survey"><p className="text-xs text-muted-foreground">Loading…</p></Dialog>;

  const total = stats?.total ?? 0;
  const status = !linkSaved ? "Waiting for the company's link" : !running ? "Awarded · ready to start" : total === 0 ? "Live · waiting for the first respondent" : "Live · tracking automatically";

  return (
    <Dialog open onClose={onClose} title={`${project.id} · ${project.name}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{project.client} · {project.target.toLocaleString()} completes</p>
          <span className={cn("inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold", running ? "bg-st-complete/10 text-st-complete" : "bg-warning/15 text-warning")}>
            <span className={cn("h-1.5 w-1.5 rounded-full", running ? "bg-st-complete live-dot" : "bg-warning")} />{status}
          </span>
        </div>

        <BaseUrlField state={b} label="Public address (found automatically)" />
        {b.base && isLocal(b.base) && (
          <p className="flex gap-2 rounded border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            These URLs point to {b.base}, which the company&apos;s survey platform cannot reach. Open VORNQIS on its public address, set <Code>APP_URL</Code> on the server, or type the public address above.
          </p>
        )}

        {/* 1 ── redirect URLs */}
        <Step n={1} done={true} active={!linkSaved} title="Give these redirect URLs to the company">
          {b.base ? (
            <>
              <p className="text-xs text-muted-foreground">This callback URL is shared across all companies and surveys. SurveyHub adds a project marker to the respondent ID when it forwards the respondent, so the same callback routes to the right project. <PlaceholderHelp /></p>
              <UrlRow label="Reusable end-of-survey callback" url={fixedOutcomeUrl(b.base)} />
              <div className="flex flex-wrap items-center gap-3">
                <CopyAll icon="mail" label="Copy message for the company" text={companyMessage(b.base, project.id, project.name)} />
                <span className="text-xs text-muted-foreground">One URL and instructions, ready to paste into an email. Server postbacks go to <Code>{postbackUrl(b.base)}</Code>.</span>
              </div>
            </>
          ) : <p className="text-xs text-muted-foreground">Enter a valid public address above to see the redirect URLs.</p>}
        </Step>

        {/* 2 ── company's active link */}
        <Step n={2} done={linkSaved} active={!linkSaved} title="The company's active link">
          {editingLink ? (
            <>
              <Field label={linkSaved ? "New active link from the company" : "Active survey link the company sent"} error={err.link}>
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://survey.client.com/s/abc123?id=[ID]" className="font-mono text-[11px]" inputMode="url" />
              </Field>
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Respondent ID parameter (found automatically, change only if needed)</summary>
                <div className="mt-2 max-w-xs"><Input value={ridParam} onChange={(e) => setRidParam(e.target.value)} placeholder="auto-detected from the link, else rid" /></div>
              </details>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={saveLink} disabled={busy}>{busy ? "Saving and checking…" : "Save link · mark Awarded"}</Button>
                {linkSaved && <Button variant="outline" onClick={() => { setChanging(false); setErr({}); }}>Cancel</Button>}
                <span className="text-xs text-muted-foreground">Saving records the company's link. Fieldwork starts only when you choose Start survey.</span>
              </div>
            </>
          ) : (
            <>
              <div className="rounded border bg-muted/40 px-3 py-2">
                <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Saved company link</p>
                <p className="break-all font-mono text-[11px]">{project.surveyUrl}</p>
                <p className="mt-1 text-[10.5px] text-muted-foreground">Respondent ID goes in as <Code>{/\[RID\]|\{rid\}/i.test(project.surveyUrl) ? "the [RID] placeholder" : `?${project.ridParam}=…`}</Code></p>
              </div>
              {check && <p className={cn("text-xs", check.ok ? "text-st-complete" : "text-warning")}>{check.ok ? "✓ " : "⚠ "}{check.note}</p>}
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setChanging(true); setLink(project.surveyUrl); setRidParam(""); }}>Company sent a new link</Button>
                <Button size="sm" variant="outline" onClick={recheck} disabled={busy}><RefreshCw className="h-3.5 w-3.5" /> Check again</Button>
              </div>
            </>
          )}
        </Step>

        {/* 3 ── main link + automatic updates */}
        <Step n={3} done={running && total > 0} active={!!linkSaved} title="Start survey and share the main link">
          {!linkSaved ? <p className="text-xs text-muted-foreground">The respondent link becomes available after the company&apos;s link is saved.</p> : !running ? (
            <div className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-4">
              <p className="text-sm font-medium">This project is Awarded. Its link is saved, but respondents cannot enter until you start fieldwork.</p>
              {err.form && <p className="text-xs text-destructive">{err.form}</p>}
              <Button onClick={startFieldwork} disabled={busy}>{busy ? "Starting…" : "Start survey"}</Button>
            </div>
          ) : b.base && (
            <>
              <UrlRow label="Main link. Send this to respondents" url={mainLink(b.base, project.id)} />
              <p className="text-xs text-muted-foreground">
                Respondents open it and land on the company&apos;s survey. Each one gets an ID automatically and is tracked from that click.
                To use your own IDs (for example from a panel), add <Code>?rid={RESP_ID}</Code>: <Code>{entryTemplate(b.base, project.id, panel?.slug)}</Code>
              </p>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-live="polite">
                {[
                  { k: "Opened", v: stats?.opened ?? 0, c: "" }, { k: "In progress", v: stats?.inProgress ?? 0, c: "text-st-progress" },
                  { k: "Completed", v: stats?.completed ?? 0, c: "text-st-complete" }, { k: "Terminated", v: stats?.terminated ?? 0, c: "text-st-terminate" },
                  { k: "Quota / security", v: (stats?.overquota ?? 0) + (stats?.security ?? 0), c: "text-st-overquota" },
                ].map((x) => (
                  <div key={x.k} className="rounded border bg-muted/40 px-3 py-2"><p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{x.k}</p><p className={cn("tabular text-base font-bold", x.c)}>{x.v}</p></div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {total === 0 ? "Nothing yet. These numbers fill in by themselves when respondents arrive; no refresh, no action." : `Updating live. Last activity ${stats?.lastAt ? timeAgo(stats?.lastAt, now) : "just now"}.`}
              </p>

              <details className="text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">Fielded through a panel company? (optional)</summary>
                <div className="mt-2 space-y-2">
                  {panels.length > 0 && (
                    <Field label="Panel the respondents come from">
                      <Select value={panelSel ?? project.panelId ?? ""} onChange={(e) => setPanelSel(e.target.value)}>
                        <option value="">No panel (thank-you page at the end)</option>
                        {panels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </Select>
                    </Field>
                  )}
                  {!panel && <p className="text-muted-foreground">Without a panel, respondents see a thank-you page after the survey. To send them back to a panel, add the panel on the Panels page and pick it in <b>Edit project</b>.</p>}
                  {panel && missing.length > 0 && <p className="rounded border border-warning/40 bg-warning/10 p-2 text-warning">{panel.name} has no {missing.map((o) => o.label).join(" or ")} saved yet (Panels page).</p>}
                  {panel && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {PANEL_OUTCOMES.map((o) => (
                        <div key={o.key} className="min-w-0 rounded border bg-muted/40 px-3 py-2">
                          <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{o.label}</p>
                          <p className="truncate font-mono text-[10.5px]" title={panelUrl(o.key)}>{panelUrl(o.key) || "Not set"}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <span className="text-xs text-muted-foreground">Test the whole loop yourself (test traffic is removable in Admin)</span>
                <div className="flex flex-wrap gap-1.5">
                  {DISPOSITIONS.map((d) => <button key={d.key} onClick={() => simulate(d.param)} className={cn("rounded px-2.5 py-1 text-xs font-semibold hover:brightness-110", d.soft, d.text)}>+1 {d.singular}</button>)}
                </div>
              </div>
            </>
          )}
        </Step>

        <div className="flex justify-end border-t pt-3"><Button variant="outline" onClick={onClose}>Close</Button></div>
      </div>
    </Dialog>
  );
}
