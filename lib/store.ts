"use client";
// Client data layer. Projects and respondent tracking live on the server. Fetch snapshots on load,
// every ten minutes, or when the user requests a reload. The server only sends permitted data.
import { useSyncExternalStore } from "react";
import type { Panel, Project, RedirectResult, Snapshot } from "./types";

interface Live { snapshot: Snapshot | null; error: boolean; receivedAt: number }
let live: Live = { snapshot: null, error: false, receivedAt: 0 };
let started = false;
let snapshotPull: Promise<boolean> | null = null;
let liveStream: EventSource | null = null;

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
  void refreshStore();
  // The server pushes a fresh snapshot as soon as a respondent opens or finishes a survey.
  // EventSource reconnects automatically; the slower fetch below remains a cross-worker fallback.
  if (typeof EventSource !== "undefined") {
    liveStream = new EventSource("/api/stream");
    liveStream.addEventListener("snapshot", (event) => {
      try { apply(JSON.parse((event as MessageEvent<string>).data) as Snapshot, true); }
      catch { /* Ignore malformed pushes; the next stream event or fallback refresh will recover. */ }
    });
  }
  // Snapshots aggregate respondent counts, recent activity, events and panels.
  // Keep automatic refresh infrequent; users can always reload manually.
  setInterval(() => { void refreshStore(); }, 10 * 60_000);
}

/** Fetch a fresh snapshot on demand (or as the infrequent cross-worker fallback). */
export function refreshStore(): Promise<boolean> {
  if (snapshotPull) return snapshotPull;
  const request = (async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store", signal: AbortSignal.timeout(30_000) });
      if (r.status === 401) { toLogin(); return false; }
      if (!r.ok) throw new Error(`Snapshot request failed (${r.status}).`);
      apply(await r.json() as Snapshot);
      return true;
    } catch {
      if (!live.snapshot) setLive({ error: true });
      return false;
    } finally {
      snapshotPull = null;
    }
  })();
  snapshotPull = request;
  return request;
}

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) toLogin();
  const j = await r.json().catch(() => ({}));
  if (j.snapshot) apply(j.snapshot as Snapshot, true);
  return j as { ok?: boolean; error?: string; [k: string]: unknown };
}
export { send as api };

/** Apply a successful project write locally so mutation screens don't wait for a full analytics rebuild. */
export function upsertProject(project: Project) {
  if (!live.snapshot) return;
  const current = live.snapshot;
  const exists = current.projects.some((p) => p.id === project.id);
  const stats = current.stats[project.id] ?? { total: 0, notOpened: 0, opened: 0, inProgress: 0, completed: 0, terminated: 0, overquota: 0, security: 0, dropped: 0, avgLoi: 0, lastAt: null };
  apply({ ...current, v: Math.max(current.v + 1, Date.now() * 1000), at: new Date().toISOString(), projects: exists ? current.projects.map((p) => p.id === project.id ? project : p) : [...current.projects, project], stats: { ...current.stats, [project.id]: stats } }, true);
}

export function removeProjectLocally(id: string) {
  const current = live.snapshot;
  if (!current) return null;
  apply({ ...current, v: Math.max(current.v + 1, Date.now() * 1000), at: new Date().toISOString(), projects: current.projects.filter((p) => p.id !== id) }, true);
  return current;
}

function restoreProjectLocally(id: string, previous: Snapshot | null) {
  const current = live.snapshot;
  if (!current || !previous) return;
  const oldProject = previous.projects.find((p) => p.id === id);
  const projects = oldProject
    ? current.projects.some((p) => p.id === id) ? current.projects.map((p) => p.id === id ? oldProject : p) : [...current.projects, oldProject]
    : current.projects.filter((p) => p.id !== id);
  const stats = { ...current.stats };
  if (previous.stats[id]) stats[id] = previous.stats[id]; else delete stats[id];
  apply({ ...current, v: Math.max(current.v + 1, Date.now() * 1000), at: new Date().toISOString(), projects, stats }, true);
}

export async function saveProject(project: Partial<Project> & { id: string }) {
  const previous = live.snapshot;
  if ("name" in project && "client" in project && "status" in project) upsertProject(project as Project);
  try {
    const result = await send("/api/projects", "POST", project);
    if (!result.ok) restoreProjectLocally(project.id, previous);
    return result;
  } catch {
    restoreProjectLocally(project.id, previous);
    return { ok: false, error: "Could not save the project. Check your connection and try again." };
  }
}

// ── Hooks ──
const EMPTY = { projects: [] as Project[], snapshot: null as Snapshot | null, error: false, receivedAt: 0 };
let view: typeof EMPTY | null = null;
function getView() {
  startLive();
  return (view ??= { projects: live.snapshot?.projects ?? EMPTY.projects, snapshot: live.snapshot, error: live.error, receivedAt: live.receivedAt });
}
const subscribe = (cb: () => void) => { startLive(); subs.add(cb); return () => { subs.delete(cb); }; };

/** Projects and the live snapshot (stats, activity, events). Re-renders on every server push. */
export const useStore = () => useSyncExternalStore(subscribe, getView, () => EMPTY);
/** Panel companies (admins and managers only; empty for everyone else). */
export const usePanels = (): Panel[] => useStore().snapshot?.panels ?? [];
/** True once the first server snapshot has arrived. Gate data-driven UI on this. */
export const useReady = () => { const s = useStore(); return s.snapshot !== null; };

// ── Actions (the server decides whether the signed-in role may do them) ──
export async function deleteProject(id: string) {
  const previous = removeProjectLocally(id);
  try {
    const result = await send(`/api/projects/${encodeURIComponent(id)}`, "DELETE");
    if (!result.ok && previous) apply({ ...previous, v: Math.max(previous.v + 2, Date.now() * 1000), at: new Date().toISOString() }, true);
    return result;
  } catch (error) {
    if (previous) apply({ ...previous, v: Math.max(previous.v + 2, Date.now() * 1000), at: new Date().toISOString() }, true);
    throw error;
  }
}

/** Start several awarded surveys concurrently without waiting for a dashboard-wide analytics refresh. */
export async function startProjects(ids: string[]) {
  const unique = [...new Set(ids)];
  const previous = live.snapshot;
  if (previous) {
    const wanted = new Set(unique);
    apply({ ...previous, v: Math.max(previous.v + 1, Date.now() * 1000), at: new Date().toISOString(), projects: previous.projects.map((p) => wanted.has(p.id) ? { ...p, status: "Live" } : p) }, true);
  }
  const results = await Promise.all(unique.map(async (id) => {
    try {
      const r = await send(`/api/surveys/${encodeURIComponent(id)}/start`, "POST");
      return { id, ok: !!r.ok, error: r.error };
    } catch {
      return { id, ok: false, error: "Check your connection and try again." };
    }
  }));
  for (const result of results) if (!result.ok) restoreProjectLocally(result.id, previous);
  return { started: results.filter((r) => r.ok).map((r) => r.id), failures: results.filter((r) => !r.ok) };
}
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
