"use client";
// Employee dashboard: approved surveys to start, and the live status of every attempt.
// A status changes by itself the moment the survey platform redirects the employee back (it arrives over the live stream).
import { useCallback, useState } from "react";
import { ClipboardList, Play, RotateCcw } from "lucide-react";
import { Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, Toast } from "@/components/ui";
import { RESPONDENT } from "@/lib/metrics";
import { api, useReady, useStore } from "@/lib/store";
import { useAuth } from "@/components/auth";
import { useNow } from "@/lib/hooks";
import type { Notice, RespondentStatus } from "@/lib/types";
import { cn, elapsed, timeAgo } from "@/lib/utils";

const FINAL: RespondentStatus[] = ["completed", "terminated", "overquota", "security"];
/** What each outcome means to the employee, in plain words. */
const MEANING: Record<RespondentStatus, string> = {
  invited: "Not opened yet", started: "In progress", completed: "Finished, thank you",
  terminated: "Screened out, not a fit for this survey", overquota: "Quota already full", security: "Flagged by the survey's security check", dropped: "Left before finishing",
};

function StatusPill({ status }: { status: RespondentStatus }) {
  const d = RESPONDENT[status];
  return <span className={cn("inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold", d.soft, d.text)}><span className={cn("h-1.5 w-1.5 rounded-full", d.dot, status === "started" && "live-dot")} />{d.label}</span>;
}

export function EmployeeHome() {
  const { user } = useAuth();
  const { snapshot, error } = useStore();
  const ready = useReady();
  const now = useNow(1000);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);
  const mine = snapshot?.mine;

  async function start(pid: string) {
    setBusy(pid);
    // Open the tab inside the click so the browser does not treat it as a pop-up, then point it at the survey.
    const tab = window.open("", "_blank");
    const r = await api("/api/my/start", "POST", { pid });
    setBusy("");
    if (!r.ok) { tab?.close(); return setNotice({ tone: "danger", title: "Cannot start this survey", body: r.error ?? "Try again." }); }
    if (tab) { tab.opener = null; tab.location.href = String(r.path); }
    else location.assign(String(r.path)); // pop-up blocked: continue in this tab
  }

  if (error && !ready) return <Card className="p-8 text-center text-[12px] text-muted-foreground">Cannot reach the server. Check your connection, then reload.</Card>;
  if (!ready || !mine) return <div className="space-y-4"><Skeleton className="h-9 w-56" /><Skeleton className="h-40" /><Skeleton className="h-56" /></div>;

  const n = (f: (s: RespondentStatus) => boolean) => mine.attempts.filter((a) => f(a.status)).length;
  const tiles = [
    { label: "Available to start", value: mine.available.filter((a) => a.attemptStatus === null).length, cls: "" },
    { label: "In progress", value: n((s) => s === "started"), cls: RESPONDENT.started.text },
    { label: "Completed", value: n((s) => s === "completed"), cls: RESPONDENT.completed.text },
    { label: "Not completed", value: n((s) => s === "terminated" || s === "overquota" || s === "security" || s === "dropped"), cls: "text-muted-foreground" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="My surveys" subtitle={`Welcome, ${user.name}. Start a survey below; the result shows up here by itself when you finish.`} />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border bg-card p-3">
            <span className="block text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">{t.label}</span>
            <span className={cn("tabular mt-1.5 block text-2xl font-semibold", t.cls)}>{t.value}</span>
          </div>
        ))}
      </section>

      <Card className="overflow-hidden">
        <CardHeader title="Available surveys" hint="Approved by an administrator. Each survey can be taken once." />
        {mine.available.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="No surveys available right now" hint="When an administrator approves a new survey it appears here automatically." />
        ) : (
          <ul className="divide-y">
            {mine.available.map((a) => {
              const done = a.attemptStatus !== null && FINAL.includes(a.attemptStatus);
              const resume = a.attemptStatus !== null && !done;
              return (
                <li key={a.pid} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold"><span className="mr-2 font-mono text-xs text-primary">{a.pid}</span>{a.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{a.bidLoi ? `About ${a.bidLoi} minutes` : "Length not stated"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {a.attemptStatus && <StatusPill status={a.attemptStatus} />}
                    {done ? <Button size="sm" variant="outline" disabled>Taken</Button>
                      : <Button size="sm" disabled={busy === a.pid} onClick={() => start(a.pid)}>{resume ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{busy === a.pid ? "Opening…" : resume ? "Resume" : "Start survey"}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="My activity" hint="Updated live from the survey platform's redirect" />
        {mine.attempts.length === 0 ? (
          <p className="px-4 py-10 text-center text-[12px] text-muted-foreground">You have not started a survey yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted text-muted-foreground">
                <tr>{["Survey", "Status", "Started", "Finished", "Time taken"].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {mine.attempts.map((a) => (
                  <tr key={a.rid} className="hover:bg-muted/50">
                    <td className="px-4 py-2.5"><span className="font-mono font-medium text-primary">{a.pid}</span> <span className="font-medium">{a.name}</span></td>
                    <td className="px-4 py-2.5"><StatusPill status={a.status} /><p className="mt-1 text-muted-foreground">{MEANING[a.status]}</p></td>
                    <td className="tabular px-4 py-2.5 text-muted-foreground">{timeAgo(a.openedAt ?? a.invitedAt, now)}</td>
                    <td className="tabular px-4 py-2.5 text-muted-foreground">{a.endedAt ? timeAgo(a.endedAt, now) : "—"}</td>
                    <td className="tabular px-4 py-2.5">
                      {a.status === "started" && a.openedAt ? <span className={RESPONDENT.started.text}>{elapsed(a.openedAt, now)} elapsed</span>
                        : a.loi ? `${a.loi} min` : a.openedAt && a.endedAt ? elapsed(a.openedAt, Date.parse(a.endedAt)) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Toast notice={notice} onClose={closeNotice} />
    </div>
  );
}
