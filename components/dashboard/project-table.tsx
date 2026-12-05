"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, StatusBadge } from "@/components/ui";
import { clicks, irOf, type IrFormula } from "@/lib/metrics";
import type { Project, ProjectStats } from "@/lib/types";
import { cn, fmt } from "@/lib/utils";

export type SortKey = "id" | "completes" | "terminates" | "overquota" | "securityTerminates" | "clicks" | "ir" | "capturedLoi";
export interface Sort { key: SortKey; asc: boolean }

interface Props {
  list: Project[]; total: number; formula: IrFormula; sort: Sort; stats: Record<string, ProjectStats>;
  onSort: (k: SortKey) => void; onLinks: (id: string) => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
  canLinks: boolean; canEdit: boolean; canDelete: boolean;
  warmLinks?: () => void; warmEdit?: () => void;
  onToggleStatus?: (project: Project) => void;
  statusBusyIds?: ReadonlySet<string>;
}

function Metric({ label, value, sortKey, active, asc, onSort, tone }: {
  label: string; value: string; sortKey: SortKey; active: boolean; asc: boolean; onSort: (key: SortKey) => void; tone?: string;
}) {
  return <button onClick={() => onSort(sortKey)} className="min-w-0 rounded-md bg-muted/70 px-2.5 py-2 text-left hover:bg-muted" aria-label={`Sort by ${label}`}>
    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">{label}{active && (asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</span>
    <span className={cn("mt-0.5 block truncate text-sm font-semibold tabular", tone)}>{value}</span>
  </button>;
}

export function ProjectTable({ list, total, formula, sort, stats, onSort, onLinks, onEdit, onDelete, onToggleStatus, statusBusyIds, canLinks, canEdit, canDelete, warmLinks, warmEdit }: Props) {
  return <Card className="overflow-hidden">
    <CardHeader title="Surveys" action={<span className="text-xs text-muted-foreground">{list.length} / {total}</span>} />
    {list.length === 0 ? <p className="px-4 py-12 text-center text-sm text-muted-foreground">{total === 0 ? "No surveys yet" : "No surveys match"}</p> :
      <div className="divide-y">
        {list.map((p) => <ProjectRow key={p.id} p={p} formula={formula} sort={sort} stats={stats[p.id]} onSort={onSort} onLinks={onLinks} onEdit={onEdit} onDelete={onDelete} onToggleStatus={onToggleStatus} statusBusyIds={statusBusyIds} canLinks={canLinks} canEdit={canEdit} canDelete={canDelete} warmLinks={warmLinks} warmEdit={warmEdit} />)}
      </div>}
  </Card>;
}

function ProjectRow({ p, formula, sort, stats: s, onSort, onLinks, onEdit, onDelete, onToggleStatus, statusBusyIds, canLinks, canEdit, canDelete, warmLinks, warmEdit }: {
  p: Project; formula: IrFormula; sort: Sort; stats?: ProjectStats; onSort: (k: SortKey) => void;
  onLinks: (id: string) => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
  onToggleStatus?: (project: Project) => void; statusBusyIds?: ReadonlySet<string>;
  canLinks: boolean; canEdit: boolean; canDelete: boolean; warmLinks?: () => void; warmEdit?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const statusBusy = statusBusyIds?.has(p.id) ?? false;
  const ir = irOf(p, formula);
  const hasIr = p.completes + p.terminates > 0;
  return (
    <article className="px-4 py-4 sm:px-5">
    <div className="flex cursor-pointer flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" onClick={(event) => {
      if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
      setExpanded((value) => !value);
    }}>
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Button size="icon" variant="ghost" className="mt-0.5 h-6 w-6 shrink-0" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} aria-label={`${expanded ? "Fold" : "Unfold"} ${p.id}`} title={expanded ? "Fold survey" : "Unfold survey"}>
          <ChevronDown className={cn("h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]", expanded && "rotate-180")} />
        </Button>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <button onClick={() => { onSort("id"); setExpanded((value) => !value); }} className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">{p.id}</button>
            <h3 className="min-w-0 truncate text-sm font-semibold leading-5" title={p.name}>{p.name}</h3>
          </div>
          <p className="mt-0.5 truncate pl-0.5 text-xs text-muted-foreground" title={p.client}>{p.client}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
        <StatusBadge status={p.status} />
        {p.surveyUrl && p.status === "Live" && <a href={`/s/${encodeURIComponent(p.id)}`} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-muted"><ExternalLink className="h-3.5 w-3.5" />Open tracked survey</a>}
        {p.surveyUrl && <Link href={`/monitor?pid=${encodeURIComponent(p.id)}`} className="rounded-md border px-2.5 py-1 text-xs font-medium text-primary hover:bg-muted">Monitor · {s?.inProgress ?? 0}</Link>}
        {canLinks && p.approval === "DRAFT" && !p.surveyUrl && <Button size="sm" warm={warmLinks} variant="outline" onClick={() => onLinks(p.id)}>Set up</Button>}
        {canLinks && p.surveyUrl && p.status !== "Closed" && (
          <Button size="sm" variant={p.status === "Live" ? "outline" : "primary"} disabled={statusBusy} onClick={() => onToggleStatus?.(p)}>
            {statusBusy ? (
              <>
                {p.status === "Live" ? "Saving" : "Starting"}
                <span className="fetching-dots" aria-hidden="true"><i /><i /><i /></span>
              </>
            ) : p.status === "Live" ? (
              <><Pause className="h-3.5 w-3.5" />Pause</>
            ) : (
              <><Play className="h-3.5 w-3.5" />{p.status === "Paused" ? "Resume" : "Start"}</>
            )}
          </Button>
        )}
        {canEdit && <Button size="icon" variant="ghost" warm={warmEdit} className="h-8 w-8" onClick={() => onEdit(p.id)} aria-label={`Edit ${p.id}`}><Pencil className="h-3.5 w-3.5" /></Button>}
        {canDelete && <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => onDelete(p.id)} aria-label={`Delete ${p.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>}
      </div>
    </div>
    <div aria-hidden={!expanded} inert={!expanded} className={cn("grid overflow-hidden transition-[grid-template-rows,margin-top] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]", expanded ? "mt-3 grid-rows-[1fr]" : "mt-0 grid-rows-[0fr]")}>
      <div className="min-h-0 overflow-hidden">
        <div className={cn("space-y-3 transition-opacity duration-200", expanded ? "opacity-100" : "opacity-0")}>
          <div className="flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.min(100, (p.completes / Math.max(p.target, 1)) * 100)}%` }} /></div>
            <span className="w-24 text-right text-xs font-medium tabular">{fmt(p.completes)} / {fmt(p.target)}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            <Metric label="Completes" value={fmt(p.completes)} sortKey="completes" active={sort.key === "completes"} asc={sort.asc} onSort={onSort} tone="text-st-complete" />
            <Metric label="Terminated" value={fmt(p.terminates)} sortKey="terminates" active={sort.key === "terminates"} asc={sort.asc} onSort={onSort} tone="text-st-terminate" />
            <Metric label="Quota full" value={fmt(p.overquota)} sortKey="overquota" active={sort.key === "overquota"} asc={sort.asc} onSort={onSort} tone="text-st-overquota" />
            <Metric label="Security" value={fmt(p.securityTerminates)} sortKey="securityTerminates" active={sort.key === "securityTerminates"} asc={sort.asc} onSort={onSort} tone="text-st-security" />
            <Metric label="Clicks" value={fmt(clicks(p))} sortKey="clicks" active={sort.key === "clicks"} asc={sort.asc} onSort={onSort} />
            <Metric label="IR" value={`${ir.toFixed(1)}%`} sortKey="ir" active={sort.key === "ir"} asc={sort.asc} onSort={onSort} tone={hasIr && ir < p.estIr * 0.75 ? "text-destructive" : "text-primary"} />
            <Metric label="LOI" value={`${p.capturedLoi.toFixed(1)}m`} sortKey="capturedLoi" active={sort.key === "capturedLoi"} asc={sort.asc} onSort={onSort} />
        </div>
      </div>
    </div>
    </div>
    </article>
  );
}
