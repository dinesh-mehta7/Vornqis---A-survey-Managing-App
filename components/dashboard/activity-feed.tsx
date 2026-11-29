"use client";
import { Button, Card, CardHeader } from "@/components/ui";
import { RESPONDENT } from "@/lib/metrics";
import { adminAction, useStore } from "@/lib/store";
import { useAuth } from "@/components/auth";
import { useNow } from "@/lib/hooks";
import type { EventType, MonitorEvent } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

const LABEL: Record<EventType, { label: string; cls: string; dot: string }> = {
  invited: { label: "Links issued", cls: "text-st-unopened", dot: "bg-st-unopened" },
  opened: { label: "Opened", cls: "text-st-opened", dot: "bg-st-opened" },
  completed: { label: RESPONDENT.completed.label, cls: RESPONDENT.completed.text, dot: RESPONDENT.completed.dot },
  terminated: { label: RESPONDENT.terminated.label, cls: RESPONDENT.terminated.text, dot: RESPONDENT.terminated.dot },
  overquota: { label: RESPONDENT.overquota.label, cls: RESPONDENT.overquota.text, dot: RESPONDENT.overquota.dot },
  security: { label: RESPONDENT.security.label, cls: RESPONDENT.security.text, dot: RESPONDENT.security.dot },
  dropped: { label: RESPONDENT.dropped.label, cls: RESPONDENT.dropped.text, dot: RESPONDENT.dropped.dot },
  duplicate: { label: "Duplicate", cls: "text-warning", dot: "bg-warning" },
};

export function EventRow({ e, now }: { e: MonitorEvent; now: number }) {
  const m = LABEL[e.type];
  const fresh = now - Date.parse(e.at) < 4000;
  return (
    <li className={cn("flex items-center gap-3 px-4 py-2 text-xs", fresh && "row-new")}>
      <span className={cn("h-2 w-2 shrink-0 rounded-sm", m.dot)} aria-hidden />
      <span className={cn("w-[5.5rem] shrink-0 font-semibold", m.cls)}>{m.label}</span>
      <span className="font-mono font-medium text-primary">{e.pid}</span>
      <span className="min-w-0 flex-1 truncate font-mono" title={e.note}>{e.rid}{e.loi ? <span className="ml-2 font-sans text-muted-foreground">LOI {e.loi}m</span> : null}</span>
      <span className="tabular shrink-0 text-muted-foreground">{timeAgo(e.at, now)}</span>
    </li>
  );
}

/** Latest respondent events, pushed live from the server. */
export function ActivityFeed({ limit = 50 }: { limit?: number }) {
  const { snapshot } = useStore();
  const { can } = useAuth();
  const now = useNow(1000);
  const events = (snapshot?.events ?? []).slice(0, limit);
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Recent activity" hint="Every open and outcome, recorded automatically"
        action={can("maintenance") ? <Button size="sm" variant="ghost" disabled={!events.length} onClick={() => adminAction("clear-events")}>Clear</Button> : undefined} />
      {events.length === 0 ? (
        <p className="px-4 py-8 text-center text-[12px] text-muted-foreground">No activity yet. It appears here the moment a respondent opens a tracked link.</p>
      ) : (
        <ul className="max-h-72 divide-y overflow-auto">{events.map((e) => <EventRow key={e.id} e={e} now={now} />)}</ul>
      )}
    </Card>
  );
}
