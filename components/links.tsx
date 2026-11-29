"use client";
// Shared link UI: copy button, a copyable URL row, the base-URL field and the four outcome redirect URLs.
// Every URL shown here comes from lib/links.ts, so the dashboard, the company screen and the CSV always agree.
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { DISPOSITIONS } from "@/lib/metrics";
import { cleanBase, LOI_MIN, OUTCOMES, outcomeUrls, RESP_ID } from "@/lib/links";
import { cn } from "@/lib/utils";

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
  }
  return <Button size="sm" variant="outline" onClick={copy}>{done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{done ? "Copied" : "Copy"}</Button>;
}

type Tone = { text: string; soft: string; dot: string };
export const UrlRow = ({ label, url, tone }: { label: string; url: string; tone?: Tone }) => (
  <div className={cn("rounded-lg border p-3", tone?.soft)}>
    <div className="mb-1.5 flex items-center justify-between">
      <span className={cn("flex items-center gap-2 text-xs font-semibold", tone?.text)}>{tone && <span className={cn("h-2 w-2 rounded-sm", tone.dot)} />}{label}</span>
      <CopyButton text={url} />
    </div>
    <input readOnly value={url} aria-label={`${label} URL`} onFocus={(e) => e.currentTarget.select()} className="w-full rounded border bg-card px-2.5 py-1.5 font-mono text-[10.5px]" />
  </div>
);

export const Code = ({ children }: { children: React.ReactNode }) => <code className="rounded bg-muted px-1">{children}</code>;

/** The public address of this system, found automatically: APP_URL from the server if set, otherwise the address in the browser bar.
 *  A value typed into the base-URL box is remembered and wins, so a person can still override it. */
const BASE_KEY = "surveyhub.baseUrl";
export function useBaseUrl() {
  const [raw, setRaw] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let mine = ""; try { mine = localStorage.getItem(BASE_KEY) ?? ""; } catch { /* blocked */ }
    if (mine) { setRaw(mine); setSaved(true); return; }
    setRaw(window.location.origin);
    fetch("/api/config", { cache: "no-store" }).then((r) => r.json()).then((c: { appUrl?: string }) => { if (c.appUrl) setRaw(c.appUrl); }).catch(() => { /* keep the browser address */ });
  }, []);
  function set(v: string) {
    setRaw(v);
    try { cleanBase(v) && cleanBase(v) !== window.location.origin ? (localStorage.setItem(BASE_KEY, v), setSaved(true)) : localStorage.removeItem(BASE_KEY); } catch { /* blocked */ }
  }
  const base = cleanBase(raw);
  return { raw, base, set, invalid: raw.trim() !== "" && !base, saved };
}

export function BaseUrlField({ state, label = "Public base URL of this system" }: { state: ReturnType<typeof useBaseUrl>; label?: string }) {
  return (
    <Field label={label} error={state.invalid ? "Enter a full http(s) address" : undefined}>
      <Input value={state.raw} onChange={(e) => state.set(e.target.value)} placeholder="https://surveys.yourcompany.com" inputMode="url" />
    </Field>
  );
}

/** The four end-of-survey redirect URLs a company sets on its survey platform. */
export function OutcomeUrls({ pid, base }: { pid: string; base: string }) {
  if (!base) return <p className="text-xs text-muted-foreground">Enter a valid base URL to see the redirect URLs.</p>;
  const urls = outcomeUrls(base, pid);
  return (
    <div className="space-y-2.5">
      {OUTCOMES.map((o) => <UrlRow key={o.key} label={`${o.label} · ${o.note}`} url={urls[o.key]} tone={DISPOSITIONS.find((d) => d.param === o.key)} />)}
    </div>
  );
}

export const PlaceholderHelp = () => (
  <>Replace <Code>{RESP_ID}</Code> with your platform&apos;s own respondent-ID variable; the optional <Code>{LOI_MIN}</Code> is the interview length in minutes (values over 120 are read as seconds).</>
);
