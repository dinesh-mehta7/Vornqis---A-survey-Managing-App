"use client";
// Employee dashboard: approved surveys to start, and the live status of every attempt.
// A status changes by itself the moment the survey platform redirects the employee back (it arrives over the live stream).
import { useCallback, useState } from "react";
import { ClipboardList, Play, RotateCcw } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, Toast } from "@/components/ui";
import { api, useReady, useStore } from "@/lib/store";
import type { Notice, RespondentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const FINAL: RespondentStatus[] = ["completed", "terminated", "overquota", "security"];
export function EmployeeHome() {
  const { snapshot, error } = useStore();
  const ready = useReady();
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

  if (error && !ready) return <Card className="p-8 text-center text-[12px] text-muted-foreground">📶 Slow or unstable internet? Check your connection, then reload.</Card>;
  if (!ready || !mine) return <div className="space-y-4"><Skeleton className="h-9 w-56" /><Skeleton className="h-40" /><Skeleton className="h-56" /></div>;

  const completed = mine.attempts.filter((a) => a.status === "completed").length;
  const final = new Set(["completed", "terminated", "overquota", "security"]);
  const remaining = mine.available.filter((a) => !a.attemptStatus || !final.has(a.attemptStatus)).length;
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

  return (
    <div className="space-y-4">
      <PageHeader title="My work" />

      <section aria-label="Your summary" className="grid grid-cols-3 gap-3">
        <Summary label="Completed" value={completed.toLocaleString("en-IN")} />
        <Summary label="Left" value={remaining.toLocaleString("en-IN")} />
        <Summary label={`Pay · ${mine.salary.frequency}`} value={mine.salary.amount > 0 ? money.format(mine.salary.amount) : "Not set"} />
      </section>

      <Card className="overflow-hidden">
        <CardHeader title="Survey links" action={<span className="tabular text-sm text-muted-foreground">{remaining}</span>} />
        {remaining === 0 ? (
          <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="No survey links right now" />
        ) : (
          <ul className="divide-y">
            {mine.available.map((a) => {
              const done = a.attemptStatus !== null && FINAL.includes(a.attemptStatus);
              if (done) return null;
              const resume = a.attemptStatus !== null && !done;
              return (
                <li key={a.pid} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">{a.name}</p>
                      {a.attemptStatus === "started" && <Badge tone="info"><span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-primary live-dot" />In progress</Badge>}
                      {a.attemptStatus === "invited" && <Badge tone="warning">Not opened yet</Badge>}
                      {a.attemptStatus === "dropped" && <Badge tone="warning">Timed out · resume available</Badge>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{a.bidLoi ? `${a.bidLoi} min` : ""}</span>
                    <Button size="sm" disabled={busy === a.pid} onClick={() => start(a.pid)}>{resume ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{busy === a.pid ? "Opening…" : resume ? "Resume" : "Open link"}</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Toast notice={notice} onClose={closeNotice} />
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border bg-card px-4 py-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular">{value}</p></div>;
}
