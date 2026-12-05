"use client";
// One screen to add a survey, choose its initial state, then show its tracked respondent link.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, RefreshCw } from "lucide-react";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";
import { BaseUrlField, CopyRedirectsButton, UrlRow, useBaseUrl } from "@/components/links";
import { DISPOSITIONS } from "@/lib/metrics";
import { mainLink, PANEL_OUTCOMES, panelHasUrl, panelOutcomeRedirect, suggestSurveyDetails, validSurveyUrl, type OutcomeKey } from "@/lib/links";
import { api, testRedirect, upsertProject, usePanels, useStore } from "@/lib/store";
import { useNow } from "@/lib/hooks";
import type { Project, RedirectResult } from "@/lib/types";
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

export function SurveyDialog({ pid: start, onClose, onResult }: { pid?: string; onClose: () => void; onResult: (r: RedirectResult) => void }) {
  const { projects, snapshot } = useStore();
  const panels = usePanels();
  const b = useBaseUrl();
  const now = useNow(5000);
  const [pid, setPid] = useState<string | undefined>(start);
  const [intakeUrl, setIntakeUrl] = useState("");
  const [newStatus, setNewStatus] = useState<"Awarded" | "Live">("Awarded");
  const [suggestedName, setSuggestedName] = useState("");
  const [suggestedClient, setSuggestedClient] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [clientEdited, setClientEdited] = useState(false);
  const [formStage, setFormStage] = useState<1 | 2>(1);
  const wizardRef = useRef<HTMLDivElement>(null);
  const [wizardHeight, setWizardHeight] = useState<number>();
  const project = projects.find((p) => p.id === pid);
  const stats = pid ? snapshot?.stats[pid] : undefined;

  function updateIntakeUrl(value: string) {
    setIntakeUrl(value);
    setErr({});
    if (!validSurveyUrl(value)) return;
    const hints = suggestSurveyDetails(value);
    if (!nameEdited && hints.name) setSuggestedName(hints.name);
    if (!clientEdited && hints.client) setSuggestedClient(hints.client);
  }

  useEffect(() => {
    if (!validSurveyUrl(intakeUrl)) return;
    let active = true;
    const timer = setTimeout(async () => {
      const r = await api("/api/surveys/inspect", "POST", { url: intakeUrl });
      const details = r.details as { title?: unknown } | undefined;
      const title = typeof details?.title === "string" ? details.title.trim() : "";
      if (active && r.ok && !nameEdited && title) {
        setSuggestedName(title);
      }
    }, 650);
    return () => { active = false; clearTimeout(timer); };
  }, [intakeUrl, nameEdited]);

  useLayoutEffect(() => {
    const pane = wizardRef.current?.querySelector<HTMLElement>(`[data-wizard-stage="${formStage}"]`);
    if (pane) setWizardHeight(pane.scrollHeight);
    wizardRef.current?.closest<HTMLElement>(".ui-dialog-panel")?.scrollTo({ top: 0 });
  }, [formStage]);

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
    if (text("name").length < 3) errors.name = "Enter a survey name";
    if (text("client").length < 2) errors.client = "Enter a company name";
    if (!(Math.floor(Number(f.get("target"))) >= 1)) errors.target = "At least 1";
    setErr(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const r = await api("/api/surveys", "POST", { name: text("name"), client: text("client"), surveyUrl: intakeUrl, status: newStatus, target: Number(f.get("target")), bidLoi: Number(f.get("bidLoi")) || 0, estIr: Number(f.get("estIr")) || 0 });
    setBusy(false);
    if (!r.ok) return setErr({ form: String(r.error ?? "Could not create the survey.") });
    if (r.project) upsertProject(r.project as Project);
    setPid(String(r.id));
  }

  async function continueSetup() {
    if (!validSurveyUrl(intakeUrl)) {
      setErr({ surveyUrl: "Paste a valid http(s) survey link" });
      return;
    }
    setErr({}); setBusy(true);
    const r = await api("/api/surveys/inspect", "POST", { url: intakeUrl });
    setBusy(false);
    if (r.ok) {
      const details = r.details as { title?: string; description?: string } | undefined;
      if (!nameEdited && details?.title?.trim()) setSuggestedName(details.title.trim());
      setFormStage(2);
    } else setErr({ surveyUrl: String(r.error ?? "Could not inspect this link.") });
  }

  async function saveLink() {
    if (!pid) return;
    if (!link.trim()) return setErr({ link: "Paste the company's active link" });
    setErr({}); setBusy(true);
    const r = await api(`/api/surveys/${encodeURIComponent(pid)}`, "PATCH", { surveyUrl: link.trim(), ridParam: ridParam.trim() || undefined });
    setBusy(false);
    if (!r.ok) return setErr({ link: String(r.error ?? "Could not save the link.") });
    const c = r.check as LinkCheckInfo;
    if (project) upsertProject({ ...project, surveyUrl: link.trim(), ridParam: String(r.ridParam ?? project.ridParam), approval: "APPROVED", status: project.surveyUrl ? project.status : "Awarded" });
    setCheck(c); setChanging(false); setLink("");
    const checking = c.note.toLowerCase().includes("running in the background");
    onResult({ code: "ok", tone: c.ok ? "success" : "warning", title: `${pid} awarded`, body: checking ? "Company link saved. Its reachability check is continuing in the background. Start the survey when you are ready to field." : c.ok ? "Company link saved and checked. Start the survey when you are ready to field." : `Link saved and checked, but: ${c.note}. Start fieldwork when you are ready.` });
  }

  async function startFieldwork() {
    if (!pid || !project) return;
    setErr({});
    setBusy(true);
    try {
      const r = await api(`/api/surveys/${encodeURIComponent(pid)}/start`, "POST");
      if (!r.ok) return setErr({ form: String(r.error ?? "Could not start the survey.") });
      upsertProject({ ...project, status: "Live" });
      onResult({ code: "ok", tone: "success", title: `${pid} is live`, body: "Fieldwork started. The respondent link is now active." });
    } catch {
      setErr({ form: "Could not make this survey live. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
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
        <form onSubmit={(e) => { if (formStage === 1) { e.preventDefault(); void continueSetup(); } else void create(e); }} noValidate>
          {busy && formStage === 2 && <div className="loading-line-dialog" role="progressbar" aria-label="Creating survey" />}
          <div ref={wizardRef} className="wizard-viewport" style={{ height: wizardHeight ? `${wizardHeight}px` : undefined }}>
            <section data-wizard-stage="1" aria-hidden={formStage !== 1} inert={formStage !== 1} className={cn("wizard-pane space-y-4", formStage === 1 ? "wizard-pane-active" : "wizard-pane-left")}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">Start with the company survey link.</p>
                <span className="shrink-0 text-[10px] font-medium tracking-wide text-muted-foreground">1 / 2</span>
              </div>
              <Field label="Company survey link" error={err.surveyUrl}>
                <Input value={intakeUrl} onChange={(e) => updateIntakeUrl(e.target.value)} placeholder="https://survey.client.com/s/abc123" inputMode="url" />
              </Field>
              {err.form && <p className="text-xs text-destructive">{err.form}</p>}
              <div className="flex justify-end gap-2 border-t pt-4">
                <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                <Button type="button" disabled={busy} onClick={continueSetup}>
                  {busy ? <>Fetching details<span className="fetching-dots" aria-hidden="true"><i /><i /><i /></span></> : "Continue"}
                </Button>
              </div>
            </section>
            <section data-wizard-stage="2" aria-hidden={formStage !== 2} inert={formStage !== 2} className={cn("wizard-pane space-y-4", formStage === 2 ? "wizard-pane-active" : "wizard-pane-right")}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">Review the details we found and finish setup.</p>
                <span className="shrink-0 text-[10px] font-medium tracking-wide text-muted-foreground">2 / 2</span>
              </div>
              <div className="rounded-md border bg-muted/40 px-3 py-2">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Company survey link</p>
                <p className="truncate whitespace-nowrap font-mono text-[11px]" title={intakeUrl}>{intakeUrl}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Survey name" error={err.name}><Input name="name" value={suggestedName} onChange={(e) => { setNameEdited(true); setSuggestedName(e.target.value); }} placeholder="Survey name" /></Field>
                <Field label="Company" error={err.client}><Input name="client" value={suggestedClient} onChange={(e) => { setClientEdited(true); setSuggestedClient(e.target.value); }} placeholder="Company name" /></Field>
              </div>
              <Field label="Completes needed" error={err.target}><Input name="target" type="number" min={1} defaultValue={1} /></Field>
              <Field label="Link state"><Select value={newStatus} onChange={(e) => setNewStatus(e.target.value as "Awarded" | "Live")}>
                <option value="Awarded">Awarded · not live</option>
                <option value="Live">Live now</option>
              </Select></Field>
              {err.form && <p className="text-xs text-destructive">{err.form}</p>}
              <div className="flex justify-between gap-2 border-t pt-4">
                <Button type="button" variant="outline" onClick={() => setFormStage(1)}>Back</Button>
                <Button type="submit" disabled={busy}>
                  {busy ? <>Adding survey<span className="fetching-dots" aria-hidden="true"><i /><i /><i /></span></> : "Add survey"}
                </Button>
              </div>
            </section>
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
        <BaseUrlField state={b} label="Public address (found automatically)" />
        {b.base && isLocal(b.base) && (
          <p className="flex gap-2 rounded border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            Localhost links cannot be opened by the company. Enter the public Vercel address here before copying redirects.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{project.client} · {project.target.toLocaleString()} completes</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold", running ? "bg-st-complete/10 text-st-complete" : "bg-warning/15 text-warning")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", running ? "bg-st-complete live-dot" : "bg-warning")} />{status}
            </span>
          </div>
        </div>

        {/* 1 ── company's active link */}
        <Step n={1} done={linkSaved} active={!linkSaved} title="The company's active link">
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
              </div>
              {check && <p className={cn("text-xs", check.ok ? "text-st-complete" : "text-warning")}>{check.ok ? "✓ " : "⚠ "}{check.note}</p>}
              <div className="flex gap-2">
                {running && <a href={`/s/${encodeURIComponent(project.id)}`} target="_blank" rel="noreferrer" className="ui-button inline-flex h-7 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-muted"><ExternalLink className="h-3.5 w-3.5" />Open tracked survey</a>}
                <Button size="sm" variant="outline" onClick={() => { setChanging(true); setLink(project.surveyUrl); setRidParam(""); }}>Company sent a new link</Button>
                <Button size="sm" variant="outline" onClick={recheck} disabled={busy}><RefreshCw className="h-3.5 w-3.5" /> Check again</Button>
              </div>
            </>
          )}
        </Step>

        {/* 2 ── main link + automatic updates */}
        <Step n={2} done={running && total > 0} active={!!linkSaved} title="VORNQIS Punched Link">
          {!linkSaved ? <p className="text-xs text-muted-foreground">The tracked link will appear when the company&apos;s URL is saved.</p> : b.base && (
            <>
              <p className="text-xs text-muted-foreground">Final link to share with respondents</p>
              <UrlRow label={running ? "Ready to share" : "Not live yet"} url={mainLink(b.base, project.id)} />
              {running ? <>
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

              <details className="text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">Automatic outcome tracking setup</summary>
                <div className="mt-2 space-y-2">
                  <p className="text-muted-foreground">Add these redirects in the company&apos;s survey platform so completed, screened-out and quota-full responses update automatically.</p>
                  <CopyRedirectsButton base={b.base} pid={project.id} disabled={isLocal(b.base)} label="Copy outcome redirects" />
                </div>
              </details>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <span className="text-xs text-muted-foreground">Test the whole loop yourself (test traffic is removable in Admin)</span>
                <div className="flex flex-wrap gap-1.5">
                  {DISPOSITIONS.map((d) => <button key={d.key} onClick={() => simulate(d.param)} className={cn("rounded px-2.5 py-1 text-xs font-semibold hover:brightness-110", d.soft, d.text)}>+1 {d.singular}</button>)}
                </div>
              </div>
              </> : <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/5 p-4">
                <span className="text-sm text-muted-foreground">Awarded · employees won&apos;t see this link until it goes live.</span>
                {err.form && <p className="text-xs text-destructive">{err.form}</p>}
                <Button onClick={startFieldwork} disabled={busy}>{busy ? <>Starting<span className="fetching-dots" aria-hidden="true"><i /><i /><i /></span></> : "Make live"}</Button>
              </div>}
            </>
          )}
        </Step>

        <div className="flex justify-end border-t pt-3"><Button variant="outline" onClick={onClose}>Close</Button></div>
      </div>
    </Dialog>
  );
}
