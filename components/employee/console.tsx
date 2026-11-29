"use client";
import { useCallback, useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader, Skeleton } from "@/components/ui";
import { useStore } from "@/lib/store";
import { useNow } from "@/lib/hooks";
import { fmt, timeAgo } from "@/lib/utils";

interface Row { id: string; name: string; email: string; active: boolean; attempts: number; inProgress: number; completed: number; notCompleted: number; avgLoi: number; lastAt: string | null }

/** Employees overview for admins and managers. Refetches whenever the live stream reports a change. */
export function EmployeesConsole() {
  const version = useStore().snapshot?.v;
  const now = useNow(1000);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/employees", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (r?.ok) setRows(r.employees);
  }, []);
  useEffect(() => { load(); }, [load, version]);

  const term = q.trim().toLowerCase();
  const list = (rows ?? []).filter((e) => !term || `${e.name} ${e.email}`.toLowerCase().includes(term));
  const total = (k: "attempts" | "inProgress" | "completed") => (rows ?? []).reduce((t, e) => t + e[k], 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Employees" subtitle="Who is taking surveys and how each attempt ended. Accounts are managed in Admin → Users." />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Employee totals">
        {[["Employees", rows?.length ?? 0], ["Attempts", total("attempts")], ["In progress", total("inProgress")], ["Completed", total("completed")]].map(([l, v]) => (
          <div key={l} className="rounded-lg border bg-card p-4">
            <span className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">{l}</span>
            <p className="tabular mt-2 text-2xl font-semibold">{rows ? fmt(Number(v)) : "–"}</p>
          </div>
        ))}
      </section>
      <Card className="overflow-hidden">
        <CardHeader title="Employee activity" action={
          <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-7 w-52 pl-8 text-xs" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search employees" /></div>} />
        {!rows ? <div className="p-4"><Skeleton className="h-32" /></div> : list.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title={rows.length ? "No employee matches" : "No employees yet"} hint={rows.length ? undefined : "Add a user with the Employee role in Admin → Users."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted text-muted-foreground">
                <tr>{["Employee", "Status", "Attempts", "In progress", "Completed", "Not completed", "Avg LOI", "Last activity"].map((h, i) => <th key={h} scope="col" className={`px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider ${i >= 2 ? "text-right" : ""}`}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {list.map((e) => (
                  <tr key={e.id} className="hover:bg-muted/50">
                    <td className="px-3 py-3"><p className="font-semibold">{e.name}</p><p className="text-muted-foreground">{e.email}</p></td>
                    <td className="px-3 py-3">{e.active ? <Badge tone="success">Active</Badge> : <Badge>Deactivated</Badge>}</td>
                    <td className="tabular px-3 py-3 text-right">{fmt(e.attempts)}</td>
                    <td className="tabular px-3 py-3 text-right font-semibold text-st-progress">{fmt(e.inProgress)}</td>
                    <td className="tabular px-3 py-3 text-right font-semibold text-st-complete">{fmt(e.completed)}</td>
                    <td className="tabular px-3 py-3 text-right text-muted-foreground">{fmt(e.notCompleted)}</td>
                    <td className="tabular px-3 py-3 text-right">{e.avgLoi ? `${e.avgLoi.toFixed(1)}m` : "—"}</td>
                    <td className="tabular whitespace-nowrap px-3 py-3 text-right text-muted-foreground">{timeAgo(e.lastAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
