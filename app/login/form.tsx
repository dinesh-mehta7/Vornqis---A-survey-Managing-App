"use client";
import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";

export function LoginForm() {
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const f = new FormData(e.currentTarget);
    try {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: f.get("email"), password: f.get("password") }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Could not sign in."); setBusy(false); return; }
      location.assign("/");
    } catch { setErr("Cannot reach the server."); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required autoFocus className="h-[50px] rounded-[9px] bg-muted/40 px-3 text-[13px]" /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required className="h-[50px] rounded-[9px] bg-muted/40 px-3 text-[13px]" /></Field>
      {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
      <Button type="submit" disabled={busy} className="mt-2 h-[50px] w-full rounded-[9px] text-[13px]">{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
