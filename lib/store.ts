"use client";
// Client data layer. Projects and all respondent tracking live on the server. This file subscribes to a
// Server-Sent Events stream (with polling as a fallback), so every screen updates by itself the moment a respondent
// opens or finishes. The server only ever sends what the signed-in account may see.
import { useSyncExternalStore } from "react";
import type { Panel, Project, RedirectResult, Snapshot } from "./types";

interface Live { snapshot: Snapshot | null; connected: boolean; error: boolean; receivedAt: number }
let live: Live = { snapshot: null, connected: false, error: false, receivedAt: 0 };
let started = false;

const subs = new Set<() => void>();
const emit = () => { view = null; subs.forEach((f) => f()); };
const setLive = (p: Partial<Live>) => { live = { ...live, ...p }; emit(); };

/** Session ended (expired, signed out elsewhere, deactivated): go to the sign-in page. */
export function toLogin() { if (typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.assign("/login"); }

function apply(s: Snapshot, allowEqualVersion = false) {
  if (live.snapshot && (s.v < live.snapshot.v || (!allowEqualVersion && s.v === live.snapshot.v))) return;
  setLive({ snapshot: s, error: false, receivedAt: Date.now() });
}

function startLive() {
  if (started || typeof window === "undefined") return;
  started = true;
  let pullInFlight = false;
  const pull = async () => {
    if (pullInFlight) return;
    pullInFlight = true;
    try {
      const r = await fetch("/api/state", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (r.status === 401) { toLogin(); return; }
      if (!r.ok) throw new Error(`Snapshot request failed (${r.status}).`);
      apply(await r.json() as Snapshot);
    } catch {
      if (!live.snapshot) setLive({ error: true });
    } finally {
      pullInFlight = false;
    }
  };
  void pull();
  const es = new EventSource("/api/stream");
  es.addEventListener("snapshot", (e) => apply(JSON.parse((e as MessageEvent).data)));
  es.onopen = () => setLive({ connected: true });
  es.onerror = () => setLive({ connected: false });
  // SSE notifications are process-local: a write handled by another serverless/dev worker
  // cannot wake this connection. Keep a light snapshot poll running even while SSE is open
  // so projects and fieldwork updates converge across workers instead of waiting for the 30s SSE tick.
  setInterval(() => { void pull(); }, 5000);
}

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) toLogin();
  const j = await r.json().catch(() => ({}));
  if (j.snapshot) apply(j.snapshot as Snapshot, true);
  return j as { ok?: boolean; error?: string; [k: string]: unknown };
}
export { send as api };

// ── Hooks ──
const EMPTY = { projects: [] as Project[], snapshot: null as Snapshot | null, connected: false, error: false, receivedAt: 0 };
let view: typeof EMPTY | null = null;
function getView() {
  startLive();
  return (view ??= { projects: live.snapshot?.projects ?? EMPTY.projects, snapshot: live.snapshot, connected: live.connected, error: live.error, receivedAt: live.receivedAt });
}
const subscribe = (cb: () => void) => { startLive(); subs.add(cb); return () => { subs.delete(cb); }; };

/** Projects and the live snapshot (stats, activity, events). Re-renders on every server push. */
export const useStore = () => useSyncExternalStore(subscribe, getView, () => EMPTY);
/** Panel companies (admins and managers only; empty for everyone else). */
export const usePanels = (): Panel[] => useStore().snapshot?.panels ?? [];
/** True once the first server snapshot has arrived. Gate data-driven UI on this. */
export const useReady = () => { const s = useStore(); return s.snapshot !== null; };

// ── Actions (the server decides whether the signed-in role may do them) ──
export const saveProject = (p: Partial<Project> & { id: string }) => send("/api/projects", "POST", p);
export const deleteProject = (id: string) => send(`/api/projects/${encodeURIComponent(id)}`, "DELETE");
export const savePanel = (p: Partial<Panel>) => send("/api/panels", "POST", p);
export const deletePanel = (id: string) => send(`/api/panels/${encodeURIComponent(id)}`, "DELETE");
export const simulateTraffic = (pid: string, count: number) => send("/api/simulate", "POST", { pid, count });
export const adminAction = (action: "clear-events" | "purge-test" | "backup") => send("/api/admin", "POST", { action });

/** Sends one test end-of-survey hit through the same endpoint a client would use. */
export async function testRedirect(params: Record<string, string>): Promise<RedirectResult> {
  const r = await fetch(`/api/hit?${new URLSearchParams(params)}`, { cache: "no-store" });
  if (r.status === 401) { toLogin(); }
  return r.json().catch(() => ({ code: "invalid", tone: "danger", title: "Not allowed", body: "The server refused this test hit. Check HIT_SECRET or your role." }));
}
