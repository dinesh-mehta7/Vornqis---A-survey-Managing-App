"use client";
import { useState } from "react";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";
import { DISPOSITIONS } from "@/lib/metrics";
import { ID_PREFIX } from "@/lib/seed";
import { saveProject, usePanels, useStore } from "@/lib/store";
import { PANEL_OUTCOMES, validPanelUrl } from "@/lib/links";
import type { PaymentStatus, Project, Status } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ProjectDialog({ id, onClose, onSaved }: { id?: string; onClose: () => void; onSaved?: (p: Project) => void }) {
  const { projects } = useStore();
  const panels = usePanels();
  const editing = id ? projects.find((p) => p.id === id) : undefined;
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const nextId = `${ID_PREFIX}-${Math.max(100, ...projects.map((p) => parseInt(p.id.split("-")[1] ?? "", 10) || 0)) + 1}`;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const num = (k: string) => Math.max(0, Number(f.get(k)) || 0);
    const count = (k: string) => Math.floor(num(k));

    const pid = editing ? editing.id : text("id");
    const errors: Record<string, string> = {};
    if (!pid) errors.id = "Required";
    else if (!editing && projects.some((p) => p.id.toLowerCase() === pid.toLowerCase())) errors.id = "Already used";
    if (!text("name")) errors.name = "Required";
    if (!text("client")) errors.client = "Required";
    if (count("target") < 1) errors.target = "At least 1";
    const url = text("surveyUrl") || editing?.surveyUrl || "";
    if (url) { try { if (!/^https?:$/.test(new URL(url.replace(/\[RID\]|\{rid\}/gi, "x")).protocol)) throw 0; } catch { errors.surveyUrl = "Enter a full http(s) link"; } }
    if (count("invited") > 20000) errors.invited = "Max 20,000";
    for (const o of PANEL_OUTCOMES) { const u = text(`ov_${o.key}`); if (u && !validPanelUrl(u)) errors[`ov_${o.key}`] = "Enter a full http(s) link"; }
    setErr(errors);
    if (Object.keys(errors).length) return;

    const project: Project = {
      id: pid, name: text("name"), client: text("client"), status: (!editing && url ? "Awarded" : text("status")) as Status,
      paymentStatus: text("paymentStatus") as PaymentStatus, expectedPaymentDate: text("expectedPaymentDate"), paymentAmount: num("paymentAmount"),
      target: count("target"), estIr: Math.min(100, num("estIr")), bidLoi: num("bidLoi"), capturedLoi: num("capturedLoi"),
      completes: count("completes"), terminates: count("terminates"), overquota: count("overquota"), securityTerminates: count("securityTerminates"),
      surveyUrl: url, ridParam: text("ridParam") || editing?.ridParam || "rid", invited: editing ? editing.invited : count("invited"), timeoutMin: editing ? editing.timeoutMin : Math.max(5, count("timeoutMin") || 30),
      approval: editing?.approval ?? "APPROVED", // approval is changed only through the review screen
      panelId: editing ? editing.panelId ?? null : text("panelId") || null,
      redirectOverrides: editing ? editing.redirectOverrides : Object.fromEntries(PANEL_OUTCOMES.map((o) => [o.key, text(`ov_${o.key}`)]).filter(([, u]) => u)) as Project["redirectOverrides"],
    };
    setBusy(true);
    const r = await saveProject(project);
    setBusy(false);
    if (!r.ok) return setErr({ form: r.error ?? "Could not save the project." });
    onSaved?.(project);
    onClose();
  }

  return (
    <Dialog open onClose={onClose} title={editing ? `Edit ${editing.id}` : "Add project"} wide>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {busy && <div className="loading-line-dialog" role="progressbar" aria-label="Saving project" />}
        <fieldset className="rounded-lg border bg-muted/20 p-4 sm:p-5">
          <legend className="px-2 text-xs font-semibold uppercase tracking-wider">Project details</legend>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Project ID" error={err.id}><Input name="id" defaultValue={editing?.id ?? nextId} readOnly={!!editing} className={cn(editing && "bg-muted")} /></Field>
              <Field label="Status"><Select name="status" defaultValue={editing?.status ?? "Live"}><option>Awarded</option><option>Live</option><option>Paused</option><option>Closed</option></Select></Field>
              <Field label="Name" error={err.name}><Input name="name" defaultValue={editing?.name} placeholder="B2B cloud security" /></Field>
              <Field label="Client" error={err.client}><Input name="client" defaultValue={editing?.client} placeholder="Gartner" /></Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Target N" error={err.target}><Input name="target" type="number" min={1} defaultValue={editing?.target ?? 300} /></Field>
              <Field label="Estimated IR (%)"><Input name="estIr" type="number" step="0.1" min={0} max={100} defaultValue={editing?.estIr ?? 35} /></Field>
              <Field label="Bid LOI (min)"><Input name="bidLoi" type="number" step="0.1" min={0} defaultValue={editing?.bidLoi ?? 12} /></Field>
            </div>
          </div>
        </fieldset>

        <fieldset className="rounded-lg border bg-muted/40 p-4">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wider">Payment tracking</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Payment status"><Select name="paymentStatus" defaultValue={editing?.paymentStatus ?? "Pending"}><option>Pending</option><option>Done</option></Select></Field>
            <Field label="Expected payment date"><Input name="expectedPaymentDate" type="date" defaultValue={editing?.expectedPaymentDate ?? ""} /></Field>
            <Field label="Survey payment amount (₹)"><Input name="paymentAmount" type="number" step="0.01" min={0} defaultValue={editing?.paymentAmount ?? 0} /></Field>
          </div>
        </fieldset>

        {!editing && <fieldset className="rounded-lg border bg-muted/40 p-4">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wider">Survey link and live tracking</legend>
          <p className="mb-3 text-xs text-muted-foreground">
            Save the company link to mark the project Awarded. Start it explicitly when you are ready; only then will the respondent link accept traffic.
          </p>
          <div className="space-y-3">
            <Field label="Survey link" error={err.surveyUrl}><Input name="surveyUrl" defaultValue={editing?.surveyUrl} placeholder="https://survey.client.com/s/abc123" /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Respondent ID parameter"><Input name="ridParam" defaultValue={editing?.ridParam ?? "rid"} /></Field>
              <Field label="Unique links to generate" error={err.invited}><Input name="invited" type="number" min={editing?.invited ?? 0} max={20000} defaultValue={editing?.invited ?? 0} /></Field>
              <Field label="Mark dropped after (min)"><Input name="timeoutMin" type="number" min={5} defaultValue={editing?.timeoutMin ?? 30} /></Field>
            </div>
            <p className="text-[10.5px] text-muted-foreground">
              Unique links are what make “not opened” countable: any link nobody clicked stays Not opened. Leave at 0 to track open-link traffic only. Raising the number later adds links; it never removes them.
            </p>
          </div>
        </fieldset>}

        {!editing && <fieldset className="rounded-lg border bg-muted/40 p-4">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wider">Panel company and return redirects</legend>
          <p className="mb-3 text-xs text-muted-foreground">
            Pick the panel this project is fielded through. When a respondent finishes, is screened out or hits a full quota, they are sent to that panel&apos;s saved
            Complete / Terminate / Quota Full URL with their ID. The URLs are saved once per panel (see the Panels page) and reused here.
          </p>
          <Field label="Panel company">
            <Select name="panelId" defaultValue={editing?.panelId ?? ""}>
              <option value="">None (show a thank-you page)</option>
              {panels.filter((p) => p.active || p.id === editing?.panelId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <details className="mt-3" open={!!editing && Object.keys(editing.redirectOverrides ?? {}).length > 0}>
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">Project-specific URLs (only if the panel gave special ones for this project)</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {PANEL_OUTCOMES.map((o) => (
                <Field key={o.key} label={o.label} error={err[`ov_${o.key}`]}>
                  <Input name={`ov_${o.key}`} defaultValue={editing?.redirectOverrides?.[o.key] ?? ""} placeholder="Leave empty to use the panel's URL" className="font-mono text-[11px]" />
                </Field>
              ))}
            </div>
          </details>
        </fieldset>}

        <fieldset className="border-t pt-3">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wider">Starting counts <span className="font-normal normal-case tracking-normal text-muted-foreground">(for importing past fieldwork; tracked hits add to these)</span></legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {DISPOSITIONS.map((d) => (
              <Field key={d.key} label={<span className={d.text}>{d.label}</span>}><Input name={d.key} type="number" min={0} defaultValue={editing?.[d.key] ?? 0} /></Field>
            ))}
            <Field label="Captured LOI"><Input name="capturedLoi" type="number" step="0.1" min={0} defaultValue={editing?.capturedLoi ?? 0} /></Field>
          </div>
        </fieldset>
        {err.form && <p className="text-xs text-destructive">{err.form}</p>}
        <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t bg-card py-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>
            {busy ? <>Saving<span className="fetching-dots" aria-hidden="true"><i /><i /><i /></span></> : editing ? "Save changes" : "Add project"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
