"use client";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader, Segmented } from "@/components/ui";
import { DISPOSITIONS, clicks, irOf, type IrFormula } from "@/lib/metrics";
import type { Project } from "@/lib/types";

const tick = { fontSize: 10, fill: "var(--tick)" };
const grid = "var(--grid)";
const cursor = { fill: "var(--cursor)" };
const legend = { fontSize: 11 };
export const tip = {
  contentStyle: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 11, color: "hsl(var(--foreground))", boxShadow: "none" },
  labelStyle: { color: "hsl(var(--foreground))", fontWeight: 600 },
  itemStyle: { color: "hsl(var(--foreground))" },
};

function ChartCard({ title, hint, action, empty, children }: { title: string; hint: string; action?: ReactNode; empty: boolean; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} hint={hint} action={action} />
      <div className="h-72 p-3">
        {empty ? <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No projects to chart.</div> : children}
      </div>
    </Card>
  );
}

export function DispositionChart({ list, mode, onMode }: { list: Project[]; mode: "count" | "percent"; onMode: (m: "count" | "percent") => void }) {
  const data = list.map((p) => {
    const total = clicks(p) || 1;
    const row: Record<string, string | number> = { id: p.id };
    for (const d of DISPOSITIONS) row[d.key] = mode === "percent" ? +((p[d.key] / total) * 100).toFixed(1) : p[d.key];
    return row;
  });
  return (
    <ChartCard title="Dispositions by project" hint="Where every click ended up" empty={!list.length}
      action={<Segmented label="Chart scale" value={mode} onChange={onMode} options={[{ value: "count", label: "Counts" }, { value: "percent", label: "100% share" }]} />}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={1}>
        <BarChart data={data} margin={{ left: -8, right: 8 }}>
          <CartesianGrid vertical={false} stroke={grid} />
          <XAxis dataKey="id" tick={tick} tickLine={false} axisLine={false} />
          <YAxis tick={tick} tickLine={false} axisLine={false} domain={mode === "percent" ? [0, 100] : undefined} tickFormatter={(v) => (mode === "percent" ? `${v}%` : v)} />
          <Tooltip {...tip} cursor={cursor} formatter={(v) => (mode === "percent" ? `${v}%` : v)} />
          <Legend wrapperStyle={legend} iconType="square" iconSize={8} />
          {DISPOSITIONS.map((d) => <Bar key={d.key} dataKey={d.key} name={d.label} stackId="a" fill={d.color} maxBarSize={44} />)}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function IrLoiChart({ list, formula }: { list: Project[]; formula: IrFormula }) {
  const data = list.map((p) => ({ id: p.id, ir: +irOf(p, formula).toFixed(1), loi: p.capturedLoi, bid: p.bidLoi }));
  return (
    <ChartCard title="Incidence rate and LOI" hint="Feasibility and interview length per project" empty={!list.length}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={1}>
        <ComposedChart data={data} margin={{ left: -8, right: -8 }}>
          <CartesianGrid vertical={false} stroke={grid} />
          <XAxis dataKey="id" tick={tick} tickLine={false} axisLine={false} />
          <YAxis yAxisId="ir" domain={[0, 100]} tick={tick} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
          <YAxis yAxisId="loi" orientation="right" tick={tick} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}m`} />
          <Tooltip {...tip} cursor={cursor} />
          <Legend wrapperStyle={legend} iconType="square" iconSize={8} />
          <Bar yAxisId="ir" dataKey="ir" name="IR %" fill="hsl(var(--primary))" radius={[2, 2, 0, 0]} maxBarSize={36} />
          <Line yAxisId="loi" dataKey="loi" name="Captured LOI (min)" stroke="hsl(var(--st-opened))" strokeWidth={2} dot={{ r: 3 }} />
          <Line yAxisId="loi" dataKey="bid" name="Bid LOI (min)" stroke="var(--tick)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
