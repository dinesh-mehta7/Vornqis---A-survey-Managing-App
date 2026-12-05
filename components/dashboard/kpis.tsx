import { useState, type ReactNode } from "react";
import { DISPOSITIONS, IR_FORMULAS, RESPONDENT, type IrFormula, type Summary } from "@/lib/metrics";
import { Dialog } from "@/components/ui";
import type { Respondent, RespondentStatus } from "@/lib/types";
import { cn, fmt, timeAgo } from "@/lib/utils";

function Kpi({ label, accent, value, valueClass, chip, chipClass, foot, children, onClick }: {
  label: string; accent?: string; value: string; valueClass?: string; chip: string; chipClass?: string; foot: string; children?: ReactNode; onClick: () => void;
}) {
  return (
    <div className="group relative overflow-hidden rounded-lg border bg-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-lg hover:shadow-black/10">
      <button type="button" onClick={onClick} aria-label={`Show ${label} details`} className="absolute inset-0 z-10 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" />
      {accent && <span className={cn("pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5", accent)} />}
      <div className="relative z-20 pointer-events-none">
        <span className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className={cn("tabular text-2xl font-semibold", valueClass)}>{value}</p>
          <span className={cn("tabular text-xs font-medium", chipClass ?? "text-muted-foreground")}>{chip}</span>
        </div>
        {children && <div className="pointer-events-auto">{children}</div>}
        <p className="mt-2 text-[10.5px] text-muted-foreground">{foot}</p>
      </div>
    </div>
  );
}

const statusFor = {
  completes: ["completed"], terminates: ["terminated"], overquota: ["overquota"], securityTerminates: ["security"],
} as const satisfies Record<(typeof DISPOSITIONS)[number]["key"], readonly RespondentStatus[]>;

export function Kpis({ s, formula, onFormula, projectNames }: { s: Summary; formula: IrFormula; onFormula: (f: IrFormula) => void; projectNames: Record<string, string> }) {
  const share = (n: number) => (s.clicks ? `${((n / s.clicks) * 100).toFixed(1)}%` : "0%");
  const [detail, setDetail] = useState<{ title: string; statuses: RespondentStatus[] } | null>(null);
  const [rows, setRows] = useState<Respondent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function showDetails(title: string, statuses: readonly RespondentStatus[]) {
    setDetail({ title, statuses: [...statuses] }); setRows([]); setError(""); setLoading(true);
    try {
      const results = await Promise.all(statuses.map(async (status) => {
        const params = new URLSearchParams({ status, limit: "500" });
        const res = await fetch(`/api/projects/all/respondents?${params}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Could not load respondent details.");
        return (await res.json()) as { rows: Respondent[] };
      }));
      const unique = new Map<string, Respondent>();
      for (const result of results) for (const respondent of result.rows) {
        if (projectNames[respondent.pid]) unique.set(`${respondent.pid}|${respondent.rid}`, respondent);
      }
      setRows([...unique.values()].sort((a, b) => Date.parse(b.endedAt ?? b.openedAt ?? "") - Date.parse(a.endedAt ?? a.openedAt ?? "")));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load respondent details."); }
    finally { setLoading(false); }
  }

  const irStatuses: RespondentStatus[] = formula === "standard" ? ["completed", "terminated"] : ["completed", "terminated", "overquota"];
  return (
    <section aria-label="Key figures" className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6 xl:gap-3">
      {DISPOSITIONS.map((d) => d.key === "completes" ? (
        <Kpi key={d.key} label={d.label} accent={d.dot} value={fmt(s.completes)} chip={`${s.quotaPct}% of quota`} chipClass={d.text} foot={`Target: ${fmt(s.target)}`} onClick={() => showDetails("Completes", statusFor.completes)}>
          <div className="mt-2.5 h-1 overflow-hidden rounded-sm bg-muted"><div className={cn("h-full", d.dot)} style={{ width: `${s.quotaPct}%` }} /></div>
        </Kpi>
      ) : (
        <Kpi key={d.key} label={d.label} accent={d.dot} value={fmt(s[d.key])} chip={share(s[d.key])} chipClass={d.text} foot={d.note} onClick={() => showDetails(d.label, statusFor[d.key])} />
      ))}
      <Kpi label="Incidence rate" accent="bg-primary" value={`${s.ir.toFixed(1)}%`} valueClass="text-primary" chip={`Est ${s.estIr.toFixed(1)}%`} foot={IR_FORMULAS[formula]} onClick={() => showDetails("Incidence rate contributors", irStatuses)}>
        <select value={formula} onClick={(e) => e.stopPropagation()} onChange={(e) => onFormula(e.target.value as IrFormula)} aria-label="IR formula" title={IR_FORMULAS[formula]}
          className="ui-field mt-2 h-6 w-full cursor-pointer rounded border bg-muted/50 px-1.5 text-[10.5px] font-medium focus-visible:outline-none">
          {(Object.keys(IR_FORMULAS) as IrFormula[]).map((k) => <option key={k} value={k}>{k === "standard" ? "Standard" : "Inclusive of overquota"}</option>)}
        </select>
      </Kpi>
      <Kpi label="Captured LOI" accent="bg-st-opened" value={`${s.loi.toFixed(1)}m`}
        chip={`Bid ${s.bidLoi.toFixed(1)}m`} chipClass={s.loi > s.bidLoi * 1.15 ? "text-destructive" : undefined} foot="Average length of completes" onClick={() => showDetails("Captured LOI · completed respondents", statusFor.completes)} />
      <Dialog open={detail !== null} onClose={() => setDetail(null)} title={detail?.title ?? "Respondents"} screenFilling>
        <p className="mb-3 text-xs text-muted-foreground">{detail?.statuses.map((status) => RESPONDENT[status].label).join(" · ")} · latest 500 per outcome</p>
        {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading respondents…</p>
          : error ? <p role="alert" className="py-8 text-center text-sm text-destructive">{error}</p>
          : rows.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No matching respondents recorded for the visible projects.</p>
          : <div className="max-h-[55vh] overflow-auto rounded border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted text-[10px] uppercase tracking-wider text-muted-foreground"><tr>
                <th className="px-3 py-2">Respondent ID</th><th className="px-3 py-2">Project</th><th className="px-3 py-2">Outcome</th><th className="px-3 py-2">Employee</th><th className="px-3 py-2 text-right">LOI</th>
              </tr></thead>
              <tbody className="divide-y">{rows.map((r) => <tr key={`${r.pid}|${r.rid}`} className="hover:bg-muted/40">
                <td className="px-3 py-2 font-mono font-medium">{r.rid}</td><td className="px-3 py-2"><span className="font-mono text-primary">{r.pid}</span> <span className="text-muted-foreground">{projectNames[r.pid]}</span></td>
                <td className={cn("px-3 py-2", RESPONDENT[r.status].text)}>{RESPONDENT[r.status].label}</td><td className="px-3 py-2 text-muted-foreground">{r.employee ?? (r.source === "invite" ? "Invite link" : "Open link")}</td>
                <td className="tabular px-3 py-2 text-right">{r.loi == null ? "—" : `${r.loi}m`}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        {!loading && !error && rows.length > 0 && <p className="mt-2 text-[10px] text-muted-foreground">{rows.length} respondent{rows.length === 1 ? "" : "s"} · last activity {timeAgo(rows[0].endedAt ?? rows[0].openedAt, Date.now())}</p>}
      </Dialog>
    </section>
  );
}
