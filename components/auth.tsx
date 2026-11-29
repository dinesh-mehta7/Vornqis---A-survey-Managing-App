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

/** Light ⇄ Black switch. `compact` shows only the icon (folded sidebar). */
export function ThemeToggle({ compact, surface = "sidebar" }: { compact?: boolean; surface?: "sidebar" | "menu" }) {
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
      className={cn("flex w-full items-center gap-2.5 rounded px-3 py-2 text-[12.5px] font-medium transition-colors", surface === "menu" ? "text-foreground hover:bg-muted" : "text-chrome-muted hover:bg-chrome-foreground/5 hover:text-chrome-foreground", compact && "justify-center px-0")}>
      {dark ? <Moon className="h-4 w-4 shrink-0" /> : <Sun className="h-4 w-4 shrink-0" />}
      {!compact && <>
        <span>Dark mode</span>
        <span className={cn("relative ml-auto h-4 w-7 rounded-full border transition-colors", dark ? "border-gold bg-gold/30" : surface === "menu" ? "border-border" : "border-chrome-muted/50")}>
          <span className={cn("absolute top-0.5 h-3 w-3 rounded-full transition-all", dark ? "left-3.5 bg-gold" : surface === "menu" ? "left-0.5 bg-muted-foreground" : "left-0.5 bg-chrome-muted")} />
        </span>
      </>}
    </button>
  );
}

/** Account popup that lives at the bottom of the sidebar and opens upward (beside the rail when folded). */
export function UserMenu({ compact }: { compact?: boolean }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false); const [pw, setPw] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Close on outside click or Escape. (No full-screen overlay: the sidebar is transformed, which would trap a fixed overlay inside it.)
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
        className={cn("flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-chrome-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", compact && "justify-center px-0")}>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gold/70 text-[10px] font-semibold uppercase text-gold">{user.name.slice(0, 1)}</span>
        {!compact && <span className="min-w-0"><span className="block truncate font-medium">{user.name}</span><span className="block truncate text-xs text-chrome-muted">{ROLE_LABEL[user.role]}</span></span>}
      </button>
      {open && (
        <>
          <div role="menu" className={cn("absolute z-50 w-60 rounded-lg border bg-card p-1 text-foreground shadow-xl", compact ? "bottom-0 left-full ml-2" : "bottom-full left-0 mb-2")}>
            <div className="border-b px-3 py-2">
              <p className="truncate text-[12px] font-semibold">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <Badge tone="info" className="mt-1.5">{ROLE_LABEL[user.role]}</Badge>
            </div>
            <div role="none" className="border-b px-1 py-1"><ThemeToggle surface="menu" /></div>
            <button role="menuitem" onClick={() => { setOpen(false); setPw(true); }} className="flex w-full items-center gap-2 rounded px-3 py-2 text-[12px] hover:bg-muted"><KeyRound className="h-3.5 w-3.5" /> Change password</button>
            <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded px-3 py-2 text-[12px] hover:bg-muted"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
          </div>
        </>
      )}
      {pw && createPortal(<PasswordDialog onClose={() => setPw(false)} />, document.body)}
    </div>
  );
}
