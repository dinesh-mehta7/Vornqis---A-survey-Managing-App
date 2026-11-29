"use client";
// /panels — panel companies and their saved redirect URLs.
// A panel's Complete / Terminate / Quota Full (and optional Security) URLs are entered ONCE here. Every project that
// points at the panel reuses them, so a repeat request from the same panel needs no new setup.
import { useState } from "react";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Skeleton, Toast, Dialog } from "@/components/ui";
import { Code } from "@/components/links";
import { useAuth } from "@/components/auth";
import { can } from "@/lib/roles";
import { deletePanel, savePanel, useStore } from "@/lib/store";
import { PANEL_OUTCOMES, panelHasUrl, panelOutcomeRedirect, validPanelUrl } from "@/lib/links";
import type { Notice, Panel } from "@/lib/types";

export function PanelsConsole() {
  const { user } = useAuth();
  const { snapshot } = useStore();
  const [form, setForm] = useState<null | { panel?: Panel }>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const panels = snapshot?.panels;

  async function remove(p: Panel) {
    if (!confirm(`Delete ${p.name}? Its saved redirect URLs will be lost.`)) return;
    const r = await deletePanel(p.id);
    setNotice(r.ok ? { tone: "success", title: "Panel deleted", body: p.name } : { tone: "danger", title: "Could not delete", body: r.error ?? "" });
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Panel companies" subtitle="Save each panel's redirect URLs once. Every project of that panel reuses them; add a new panel only for a new company."
        actions={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" /> Add panel</Button>} />

      <Card className="grid gap-px overflow-hidden bg-border sm:grid-cols-3">
        {[
          ["1 · Panel gives its URL", "Usually one redirect URL. Save it here against the panel's name (separate Complete / Terminate / Quota Full URLs are optional)."],
          ["2 · Pick the panel on a project", "Projects, and the entry link you send, point at the panel. The URLs are reused, not retyped."],
          ["3 · We send respondents back", "After the survey reports an outcome, the respondent goes to that panel's matching URL with their ID."],
        ].map(([t, b]) => <div key={t} className="bg-card p-4"><p className="text-[12px] font-semibold">{t}</p><p className="mt-1 text-xs text-muted-foreground">{b}</p></div>)}
      </Card>

      {!panels && <Skeleton className="h-40" />}
      {panels && panels.length === 0 && (
        <Card><EmptyState icon={<Building2 className="h-5 w-5" />} title="No panel companies yet" hint="Add the first panel and its redirect URLs."
          action={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" /> Add panel</Button>} /></Card>
      )}

      <div className="space-y-3">
        {panels?.map((p) => {
          const missing = PANEL_OUTCOMES.filter((o) => o.required && !panelHasUrl(p, o.key));
          return (
            <Card key={p.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">{p.name}
                    {missing.length > 0 ? <Badge tone="warning">Missing {missing.length} URL{missing.length > 1 ? "s" : ""}</Badge> : <Badge tone="success">Ready</Badge>}
                    {!p.active && <Badge tone="neutral">Inactive</Badge>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Entry-link code <Code>{p.slug}</Code> · {p.projectCount} project{p.projectCount === 1 ? "" : "s"} · ID is sent as <Code>{p.idParam}</Code> unless the URL has a placeholder</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setForm({ panel: p })}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                  {can(user.role, "panel.delete") && <Button size="sm" variant="ghost" className="hover:text-destructive" onClick={() => remove(p)}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>}
                </div>
              </div>
              {p.singleUrl && (
                <div className="mt-3 min-w-0 rounded border bg-muted/40 px-3 py-2">
                  <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Redirect URL (outcome added as <code>{p.statusParam}=complete / terminate / overquota</code>)</p>
                  <p className="truncate font-mono text-[10.5px]" title={p.singleUrl}>{p.singleUrl}</p>
                </div>
              )}
              <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                {PANEL_OUTCOMES.filter((o) => p[o.field] || !p.singleUrl).map((o) => (
                  <div key={o.key} className="min-w-0 rounded border bg-muted/40 px-3 py-2">
                    <dt className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{o.label}</dt>
                    <dd className="truncate font-mono text-[10.5px]" title={p[o.field]}>{p[o.field] || <span className="text-muted-foreground">{o.required ? "Not set" : "Not set (uses Terminate URL)"}</span>}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          );
        })}
      </div>

      {form && <PanelDialog key={form.panel?.id ?? "new"} panel={form.panel} onClose={() => setForm(null)}
        onSaved={(created) => { setForm(null); setNotice({ tone: "success", title: created ? "Panel added" : "Panel updated", body: "Its redirect URLs will be used for every project that selects it." }); }} />}
      <Toast notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}

function PanelDialog({ panel, onClose, onSaved }: { panel?: Panel; onClose: () => void; onSaved: (created: boolean) => void }) {
  const [v, setV] = useState({
    name: panel?.name ?? "", idParam: panel?.idParam ?? "pid", active: panel?.active ?? true,
    singleUrl: panel?.singleUrl ?? "", statusParam: panel?.statusParam ?? "status",
    completeUrl: panel?.completeUrl ?? "", terminateUrl: panel?.terminateUrl ?? "", overquotaUrl: panel?.overquotaUrl ?? "", securityUrl: panel?.securityUrl ?? "",
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string | boolean) => setV((cur) => ({ ...cur, [k]: val }));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (v.name.trim().length < 2) errors.name = "Enter the company name";
    const single = v.singleUrl.trim();
    if (single && !validPanelUrl(single)) errors.singleUrl = "Enter a full http(s) link, no username or password";
    for (const o of PANEL_OUTCOMES) {
      const url = v[o.field].trim();
      if (!url && o.required && !single) errors[o.field] = single ? "" : "Required (or fill the single URL above)";
      else if (url && !validPanelUrl(url)) errors[o.field] = "Enter a full http(s) link, no username or password";
    }
    setErr(errors); if (Object.keys(errors).length) return;
    setBusy(true);
    const r = await savePanel({ ...v, id: panel?.id });
    setBusy(false);
    if (!r.ok) return setErr({ form: r.error ?? "Could not save the panel." });
    onSaved(!panel);
  }

  return (
    <Dialog open onClose={onClose} title={panel ? `Edit ${panel.name}` : "Add panel company"} wide>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Company name" error={err.name} className="sm:col-span-2"><Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Acme Panel" autoFocus /></Field>
          <Field label="ID parameter"><Input value={v.idParam} onChange={(e) => set("idParam", e.target.value)} /></Field>
        </div>
        <Field label={<span>Panel redirect URL <span className="font-normal text-muted-foreground">· the one URL the panel gave you</span></span>} error={err.singleUrl}>
          <Input value={v.singleUrl} onChange={(e) => set("singleUrl", e.target.value)} placeholder="https://panel.example.com/end?pid=[PID]" inputMode="url" className="font-mono text-[11px]" />
        </Field>
        {v.singleUrl.trim() && (
          <div className="space-y-1 rounded border bg-muted/50 p-2.5 font-mono text-[10px] text-muted-foreground">
            {PANEL_OUTCOMES.map((o) => <p key={o.key} className="truncate">{o.label.replace(" URL", "")}: {panelOutcomeRedirect({ ...v, [o.field]: "" } as never, o.key, "R123456") ?? "invalid URL"}</p>)}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status parameter (added to the URL)"><Input value={v.statusParam} onChange={(e) => set("statusParam", e.target.value)} /></Field>
          <p className="self-end text-[11px] text-muted-foreground">Or write <Code>[STATUS]</Code> in the URL where the outcome word belongs.</p>
        </div>
        <details open={!v.singleUrl.trim() || PANEL_OUTCOMES.some((o) => v[o.field].trim())}>
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">Separate URLs per outcome (only if the panel gave different ones)</summary>
        <div className="mt-3 space-y-3">
          {PANEL_OUTCOMES.map((o) => {
            const url = v[o.field].trim();
            const preview = url ? panelOutcomeRedirect({ ...v, singleUrl: "" } as never, o.key, "R123456") : null;
            return (
              <Field key={o.key} label={<span>{o.label} <span className="font-normal text-muted-foreground">· {o.note}{v.singleUrl.trim() || !o.required ? " · optional" : ""}</span></span>} error={err[o.field]}>
                <Input value={v[o.field]} onChange={(e) => set(o.field, e.target.value)} placeholder={`https://panel.example.com/${o.key}?pid=[PID]`} inputMode="url" className="font-mono text-[11px]" />
                {preview && <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={preview}>Respondent R123456 goes to: {preview}</p>}
              </Field>
            );
          })}
        </div>
        </details>
        <p className="rounded border bg-muted/50 p-2.5 text-xs text-muted-foreground">
          Write <Code>[PID]</Code> (or <Code>[RID]</Code>, <Code>{"{rid}"}</Code>) where the panel wants the respondent&apos;s ID. If a URL has no placeholder, the ID is added as <Code>?{v.idParam || "pid"}=ID</Code>.
          Leave Security empty to send flagged respondents to the Terminate URL.
        </p>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={v.active} onChange={(e) => set("active", e.target.checked)} /> Active (inactive panels cannot be picked for new projects; existing redirects keep working)</label>
        {err.form && <p role="alert" className="text-xs text-destructive">{err.form}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : panel ? "Save changes" : "Add panel"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
