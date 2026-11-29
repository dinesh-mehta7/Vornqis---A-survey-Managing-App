"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, StatusBadge } from "@/components/ui";
import { DISPOSITIONS, clicks, irOf, type IrFormula } from "@/lib/metrics";
import type { Project, ProjectStats } from "@/lib/types";
import { cn, fmt } from "@/lib/utils";

export type SortKey = "id" | "completes" | "terminates" | "overquota" | "securityTerminates" | "clicks" | "ir" | "capturedLoi";
export interface Sort { key: SortKey; asc: boolean }

interface Props {
  list: Project[]; total: number; formula: IrFormula; sort: Sort; stats: Record<string, ProjectStats>;
  onSort: (k: SortKey) => void; onLinks: (id: string) => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
  canLinks: boolean; canEdit: boolean; canDelete: boolean;
  warmLinks?: () => void; warmEdit?: () => void; // start loading the dialog on hover
}

export function ProjectTable({ list, total, formula, sort, stats, onSort, onLinks, onEdit, onDelete, canLinks, canEdit, canDelete, warmLinks, warmEdit }: Props) {
  const Th = ({ k, right, children }: { k: SortKey; right?: boolean; children: ReactNode }) => (
    <th scope="col" aria-sort={sort.key === k ? (sort.asc ? "ascending" : "descending") : undefined} className={cn("px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider", right && "text-right")}>
      <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {children}{sort.key === k && (sort.asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Projects" action={<span className="text-xs text-muted-foreground">Showing {list.length} of {total}</span>} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1800px] table-fixed whitespace-nowrap text-left text-xs">
          <colgroup>
            <col style={{ width: "6%" }} /><col style={{ width: "10%" }} /><col style={{ width: "8%" }} /><col style={{ width: "7%" }} /><col style={{ width: "13%" }} />
            <col style={{ width: "8%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /><col style={{ width: "6%" }} />
            <col style={{ width: "4%" }} /><col style={{ width: "8%" }} /><col style={{ width: "8%" }} /><col style={{ width: "8%" }} />
          </colgroup>
          <thead className="border-b bg-muted text-muted-foreground">
            <tr>
              <Th k="id">Survey ID</Th>
              <th scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Survey name</th>
              <th scope="col" className="px-2 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Client</th>
              <th scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Status</th>
              <th scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Tracking</th>
              {DISPOSITIONS.map((d) => <Th key={d.key} k={d.key} right>{d.label}</Th>)}
              <Th k="clicks" right>Clicks</Th>
              <Th k="ir" right>IR</Th>
              <Th k="capturedLoi" right>LOI</Th>
              <th scope="col" className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.length === 0 && <tr><td colSpan={13} className="px-4 py-10 text-center text-sm text-muted-foreground">{total === 0 ? "No projects yet." : "No projects match these filters."}</td></tr>}
            {list.map((p) => {
              const ir = irOf(p, formula);
              const hasIr = p.completes + p.terminates > 0;
              return (
                <tr key={p.id} className="hover:bg-muted/50">
                  <td className="whitespace-nowrap px-3 py-3.5 font-mono font-medium text-primary">{p.id}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 font-semibold">{p.name}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-muted-foreground">{p.client}</td>
                  <td className="px-3 py-3.5"><StatusBadge status={p.status} /></td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    {p.approval === "DRAFT" && !p.surveyUrl ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-warning" title="Redirect URLs are ready. Open Set up and paste the company's link to go live.">
                          <span className="h-1.5 w-1.5 rounded-full bg-warning" />Awaiting company link
                      </span>
                    ) : p.surveyUrl ? (
                      <Link href={`/monitor?pid=${encodeURIComponent(p.id)}`} className="inline-flex items-center gap-1.5 whitespace-nowrap group" title="Open live monitor">
                        <span className="h-1.5 w-1.5 rounded-full bg-st-complete" /><span className="font-medium text-st-complete">Tracked</span>
                        <span className="tabular text-[10.5px] text-muted-foreground group-hover:text-foreground">· {(stats[p.id]?.opened ?? 0)} opened / {(stats[p.id]?.inProgress ?? 0)} in progress</span>
                      </Link>
                    ) : <span className="text-muted-foreground">No survey link</span>}
                  </td>
                  {DISPOSITIONS.map((d) => d.key === "completes" ? (
                    <td key={d.key} className="px-3 py-3.5 text-right">
                      <span className={cn("tabular font-bold", d.text)}>{fmt(p.completes)} <span className="font-normal text-muted-foreground">/ {fmt(p.target)}</span></span>
                    </td>
                  ) : (
                    <td key={d.key} className={cn("tabular px-3 py-3.5 text-right font-semibold", d.text)}>{fmt(p[d.key])}</td>
                  ))}
                  <td className="tabular px-3 py-3.5 text-right text-muted-foreground">{fmt(clicks(p))}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right">
                    <span className={cn("tabular font-bold", hasIr && ir < p.estIr * 0.75 ? "text-destructive" : "text-primary")}>{ir.toFixed(1)}%</span> <span className="text-[10.5px] text-muted-foreground">/ {p.estIr}% est.</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right">
                    <span className={cn("tabular font-semibold", p.capturedLoi > p.bidLoi * 1.15 && "font-bold text-destructive")}>{p.capturedLoi.toFixed(1)}m</span> <span className="text-[10.5px] text-muted-foreground">/ {p.bidLoi.toFixed(1)}m bid</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right">
                    <div className="inline-flex items-center gap-0.5">
                    {canLinks && <Button size="sm" warm={warmLinks} variant={p.approval === "DRAFT" && !p.surveyUrl ? "primary" : "outline"} onClick={() => onLinks(p.id)}>{p.approval === "DRAFT" && !p.surveyUrl ? "Set up" : "Links"}</Button>}
                    {canEdit && <Button size="icon" variant="ghost" warm={warmEdit} className="h-8 w-8" onClick={() => onEdit(p.id)} aria-label={`Edit ${p.id}`}><Pencil className="h-3.5 w-3.5" /></Button>}
                    {canDelete && <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => onDelete(p.id)} aria-label={`Delete ${p.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
