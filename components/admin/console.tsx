"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DatabaseBackup, Eraser, FlaskConical, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, Field, Input, PageHeader, Segmented, Select, Toast } from "@/components/ui";
import { useAuth } from "@/components/auth";
import { ROLE_HINT, ROLE_LABEL } from "@/lib/roles";
import { adminAction, api, useStore } from "@/lib/store";
import type { AuditEntry, Notice, Role, User } from "@/lib/types";
import { fmtDate, fmtTime } from "@/lib/utils";

type Tab = "users" | "audit" | "maintenance";
const ROLE_TONE = { admin: "danger", manager: "info", client: "neutral", employee: "success" } as const;

export function AdminConsole() {
  const [tab, setTab] = useState<Tab>("users");
  const [notice, setNotice] = useState<Notice | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);
  return (
    <div className="space-y-4">
      <PageHeader title="Administration" subtitle="Accounts, access and system maintenance."
        actions={<Segmented<Tab> label="Section" value={tab} onChange={setTab} options={[{ value: "users", label: "Users" }, { value: "audit", label: "Audit log" }, { value: "maintenance", label: "Maintenance" }]} />} />
      {tab === "users" && <Users onNotice={setNotice} />}
      {tab === "audit" && <Audit />}
      {tab === "maintenance" && <Maintenance onNotice={setNotice} />}
      <Toast notice={notice} onClose={closeNotice} />
    </div>
  );
}

// ── Users ──
function Users({ onNotice }: { onNotice: (n: Notice) => void }) {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[] | null>(null);
  const [dlg, setDlg] = useState<null | { id?: string }>(null);
  const load = useCallback(async () => { const r = await fetch("/api/users", { cache: "no-store" }).then((x) => x.json()); if (r.ok) setUsers(r.users); }, []);
  useEffect(() => { load(); }, [load]);

  async function remove(u: User) {
    if (!confirm(`Delete ${u.name} (${u.email})? They lose access immediately.`)) return;
    const r = await api(`/api/users/${u.id}`, "DELETE");
    if (r.ok) { setUsers(r.users as User[]); onNotice({ tone: "success", title: "User deleted", body: u.email }); } else onNotice({ tone: "danger", title: "Could not delete", body: r.error ?? "" });
  }
  async function toggle(u: User) {
    const r = await api(`/api/users/${u.id}`, "PATCH", { active: !u.active });
    if (r.ok) setUsers(r.users as User[]); else onNotice({ tone: "danger", title: "Could not update", body: r.error ?? "" });
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Users" hint="Admins and managers see every project. Companies see their own surveys. Employees see only approved surveys they can take."
        action={<Button onClick={() => setDlg({})}><Plus className="h-4 w-4" /> Add user</Button>} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-muted text-muted-foreground">
            <tr>{["User", "Role", "Project access", "Last sign-in", "Status", ""].map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h || <span className="sr-only">Actions</span>}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {!users && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Loading…</td></tr>}
            {users?.map((u) => (
              <tr key={u.id} className="hover:bg-muted/50">
                <td className="px-3 py-3"><p className="font-semibold">{u.name}{u.id === me.id && <span className="ml-1.5 font-normal text-muted-foreground">(you)</span>}</p><p className="text-muted-foreground">{u.email}</p></td>
                <td className="px-3 py-3"><Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge></td>
                <td className="max-w-[18rem] px-3 py-3 text-muted-foreground">
                  {u.role === "employee" ? "Approved surveys (own dashboard)" : u.role !== "client" ? "All projects" : u.projectIds.length ? <span className="font-mono">{u.projectIds.join(", ")}</span> : <span className="text-warning">None yet</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{u.lastLoginAt ? `${fmtDate(u.lastLoginAt)} ${fmtTime(u.lastLoginAt).slice(0, 5)}` : "Never"}</td>
                <td className="px-3 py-3">{u.active ? <Badge tone="success">Active</Badge> : <Badge>Deactivated</Badge>}{u.mustChange && <Badge tone="warning" className="ml-1">Password pending</Badge>}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {u.id !== me.id && <Button size="sm" variant="outline" onClick={() => toggle(u)}>{u.active ? "Deactivate" : "Reactivate"}</Button>}
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setDlg({ id: u.id })} aria-label={`Edit ${u.email}`}><Pencil className="h-3.5 w-3.5" /></Button>
                  {u.id !== me.id && <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => remove(u)} aria-label={`Delete ${u.email}`}><Trash2 className="h-3.5 w-3.5" /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dlg && <UserDialog key={dlg.id ?? "new"} user={users?.find((u) => u.id === dlg.id)} onClose={() => setDlg(null)} onSaved={(list, msg) => { setUsers(list); onNotice({ tone: "success", title: msg, body: "" }); setDlg(null); }} />}
    </Card>
  );
}

function UserDialog({ user, onClose, onSaved }: { user?: User; onClose: () => void; onSaved: (list: User[], msg: string) => void }) {
  const { projects } = useStore();
  const [role, setRole] = useState<Role>(user?.role ?? "client");
  const [picked, setPicked] = useState<string[]>(user?.projectIds ?? []);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const ids = useMemo(() => [...new Set([...projects.map((p) => p.id), ...picked])], [projects, picked]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { name: f.get("name"), role, projectIds: role === "client" ? picked : [] };
    if (!user) { body.email = f.get("email"); body.password = f.get("password"); }
    else if (f.get("password")) body.password = f.get("password");
    const r = user ? await api(`/api/users/${user.id}`, "PATCH", body) : await api("/api/users", "POST", body);
    setBusy(false);
    if (!r.ok) return setErr(r.error ?? "Could not save.");
    onSaved(r.users as User[], user ? "User updated" : "User created");
  }

  return (
    <Dialog open onClose={onClose} title={user ? `Edit ${user.name}` : "Add user"} wide>
      <form onSubmit={submit} className="space-y-4" autoComplete="off">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><Input name="name" defaultValue={user?.name} required maxLength={80} autoFocus /></Field>
          <Field label="Email"><Input name="email" type="email" defaultValue={user?.email} readOnly={!!user} required className={user ? "bg-muted" : ""} /></Field>
          <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
          <Field label={user ? "New password (leave empty to keep)" : "Temporary password"}><Input name="password" type="password" autoComplete="new-password" required={!user} minLength={10} placeholder="10+ characters, letters and numbers" /></Field>
        </div>
        <p className="rounded border bg-muted/50 p-2.5 text-xs text-muted-foreground">{ROLE_HINT[role]} The user must choose their own password at next sign-in whenever you set one here.</p>
        {role === "client" && (
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wider">Projects this company can see (its own submissions are added automatically)</legend>
            {ids.length === 0 ? <p className="text-xs text-muted-foreground">No projects yet. Add a project first, then edit this user.</p> : (
              <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
                {ids.map((id) => {
                  const p = projects.find((x) => x.id === id);
                  return (
                    <label key={id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-xs hover:bg-muted">
                      <input type="checkbox" checked={picked.includes(id)} onChange={() => toggle(id)} className="mt-0.5" />
                      <span><span className="font-mono font-medium">{id}</span> {p?.name ?? "(deleted project)"}<span className="block text-muted-foreground">{p?.client}</span></span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
        )}
        {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : user ? "Save changes" : "Create user"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

// ── Audit log ──
function Audit() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [q, setQ] = useState("");
  const load = useCallback(async () => { const r = await fetch("/api/audit?limit=1000", { cache: "no-store" }).then((x) => x.json()); if (r.ok) setRows(r.entries); }, []);
  useEffect(() => { load(); }, [load]);
  const list = (rows ?? []).filter((e) => !q.trim() || `${e.actor} ${e.action} ${e.detail}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Audit log" hint="Sign-ins, failed attempts, account and project changes. The latest 2,000 entries are kept."
        action={<div className="flex gap-2"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" aria-label="Filter audit log" className="w-44" /><Button variant="outline" onClick={load}>Refresh</Button></div>} />
      {rows && list.length === 0 ? <EmptyState icon={<FlaskConical className="h-5 w-5" />} title="Nothing to show" /> : (
        <div className="max-h-[32rem] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b bg-muted text-muted-foreground"><tr>{["When", "Who", "Action", "Detail"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr></thead>
            <tbody className="divide-y">
              {list.map((e) => (
                <tr key={e.id} className="hover:bg-muted/50">
                  <td className="whitespace-nowrap px-3 py-2 tabular text-muted-foreground">{fmtDate(e.at)} {fmtTime(e.at)}</td>
                  <td className="px-3 py-2">{e.actor}</td>
                  <td className="px-3 py-2"><Badge tone={e.action === "login.fail" ? "danger" : e.action.startsWith("user") || e.action.startsWith("password") ? "warning" : "neutral"}>{e.action}</Badge></td>
                  <td className="px-3 py-2 text-muted-foreground">{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ── Maintenance ──
function Maintenance({ onNotice }: { onNotice: (n: Notice) => void }) {
  const [busy, setBusy] = useState("");
  async function run(a: "clear-events" | "purge-test" | "backup", ask: string | null, done: (r: Record<string, unknown>) => string) {
    if (ask && !confirm(ask)) return;
    setBusy(a); const r = await adminAction(a); setBusy("");
    onNotice(r.ok ? { tone: "success", title: "Done", body: done(r) } : { tone: "danger", title: "Failed", body: r.error ?? "Something went wrong." });
  }
  const Row = ({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action: React.ReactNode }) => (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
      <div className="flex gap-3"><span className="mt-0.5 text-muted-foreground">{icon}</span><div><p className="text-[12px] font-semibold">{title}</p><p className="max-w-xl text-xs text-muted-foreground">{body}</p></div></div>
      {action}
    </div>
  );
  return (
    <Card className="divide-y">
      <Row icon={<DatabaseBackup className="h-4 w-4" />} title="Back up now" body="Copies all data to the backups folder inside the data volume. This also happens automatically every 6 hours; the last 14 days are kept. Copy that folder off the server for real safety."
        action={<Button variant="outline" disabled={!!busy} onClick={() => run("backup", null, () => "Backup written to the data volume.")}>Back up now</Button>} />
      <Row icon={<FlaskConical className="h-4 w-4" />} title="Remove test data" body="Deletes every respondent created by Simulate traffic or the redirect tester (IDs starting SIM) and takes them back out of the project counts. Real respondents are untouched."
        action={<Button variant="outline" disabled={!!busy} onClick={() => run("purge-test", "Remove all simulated respondents and their counts?", (r) => `${r.removed ?? 0} test respondents removed.`)}>Remove test data</Button>} />
      <Row icon={<Eraser className="h-4 w-4" />} title="Clear activity feed" body="Empties the recent-activity list. Respondent records and project counts are kept."
        action={<Button variant="outline" disabled={!!busy} onClick={() => run("clear-events", "Clear the activity feed for everyone?", () => "Activity feed cleared.")}>Clear feed</Button>} />
    </Card>
  );
}
