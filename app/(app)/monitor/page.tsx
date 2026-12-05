"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, ArrowLeft, CalendarDays, Download, Play, RefreshCw, Search } from "lucide-react";
import { Button, Card, CardHeader, DatePicker, Dialog, EmptyState, Input, Select, Skeleton, Toast } from "@/components/ui";
import { EventRow } from "@/components/dashboard/activity-feed";
import { tip } from "@/components/dashboard/charts";
import { RESPONDENT, RESPONDENT_STATUS } from "@/lib/metrics";
import { refreshStore, simulateTraffic, useReady, useStore } from "@/lib/store";
import { useAuth } from "@/components/auth";
import { useNow } from "@/lib/hooks";
import type { Notice, ProjectStats, Respondent, RespondentStatus } from "@/lib/types";
import { cn, elapsed, fmt, timeAgo } from "@/lib/utils";

type Filter = "all" | "opened" | RespondentStatus;
const ZERO: ProjectStats = { total: 0, notOpened: 0, opened: 0, inProgress: 0, completed: 0, terminated: 0, overquota: 0, security: 0, dropped: 0, avgLoi: 0, lastAt: null };

function sum(list: ProjectStats[]): ProjectStats {
  const t = { ...ZERO };
  for (const s of list) {
    t.total += s.total; t.notOpened += s.notOpened; t.opened += s.opened; t.inProgress += s.inProgress; t.completed += s.completed;
    t.terminated += s.terminated; t.overquota += s.overquota; t.security += s.security; t.dropped += s.dropped;
    if (s.lastAt && (!t.lastAt || s.lastAt > t.lastAt)) t.lastAt = s.lastAt;
  }
  return t;
}
const countOf = (s: ProjectStats, k: RespondentStatus) =>
  ({ invited: s.notOpened, started: s.inProgress, completed: s.completed, terminated: s.terminated, overquota: s.overquota, security: s.security, dropped: s.dropped })[k];
const rate = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "—");

function StackBar({ s, className }: { s: ProjectStats; className?: string }) {
  return (
    <div className={cn("flex overflow-hidden rounded-sm bg-muted", className)} role="img" aria-label="Status distribution">
      {s.total > 0 && RESPONDENT_STATUS.map((d) => { const n = countOf(s, d.key); return n > 0 ? <div key={d.key} className={d.dot} style={{ width: `${(n / s.total) * 100}%` }} title={`${d.label}: ${n}`} /> : null; })}
    </div>
  );
}

export default function MonitorPage() {
  const { snapshot, receivedAt, error: storeError } = useStore();
  const ready = useReady();
  const { can } = useAuth();
  const now = useNow(1000);
  const [pid, setPid] = useState<string>(() => (typeof window === "undefined" ? "all" : new URLSearchParams(window.location.search).get("pid") ?? "all"));
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Respondent[]>([]);
  const [total, setTotal] = useState(0);
  const [rowsError, setRowsError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const closeNotice = useCallback(() => setNotice(null), []);
  const prev = useRef<Map<string, string>>(new Map());
  const lastKey = useRef("");

  const projects = snapshot?.projects ?? [];
  const stats = snapshot?.stats ?? {};
  const selected = pid === "all" ? null : projects.find((p) => p.id === pid) ?? null;
  const scope = selected ? [selected.id] : projects.map((p) => p.id);
  const s = useMemo(() => sum(scope.map((id) => stats[id] ?? ZERO)), [stats, scope.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(id: string) {
    setPid(id);
    const u = new URL(window.location.href);
    if (id === "all") u.searchParams.delete("pid"); else u.searchParams.set("pid", id);
    window.history.replaceState(null, "", u);
  }

  // Refetch the respondent list whenever a snapshot refreshes, or the filters change.
  const version = snapshot?.v;
  useEffect(() => {
    if (version === undefined) return;
    const ctl = new AbortController();
    const fetchRows = async () => {
        const q = new URLSearchParams({ status: filter, q: search, limit: "500" });
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(pid)}/respondents?${q}`, { signal: ctl.signal, cache: "no-store" });
        if (!response.ok) throw new Error(`Respondent request failed (${response.status}).`);
        const r = await response.json();
        const next = new Map<string, string>((r.rows as Respondent[]).map((x) => [`${x.pid}|${x.rid}`, x.status]));
        const key = `${pid}|${filter}|${search}`;
        const fl = new Set<string>();
        if (key === lastKey.current) for (const [k, st] of next) if (prev.current.get(k) !== st) fl.add(k);
        lastKey.current = key; prev.current = next;
        setFlash(fl); setRows(r.rows); setTotal(r.total); setRowsError("");
      } catch {
        if (!ctl.signal.aborted) setRowsError("Could not load respondent details. Check your connection and reload.");
      }
    };
    if (!search) {
      fetchRows();
      return () => { ctl.abort(); };
    }
    const t = setTimeout(fetchRows, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [pid, filter, search, version]);

  async function simulate() {
    const target = selected ?? projects.find((p) => p.status === "Live") ?? projects[0];
    if (!target) return;
    await simulateTraffic(target.id, 15);
    setNotice({ tone: "success", title: `Simulating 15 respondents · ${target.id}`, body: "They open, then finish or drop over the next ~30 seconds, through the same path as real traffic." });
  }

  async function reload() {
    setRefreshing(true);
    const ok = await refreshStore();
    setRefreshing(false);
    if (!ok) setNotice({ tone: "danger", title: "Could not refresh", body: "Check your connection and try again." });
  }

  if (storeError && !ready) return (
    <Card className="p-8 text-center">
      <p className="text-sm font-medium">📶 Can’t reach the server</p>
      <p className="mt-1 text-xs text-muted-foreground">Check your internet connection, then reload.</p>
      <Button className="mt-4" onClick={reload} disabled={refreshing}><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{refreshing ? "Reloading…" : "Reload"}</Button>
    </Card>
  );
  if (!ready) return (
    <div className="space-y-4"><Skeleton className="h-9 w-56" /><div className="grid grid-cols-3 gap-3 xl:grid-cols-9">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div><Skeleton className="h-72" /></div>
  );

  const tiles: { label: string; value: number; sub: string; f: Filter; dot: string; text: string }[] = [
    { label: "Total tracked", value: s.total, sub: "all respondent links", f: "all", dot: "bg-foreground/60", text: "" },
    { label: "Not opened", value: s.notOpened, sub: rate(s.notOpened, s.total) + " of total", f: "invited", dot: RESPONDENT.invited.dot, text: RESPONDENT.invited.text },
    { label: "Opened", value: s.opened, sub: rate(s.opened, s.total) + " open rate", f: "opened", dot: "bg-st-opened", text: "text-st-opened" },
    ...RESPONDENT_STATUS.filter((d) => d.key !== "invited").map((d) => ({
      label: d.label, value: countOf(s, d.key), sub: d.key === "started" ? "right now" : rate(countOf(s, d.key), s.opened) + " of opened", f: d.key as Filter, dot: d.dot, text: d.text,
    })),
  ];
  const events = (snapshot?.events ?? []).filter((e) => !selected || e.pid === selected.id).slice(0, 40);
  const activity = (snapshot?.activity[selected?.id ?? "all"] ?? []).map((a) => ({ time: new Date(a.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), Opened: a.opened, Finished: a.ended }));
  const untracked = can("project.write") && selected && !selected.surveyUrl;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Link href="/" className="ui-button inline-flex h-8 items-center justify-center gap-1.5 rounded-md border bg-card px-3 text-[13px] font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Back to surveys">
            <ArrowLeft className="h-4 w-4" /> Back to surveys
          </Link>
          <h1 className="flex items-center gap-3 text-lg font-semibold tracking-tight">
            Live monitor
            <span className="flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              Updates every 10 min<span className="font-normal">· updated {timeAgo(new Date(receivedAt).toISOString(), now)}</span>
            </span>
          </h1>
          <p className="text-[12px] text-muted-foreground">Opens, drop-offs and outcomes update on their own. Nobody has to log anything.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={reload} disabled={refreshing}><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{refreshing ? "Reloading…" : "Reload"}</Button>
          <Select className="w-64" value={pid} onChange={(e) => choose(e.target.value)} aria-label="Project">
            <option value="all">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
          </Select>
          {selected && <Button variant="outline" onClick={() => setExportOpen(true)}><Download className="h-4 w-4" /> Export Excel</Button>}
          {can("simulate") && <Button variant="outline" onClick={simulate} disabled={!projects.length} title="Plays test respondents through the real tracking path. Remove them later in Admin → Maintenance."><Play className="h-4 w-4" /> Simulate traffic</Button>}
        </div>
      </div>

      {untracked && <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-[12px] text-warning">{selected.id} has no survey link, so nothing can be tracked yet. Edit the project on the <Link href="/" className="underline">dashboard</Link> and add one.</p>}

      <section aria-label="Respondent status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
        {tiles.map((t) => (
          <button key={t.label} onClick={() => setFilter(filter === t.f ? "all" : t.f)} aria-pressed={filter === t.f}
            className={cn("relative overflow-hidden rounded-lg border bg-card p-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === t.f && t.f !== "all" && "ring-1 ring-primary")}>
            <span className={cn("absolute inset-x-0 top-0 h-0.5", t.dot)} />
            <span className="block text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">{t.label}</span>
            <span className={cn("tabular mt-1.5 block text-2xl font-semibold", t.text)}>{fmt(t.value)}</span>
            <span className="tabular mt-0.5 block text-[10.5px] text-muted-foreground">{t.sub}</span>
          </button>
        ))}
      </section>

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>Where every tracked respondent stands</span>
          <span className="tabular">Completion {rate(s.completed, s.opened)} of opened{s.dropped ? ` · ${rate(s.dropped, s.opened)} dropped` : ""}</span>
        </div>
        <StackBar s={s} className="h-3" />
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
          {RESPONDENT_STATUS.map((d) => <span key={d.key} className="flex items-center gap-1.5 text-xs"><span className={cn("h-2 w-2 rounded-sm", d.dot)} />{d.label}<span className="tabular text-muted-foreground">{fmt(countOf(s, d.key))}</span></span>)}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Last 30 minutes" hint="Opens and finished interviews per minute" />
          <div className="h-64 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activity} margin={{ left: -16, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: "var(--tick)" }} tickLine={false} axisLine={false} interval={4} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--tick)" }} tickLine={false} axisLine={false} />
                <Tooltip {...tip} cursor={{ fill: "var(--cursor)" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} iconType="square" iconSize={8} />
                <Bar dataKey="Opened" fill="hsl(var(--st-opened))" maxBarSize={14} radius={[2, 2, 0, 0]} />
                <Bar dataKey="Finished" fill="hsl(var(--st-complete))" maxBarSize={14} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Live feed" hint={selected ? selected.id : "All projects"} />
          {events.length === 0
            ? <p className="px-4 py-10 text-center text-[12px] text-muted-foreground">Waiting for the first respondent…</p>
            : <ul className="h-64 divide-y overflow-auto">{events.map((e) => <EventRow key={e.id} e={e} now={now} />)}</ul>}
        </Card>
      </div>

      {!selected && (
        <Card className="overflow-hidden">
          <CardHeader title="By project" hint="Select a row to focus the monitor on it" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1360px] table-fixed text-center text-xs tabular-nums">
              <colgroup>{[90, 190, 110, 120, 110, 110, 110, 110, 90, 95, 95, 130].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead className="border-b bg-muted text-muted-foreground">
                <tr>{["Project ID", "Survey name", "Link", "Distribution", "Not opened", "In progress", "Completed", "Terminated", "Dropped", "Open rate", "Completion", "Last activity"].map((h) => <th key={h} scope="col" className="h-14 whitespace-normal px-3 py-2 text-center align-middle text-[10.5px] font-semibold uppercase tracking-wider">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {projects.map((p) => {
                  const st = stats[p.id] ?? ZERO;
                  return (
                    <tr key={p.id} onClick={() => choose(p.id)} className="cursor-pointer hover:bg-muted/50">
                      <td className="whitespace-nowrap px-3 py-4 font-mono font-semibold text-primary">{p.id}</td>
                      <td className="px-3 py-4"><span className="line-clamp-2 font-medium">{p.name}</span></td>
                      <td className="px-3 py-4"><span className={cn("inline-flex min-w-[68px] justify-center rounded px-2 py-1 text-[10px] font-semibold", p.surveyUrl ? "bg-st-complete/10 text-st-complete" : "bg-muted text-muted-foreground")}>{p.surveyUrl ? "Tracking" : "No link"}</span></td>
                      <td className="px-3 py-4"><div className="mx-auto w-24"><StackBar s={st} className="h-2" /></div></td>
                      <td className="px-3 py-4 text-st-unopened">{fmt(st.notOpened)}</td>
                      <td className="px-3 py-4 font-semibold text-st-progress">{fmt(st.inProgress)}</td>
                      <td className="px-3 py-4 font-semibold text-st-complete">{fmt(st.completed)}</td>
                      <td className="px-3 py-4 text-st-terminate">{fmt(st.terminated)}</td>
                      <td className="px-3 py-4 text-st-dropped">{fmt(st.dropped)}</td>
                      <td className="px-3 py-4">{rate(st.opened, st.total)}</td>
                      <td className="px-3 py-4">{rate(st.completed, st.opened)}</td>
                      <td className="whitespace-nowrap px-3 py-4 text-muted-foreground">{timeAgo(st.lastAt, now)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader title="Respondents" hint={`${fmt(total)} match${filter !== "all" ? ` · ${filter === "opened" ? "Opened" : RESPONDENT[filter as RespondentStatus].label}` : ""}${total > rows.length ? ` · showing latest ${rows.length}` : ""}`}
          action={
            <div className="flex items-center gap-2">
              {filter !== "all" && <Button size="sm" variant="ghost" onClick={() => setFilter("all")}>Clear filter</Button>}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input className="h-7 w-52 pl-8 text-xs" placeholder="Search respondent ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search respondent ID" />
              </div>
            </div>
          } />
        {rowsError && <p role="alert" className="border-b border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive">{rowsError}</p>}
        {rows.length === 0 ? (
          <EmptyState icon={<Activity className="h-5 w-5" />} title={s.total === 0 ? "No respondents tracked yet" : "Nothing matches this filter"}
            hint={s.total === 0 ? "Send the tracked entry link to respondents, or use Simulate traffic to see how the monitor behaves." : "Clear the filter or search to see everyone."} />
        ) : (
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b bg-muted text-muted-foreground">
                <tr>{["Respondent", "Employee", "Project", "Status", "Opened", "Time / LOI", "Entries", "Source"].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const d = RESPONDENT[r.status];
                  return (
                    <tr key={`${r.pid}|${r.rid}`} className={cn(flash.has(`${r.pid}|${r.rid}`) && "row-new")}>
                      <td className="px-4 py-2 font-mono">{r.rid}</td>
                      <td className="px-4 py-2 font-medium">{r.employee ?? <span className="text-muted-foreground">—</span>}</td>
                      <td className="px-4 py-2 font-mono font-medium text-primary">{r.pid}</td>
                      <td className="px-4 py-2"><span className={cn("inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-semibold", d.soft, d.text)}><span className={cn("h-1.5 w-1.5 rounded-full", d.dot, r.status === "started" && "live-dot")} />{d.label}</span></td>
                      <td className="tabular px-4 py-2 text-muted-foreground">{timeAgo(r.openedAt, now)}</td>
                      <td className="tabular px-4 py-2">
                        {r.status === "started" && r.openedAt ? <span className="text-st-progress">{elapsed(r.openedAt, now)} elapsed</span>
                          : r.loi ? `${r.loi}m` : r.openedAt && r.endedAt ? elapsed(r.openedAt, Date.parse(r.endedAt)) : "—"}
                      </td>
                      <td className={cn("tabular px-4 py-2", r.opens > 1 && "font-semibold text-warning")}>{r.opens || "—"}</td>
                      <td className="px-4 py-2 text-muted-foreground">{r.source === "invite" ? "Unique link" : "Open link"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && <Dialog open={exportOpen} onClose={() => setExportOpen(false)} title="Export respondents">
        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="text-xs font-medium">{selected.id} · {selected.name}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Choose the activity period to include in the Excel workbook. Leave dates empty to export all respondents.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[7, 30, 90].map((days) => <Button key={days} size="sm" variant="outline" onClick={() => {
              const today = new Date(); const end = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              const startDate = new Date(today); startDate.setDate(today.getDate() - (days - 1));
              const start = new Date(startDate.getTime() - startDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              setExportFrom(start); setExportTo(end);
            }}>Last {days} days</Button>)}
            <Button size="sm" variant="ghost" onClick={() => { setExportFrom(""); setExportTo(""); }}>All dates</Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="From date" value={exportFrom} max={exportTo || undefined} onChange={setExportFrom} />
            <DatePicker label="Through date" value={exportTo} min={exportFrom || undefined} onChange={setExportTo} />
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={() => setExportOpen(false)}>Cancel</Button>
            <Button onClick={() => {
              const query = exportFrom || exportTo ? `?${new URLSearchParams({ ...(exportFrom ? { from: exportFrom } : {}), ...(exportTo ? { to: exportTo } : {}) })}` : "";
              window.location.assign(`/api/projects/${encodeURIComponent(selected.id)}/export${query}`);
              setExportOpen(false);
            }}><CalendarDays className="h-4 w-4" /> Download Excel</Button>
          </div>
        </div>
      </Dialog>}
      <Toast notice={notice} onClose={closeNotice} />
    </div>
  );
}
