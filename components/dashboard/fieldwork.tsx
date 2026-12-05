"use client";
import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CalendarDays, ChevronDown, Download, Play, Plus, RefreshCw, Search } from "lucide-react";
import { Button, Card, DatePicker, Dialog, Input, Select, Skeleton, Toast } from "@/components/ui";
import { Kpis } from "@/components/dashboard/kpis";
import { DispositionChart, IrLoiChart } from "@/components/dashboard/charts";
import { ProjectTable, type Sort, type SortKey } from "@/components/dashboard/project-table";

// Dialogs are code-split and start loading the moment the pointer reaches the button that opens them.
const loadSurveyDialog = () => import("@/components/dashboard/survey-dialog").then((m) => m.SurveyDialog);
const loadProjectDialog = () => import("@/components/dashboard/project-dialog").then((m) => m.ProjectDialog);
const SurveyDialog = dynamic(loadSurveyDialog, { ssr: false });
const ProjectDialog = dynamic(loadProjectDialog, { ssr: false });
import { clicks, irOf, summarize, type IrFormula } from "@/lib/metrics";
import { api, deleteProject, refreshStore, saveProject, startProjects, useReady, useStore } from "@/lib/store";
import { useAuth } from "@/components/auth";
import type { Notice, Project, Status } from "@/lib/types";

type Dialog = null | { kind: "project" | "survey"; id?: string };

export function Fieldwork() {
  const { projects, snapshot, error } = useStore();
  const { can } = useAuth();
  const ready = useReady();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"All" | Status>("All");
  const [formula, setFormula] = useState<IrFormula>("standard");
  const [sort, setSort] = useState<Sort>({ key: "id", asc: true });
  const [mode, setMode] = useState<"count" | "percent">("count");
  const [analyticsOpen, setAnalyticsOpen] = useState(true);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [statusBusyIds, setStatusBusyIds] = useState<Set<string>>(() => new Set());
  const closeNotice = useCallback(() => setNotice(null), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const value = (p: Project) => (sort.key === "ir" ? irOf(p, formula) : sort.key === "clicks" ? clicks(p) : p[sort.key]);
    return projects
      .filter((p) => (status === "All" || p.status === status) && (!term || `${p.id} ${p.name} ${p.client}`.toLowerCase().includes(term)))
      .sort((a, b) => {
        const x = value(a), y = value(b);
        const c = typeof x === "string" ? x.localeCompare(String(y)) : Number(x) - Number(y);
        return sort.asc ? c : -c;
      });
  }, [projects, q, status, formula, sort]);
  const fieldwork = useMemo(() => list.filter((p) => p.approval !== "DRAFT" && p.status !== "Awarded"), [list]); // awarded projects have their link but have not started fieldwork
  const startable = useMemo(() => list.filter((p) => p.approval === "APPROVED" && !!p.surveyUrl && (p.status === "Awarded" || p.status === "Paused") && !statusBusyIds.has(p.id)), [list, statusBusyIds]);
  const sum = useMemo(() => summarize(fieldwork, formula), [fieldwork, formula]);
  const projectNames = useMemo(() => Object.fromEntries(fieldwork.map((p) => [p.id, p.name])), [fieldwork]);

  if (error && !ready) return (
    <Card className="p-8 text-center text-[12px] text-muted-foreground">📶 Slow or unstable internet? Check your connection, then reload.</Card>
  );
  if (!ready) return (
    <div className="space-y-4">
      <Skeleton className="h-9 w-48" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div>
    </div>
  );

  const onSort = (key: SortKey) => setSort((s) => ({ key, asc: s.key === key ? !s.asc : true }));
  const onRefresh = async () => {
    setRefreshing(true);
    const ok = await refreshStore();
    setRefreshing(false);
    setNotice(ok
      ? { tone: "success", title: "Surveys refreshed", body: "Latest survey and analytics data loaded." }
      : { tone: "danger", title: "Refresh failed", body: "Could not reach the server. Check your connection and try again." });
  };
  const onDelete = async (id: string) => {
    if (!confirm(`Delete ${id}? This cannot be undone.`)) return;
    try {
      const r = await deleteProject(id);
      if (!r.ok) setNotice({ tone: "danger", title: "Survey not deleted", body: r.error ?? "Could not delete this survey." });
    } catch {
      setNotice({ tone: "danger", title: "Survey not deleted", body: "The request failed. Check your connection and try again." });
    }
  };
  const markStatusBusy = (ids: string[], busy: boolean) => setStatusBusyIds((current) => {
    const next = new Set(current);
    ids.forEach((id) => busy ? next.add(id) : next.delete(id));
    return next;
  });
  const onToggleStatus = async (project: Project) => {
    markStatusBusy([project.id], true);
    try {
      if (project.status === "Live") {
        const r = await saveProject({ ...project, status: "Paused" });
        if (!r.ok) {
          setNotice({ tone: "danger", title: "Survey status not updated", body: r.error ?? "Could not update survey status." });
          return;
        }
      } else {
        const result = await startProjects([project.id]);
        if (!result.started.includes(project.id)) {
          const failure = result.failures.find((x) => x.id === project.id);
          setNotice({ tone: "danger", title: "Survey status not updated", body: failure?.error ?? "Could not update survey status." });
          return;
        }
      }
      setNotice({ tone: "success", title: project.status === "Live" ? "Survey paused" : "Survey started", body: `${project.id} · ${project.name}` });
    } catch {
      setNotice({ tone: "danger", title: "Survey status not updated", body: "Check your connection and try again." });
    } finally { markStatusBusy([project.id], false); }
  };
  const onStartAll = async () => {
    const ids = startable.map((p) => p.id);
    if (!ids.length) return;
    markStatusBusy(ids, true);
    const result = await startProjects(ids);
    markStatusBusy(ids, false);
    if (result.failures.length) setNotice({ tone: "warning", title: `${result.started.length} started · ${result.failures.length} failed`, body: result.failures.map((f) => `${f.id}: ${f.error ?? "Could not start."}`).join(" · ") });
    else setNotice({ tone: "success", title: "Surveys started", body: `${result.started.length} survey${result.started.length === 1 ? " is" : "s are"} now live.` });
  };
  const warmExport = () => { void import("@/lib/export-xlsx"); void import("exceljs"); };
  const exportXlsx = async () => {
    setExporting(true);
    try {
      let reportProjects = list;
      if (exportFrom || exportTo) {
        const response = await fetch("/api/exports/fieldwork", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: list.map((p) => p.id), from: exportFrom || null, to: exportTo || null }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(String(result.error ?? "Excel export could not be created."));
        reportProjects = result.projects as Project[];
      }
      const period = exportFrom || exportTo ? `${exportFrom || "Beginning"} to ${exportTo || "Today"}` : "All activity";
      const m = await import("@/lib/export-xlsx");
      await m.downloadFieldworkXlsx(reportProjects, formula, period);
      setExportOpen(false);
    } catch (e) {
      setNotice({ tone: "danger", title: "Excel export failed", body: e instanceof Error ? e.message : "Please try again." });
    } finally { setExporting(false); }
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ID, name or client" aria-label="Search projects"
              className="h-8 w-full rounded border bg-muted/50 pl-9 pr-3 text-[12px] focus:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </div>
          <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value as "All" | Status)} aria-label="Status filter">
            <option value="All">All statuses</option><option value="Awarded">Awarded</option><option value="Live">Live</option><option value="Closed">Closed</option><option value="Paused">Paused</option>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onRefresh} disabled={refreshing} aria-label="Reload survey data"><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{refreshing ? "Reloading…" : "Reload"}</Button>
          <Button variant="outline" warm={warmExport} disabled={!list.length} onClick={() => setExportOpen(true)}><Download className="h-4 w-4" /> Export Excel</Button>
          {can("survey.create") && startable.length > 0 && <Button variant="outline" onClick={onStartAll}><Play className="h-4 w-4" />Start all ({startable.length})</Button>}
          {can("survey.create") && <Button warm={loadSurveyDialog} onClick={() => setDialog({ kind: "survey" })}><Plus className="h-4 w-4" /> New survey</Button>}
        </div>
      </Card>

      <section className="rounded-lg border bg-card">
        <button type="button" className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-sm font-medium" aria-expanded={analyticsOpen} onClick={() => setAnalyticsOpen((open) => !open)}>
          <span>Analytics</span>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform duration-1000 ease-in-out ${analyticsOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={`grid overflow-hidden transition-[grid-template-rows] duration-1000 ease-in-out ${analyticsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
          <div className="min-h-0 overflow-hidden">
            <div className={`space-y-4 border-t p-3 transition-opacity duration-800 ease-in-out sm:p-4 ${analyticsOpen ? "opacity-100" : "opacity-0"}`}>
              <Kpis s={sum} formula={formula} onFormula={setFormula} projectNames={projectNames} />
              <div className="grid gap-4 lg:grid-cols-2">
                <DispositionChart list={fieldwork} mode={mode} onMode={setMode} />
                <IrLoiChart list={fieldwork} formula={formula} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <ProjectTable list={list} total={projects.length} formula={formula} sort={sort} stats={snapshot?.stats ?? {}} onSort={onSort} onToggleStatus={onToggleStatus} statusBusyIds={statusBusyIds}
        onLinks={(id) => setDialog({ kind: "survey", id })} onEdit={(id) => setDialog({ kind: "project", id })} onDelete={onDelete}
        warmLinks={loadSurveyDialog} warmEdit={loadProjectDialog} canLinks={can("survey.create")} canEdit={can("project.write")} canDelete={can("project.delete")} />

      <Dialog open={exportOpen} onClose={() => setExportOpen(false)} title="Export Excel">
        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="text-xs font-medium">Activity date range</p>
            <p className="mt-1 text-[11px] text-muted-foreground">The workbook includes outcomes with an invite, open, or completion timestamp in this period. Leave both dates empty to include all activity.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[7, 30, 90].map((days) => <Button key={days} size="sm" variant="outline" onClick={() => {
              const today = new Date(); const end = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              const fromDate = new Date(today); fromDate.setDate(today.getDate() - (days - 1));
              const start = new Date(fromDate.getTime() - fromDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              setExportFrom(start); setExportTo(end);
            }}>Last {days} days</Button>)}
            <Button size="sm" variant="ghost" onClick={() => { setExportFrom(""); setExportTo(""); }}>All activity</Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="From date" value={exportFrom} max={exportTo || undefined} onChange={setExportFrom} />
            <DatePicker label="Through date" value={exportTo} min={exportFrom || undefined} onChange={setExportTo} />
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={() => setExportOpen(false)} disabled={exporting}>Cancel</Button>
            <Button onClick={exportXlsx} disabled={exporting}>{exporting ? <CalendarDays className="h-4 w-4 animate-pulse" /> : <Download className="h-4 w-4" />}{exporting ? "Preparing Excel…" : "Download Excel"}</Button>
          </div>
        </div>
      </Dialog>

      {dialog?.kind === "project" && <ProjectDialog key={dialog.id} id={dialog.id} onClose={closeDialog} />}
      {dialog?.kind === "survey" && <SurveyDialog key={dialog.id ?? "new"} pid={dialog.id} onClose={closeDialog} onResult={setNotice} />}
      <Toast notice={notice} onClose={closeNotice} />
    </div>
  );
}
