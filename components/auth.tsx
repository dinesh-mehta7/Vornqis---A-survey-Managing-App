"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { KeyRound, LogOut, Moon, Sun } from "lucide-react";
import { Badge, Button, Dialog, Field, Input } from "@/components/ui";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, can, type Action } from "@/lib/roles";
import type { User } from "@/lib/types";

const Ctx = createContext<{ user: User; setUser: (u: User) => void } | null>(null);

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) {
    return {
      user: { id: "", name: "", email: "", role: "admin" as const, active: true, mustChange: false, projectIds: [], createdAt: "", lastLoginAt: null },
      setUser: () => {},
      can: (_a: Action) => true,
    };
  }
  return { user: c.user, setUser: c.setUser, can: (a: Action) => can(c.user.role, a) };
}

/** Holds the signed-in user. If an admin set the password, nothing else is usable until the user picks their own. */
export function AuthProvider({ initial, children }: { initial: User; children: ReactNode }) {
  const [user, setUser] = useState(initial);
  return (
    <Ctx.Provider value={{ user, setUser }}>
      {children}
      {user.mustChange && <PasswordDialog forced onClose={() => {}} />}
    </Ctx.Provider>
  );
}

export function PasswordDialog({ onClose, forced }: { onClose: () => void; forced?: boolean }) {
  const { setUser } = useAuth();
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget); const next = String(f.get("next")), again = String(f.get("again"));
    if (next !== again) return setErr("The new passwords do not match.");
    setBusy(true); setErr("");
    const r = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: f.get("current"), next }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Could not change the password.");
    setUser(j.user); setDone(true);
    if (forced) location.reload(); // reconnect the live stream under the fully-authorised session
    else setTimeout(onClose, 1200);
  }
  return (
    <Dialog open onClose={forced ? () => {} : onClose} title={forced ? "Choose your own password" : "Change password"}>
      {forced && <p className="mb-4 text-[12px] text-muted-foreground">Your password was set by an administrator. Choose a new one to continue.</p>}
      <form onSubmit={submit} className="space-y-3">
        <Field label="Current password"><Input name="current" type="password" autoComplete="current-password" required autoFocus /></Field>
        <Field label="New password (10+ characters, letters and numbers)"><Input name="next" type="password" autoComplete="new-password" required minLength={10} /></Field>
        <Field label="Repeat new password"><Input name="again" type="password" autoComplete="new-password" required /></Field>
        {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
        {done && <p role="status" className="text-xs text-success">Password changed.</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          {!forced && <Button variant="outline" onClick={onClose}>Cancel</Button>}
          <Button type="submit" disabled={busy || done}>{busy ? "Saving…" : "Change password"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Light and dark theme switch shown in the account menu. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.getAttribute("data-theme") === "black"); }, []);
  function flip() {
    const next = !dark; setDark(next);
    const t = next ? "black" : "light";
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("surveyhub.theme", t); } catch { /* blocked */ }
  }
  return (
    <button role="switch" aria-checked={dark} aria-label="Dark mode" onClick={flip}
      className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted">
      {dark ? <Moon className="h-4 w-4 shrink-0" /> : <Sun className="h-4 w-4 shrink-0" />}
      <span>Dark mode</span>
      <span className={cn("relative ml-auto h-4 w-7 rounded-full border transition-colors", dark ? "border-primary bg-primary/30" : "border-border")}>
        <span className={cn("absolute top-0.5 h-3 w-3 rounded-full transition-all", dark ? "left-3.5 bg-primary" : "left-0.5 bg-muted-foreground")} />
      </span>
    </button>
  );
}

/** Account and theme menu in the app header. */
export function UserMenu({ placement = "below" }: { placement?: "above" | "below" }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false); const [pw, setPw] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Close the account menu on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); location.assign("/login"); }
  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account"
        className="flex h-10 w-10 min-h-10 min-w-10 shrink-0 aspect-square items-center justify-center rounded-full border border-primary/70 bg-primary/10 p-0 text-sm font-semibold uppercase text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title="Account">
        {user.name.slice(0, 1)}
      </button>
      {open && (
        <>
          <div role="menu" className={cn("absolute z-50 w-60 rounded-lg border bg-card p-1 text-foreground shadow-xl", placement === "below" ? "right-0 top-full mt-2" : "right-0 bottom-full mb-2")}>
            <div className="border-b px-3 py-2">
              <p className="truncate text-[12px] font-semibold">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <Badge tone="info" className="mt-1.5">{ROLE_LABEL[user.role]}</Badge>
            </div>
            <div role="none" className="border-b px-1 py-1"><ThemeToggle /></div>
            <button role="menuitem" onClick={() => { setOpen(false); setPw(true); }} className="flex w-full items-center gap-2 rounded px-3 py-2 text-[12px] hover:bg-muted"><KeyRound className="h-3.5 w-3.5" /> Change password</button>
            <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded px-3 py-2 text-[12px] hover:bg-muted"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
          </div>
        </>
      )}
      {pw && createPortal(<PasswordDialog onClose={() => setPw(false)} />, document.body)}
    </div>
  );
}
