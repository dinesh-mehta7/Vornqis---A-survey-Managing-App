"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Input, Select, StatusBadge } from "@/components/ui";
import { DISPOSITIONS, clicks, irOf, type IrFormula } from "@/lib/metrics";
import type { PaymentStatus, Project, ProjectStats } from "@/lib/types";
import { cn, fmt } from "@/lib/utils";

export type SortKey = "id" | "completes" | "terminates" | "overquota" | "securityTerminates" | "clicks" | "ir" | "capturedLoi";
export interface Sort { key: SortKey; asc: boolean }

interface Props {
  list: Project[]; total: number; formula: IrFormula; sort: Sort; stats: Record<string, ProjectStats>;
  onSort: (k: SortKey) => void; onLinks: (id: string) => void; onEdit: (id: string) => void; onDelete: (id: string) => void;
  canLinks: boolean; canEdit: boolean; canDelete: boolean;
  warmLinks?: () => void; warmEdit?: () => void; // start loading the dialog on hover
  onPayment?: (id: string, paymentStatus: PaymentStatus, expectedPaymentDate: string) => void;
  onToggleStatus?: (project: Project) => void;
  statusBusyId?: string | null;
}

function PaymentDateField({ project, editable, onSave }: { project: Project; editable: boolean; onSave: (date: string) => void }) {
  const paymentDate = project.expectedPaymentDate ?? "";
  const [date, setDate] = useState(paymentDate);
  useEffect(() => setDate(paymentDate), [paymentDate]);
  if (!editable) return <span className="font-mono text-muted-foreground">{date || "—"}</span>;
  return <Input aria-label={`${project.id} expected payment date`} className="h-7 w-[145px] px-2 text-[11px]" type="date" value={date} onChange={(e) => setDate(e.target.value)} onBlur={() => { if (date !== paymentDate) onSave(date); }} />;
}

export function ProjectTable({ list, total, formula, sort, stats, onSort, onLinks, onEdit, onDelete, onPayment, onToggleStatus, statusBusyId, canLinks, canEdit, canDelete, warmLinks, warmEdit }: Props) {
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
        <table className="w-full min-w-[2200px] table-fixed whitespace-nowrap text-left text-xs">
          <colgroup>
            <col style={{ width: "5%" }} /><col style={{ width: "8%" }} /><col style={{ width: "6%" }} /><col style={{ width: "6%" }} /><col style={{ width: "11%" }} />
            <col style={{ width: "6%" }} /><col style={{ width: "6%" }} /><col style={{ width: "6%" }} /><col style={{ width: "5%" }} />
            <col style={{ width: "4%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} />
            {canEdit && <><col style={{ width: "8%" }} /><col style={{ width: "9%" }} /></>}
            <col style={{ width: "6%" }} />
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
              {canEdit && <><th scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Payment</th>
                <th scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">Expected payment</th></>}
              <th scope="col" className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.length === 0 && <tr><td colSpan={canEdit ? 15 : 13} className="px-4 py-10 text-center text-sm text-muted-foreground">{total === 0 ? "No projects yet." : "No projects match these filters."}</td></tr>}
            {list.map((p) => {
              const ir = irOf(p, formula);
              const hasIr = p.completes + p.terminates > 0;
              return (
                <tr key={p.id} className="hover:bg-muted/50">
                  <td className="whitespace-nowrap px-3 py-3.5 font-mono font-medium text-primary">{p.id}</td>
                  <td className="overflow-hidden px-3 py-3.5 font-semibold" title={p.name}><span className="block truncate">{p.name}</span></td>
                  <td className="overflow-hidden px-3 py-3.5 text-muted-foreground" title={p.client}><span className="block truncate">{p.client}</span></td>
                  <td className="px-3 py-3.5"><StatusBadge status={p.status} /></td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    {p.approval === "DRAFT" && !p.surveyUrl ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-warning" title="Redirect URLs are ready. Open Set up and paste the company's link to go live.">
                          <span className="h-1.5 w-1.5 rounded-full bg-warning" />Awaiting company link
                      </span>
                    ) : p.surveyUrl && p.status === "Awarded" ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-warning" title="Company link saved; start the survey when you are ready to accept respondents.">
                        <span className="h-1.5 w-1.5 rounded-full bg-warning" />Awarded · not started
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
                  {canEdit && <><td className="px-3 py-3.5">
                    {canEdit ? <Select aria-label={`${p.id} payment status`} className="h-7 w-[112px] px-2 text-[11px]" value={p.paymentStatus ?? "Pending"} onChange={(e) => onPayment?.(p.id, e.target.value as PaymentStatus, p.expectedPaymentDate ?? "")}><option>Pending</option><option>Done</option></Select> : <Badge tone={p.paymentStatus === "Done" ? "success" : "warning"}>{p.paymentStatus ?? "Pending"}</Badge>}
                  </td>
                  <td className="px-3 py-3.5"><PaymentDateField project={p} editable={canEdit} onSave={(date) => onPayment?.(p.id, p.paymentStatus, date)} /></td></>}
                  <td className="whitespace-nowrap px-3 py-3.5 text-right">
                    <div className="inline-flex items-center gap-0.5">
                    {canLinks && p.approval === "DRAFT" && !p.surveyUrl && <Button size="sm" warm={warmLinks} variant="outline" onClick={() => onLinks(p.id)}>Set up</Button>}
                    {canLinks && p.surveyUrl && p.status !== "Closed" && <Button size="sm" variant={p.status === "Live" ? "outline" : "primary"} disabled={statusBusyId === p.id} onClick={() => onToggleStatus?.(p)}>
                      {statusBusyId === p.id ? "Saving…" : p.status === "Live" ? <><Pause className="h-3.5 w-3.5" />Pause</> : <><Play className="h-3.5 w-3.5" />{p.status === "Paused" ? "Resume" : "Start"}</>}
                    </Button>}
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
