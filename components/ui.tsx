"use client";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Notice } from "@/lib/types";

// ── Buttons & fields ──
const btn = {
  base: "ui-button inline-flex items-center justify-center gap-1.5 rounded text-[12px] font-medium transition-all duration-200 ease-out hover:-translate-y-px hover:shadow-sm active:translate-y-0 active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none",
  variant: {
    primary: "bg-primary text-primary-foreground hover:bg-primary/90",
    outline: "border bg-card hover:bg-muted",
    ghost: "hover:bg-muted",
    danger: "bg-destructive text-white hover:bg-destructive/90",
  },
  size: { md: "h-8 px-3", sm: "h-7 px-2.5 text-xs", icon: "h-8 w-8" },
};
/** `warm` starts loading whatever the button opens (code, route, data) the moment the pointer enters, focuses or touches it, so the click feels instant. Runs once. */
export function Button({ variant = "primary", size = "md", type = "button", className, warm, onPointerEnter, onFocus, onTouchStart, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof btn.variant; size?: keyof typeof btn.size; warm?: () => void }) {
  const fired = useRef(false);
  const go = () => { if (warm && !fired.current) { fired.current = true; try { warm(); } catch { /* preload is best effort */ } } };
  return <button type={type} className={cn(btn.base, btn.variant[variant], btn.size[size], className)}
    onPointerEnter={(e) => { go(); onPointerEnter?.(e); }} onFocus={(e) => { go(); onFocus?.(e); }} onTouchStart={(e) => { go(); onTouchStart?.(e); }} {...p} />;
}

const field = "ui-field w-full rounded border bg-card px-2.5 text-[12px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => {
  const hasControlledValue = Object.prototype.hasOwnProperty.call(p, "value");
  return <input className={cn(field, "h-8", className)} {...p} {...(hasControlledValue ? { value: p.value ?? "" } : {})} />;
};
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(field, "h-8", className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(field, "min-h-[72px] py-2", className)} {...p} />;

const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateLabel = (s: string) => s ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${s}T00:00:00`)) : "Choose date";

function CalendarMonth({ month, from, to, min, max, onPick }: { month: Date; from: string; to: string; min?: string; max?: string; onPick: (date: string) => void }) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = (first.getDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - start + 1));
  const today = dateKey(new Date());
  const startDate = from ? new Date(`${from}T00:00:00`) : null;
  const endDate = to ? new Date(`${to}T00:00:00`) : null;
  return <div className="min-w-0">
    <div className="grid grid-cols-7 text-center text-[10px] font-medium text-muted-foreground">{"MTWTFSS".split("").map((d, i) => <span key={i} className="py-1">{d}</span>)}</div>
    <div className="grid grid-cols-7 gap-y-1">
      {days.map((d) => {
        const key = dateKey(d); const selected = key === from || key === to;
        const inRange = !!(startDate && endDate && d >= startDate && d <= endDate);
        const disabled = (!!min && key < min) || (!!max && key > max);
        return <button key={key} type="button" disabled={disabled} onClick={() => onPick(key)} aria-pressed={selected}
          className={cn("mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[11px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-25", d.getMonth() !== month.getMonth() && "text-muted-foreground/40", inRange && !selected && "bg-primary/10", selected && "bg-primary font-semibold text-primary-foreground hover:bg-primary", key === today && !selected && "ring-1 ring-primary/50")}>
          {d.getDate()}
        </button>;
      })}
    </div>
  </div>;
}

/** Compact custom date picker that closes as soon as its date is chosen. */
export function DatePicker({ label, value, min, max, onChange }: { label: string; value: string; min?: string; max?: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => { const d = value ? new Date(`${value}T00:00:00`) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const pick = (date: string) => { onChange(date); setOpen(false); };
  function placePopup() {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(280, window.innerWidth - 32);
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    const above = rect.top - 12;
    const below = window.innerHeight - rect.bottom - 12;
    const preferAbove = above >= Math.min(360, below);
    setPosition(preferAbove
      ? { left, bottom: window.innerHeight - rect.top + 8, maxHeight: above }
      : { left, top: rect.bottom + 8, maxHeight: below });
  }
  useEffect(() => {
    if (!open) return;
    placePopup();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!anchorRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const reposition = () => placePopup();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keydown);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keydown);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);
  return <div className="relative min-w-0">
    <button ref={anchorRef} type="button" aria-expanded={open} onClick={() => { if (!open && value) { const d = new Date(`${value}T00:00:00`); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); } setOpen((v) => !v); }} className="flex min-h-12 w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0"><span className="block text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span><span className="text-xs font-medium">{dateLabel(value)}</span></span>
    </button>
    {open && position && createPortal(<div ref={popupRef} style={{ position: "fixed", left: position.left, top: position.top, bottom: position.bottom, width: "min(280px, calc(100vw - 32px))", maxHeight: position.maxHeight }} className="z-[100] overflow-y-auto rounded-xl border bg-card p-3 shadow-2xl">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><ChevronLeft className="h-4 w-4" /></button>
        <span className="text-xs font-semibold">{new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(month)}</span>
        <button type="button" aria-label="Next month" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <CalendarMonth month={month} from={value} to={value} min={min} max={max} onPick={pick} />
      <div className="mt-2 border-t pt-2 text-right"><button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-muted-foreground hover:text-foreground">Close</button></div>
    </div>, document.body)}
  </div>;
}

export function Label({ children, error }: { children: ReactNode; error?: string }) {
  return <span className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground"><span>{children}</span>{error && <span className="font-normal text-destructive">{error}</span>}</span>;
}
/** Label + control wrapped together so clicking the label focuses the control. */
export const Field = ({ label, error, className, children }: { label: ReactNode; error?: string; className?: string; children: ReactNode }) =>
  <label className={cn("block", className)}><Label error={error}>{label}</Label>{children}</label>;

// ── Display ──
const tones = {
  neutral: "bg-muted text-muted-foreground", success: "bg-success/15 text-success", warning: "bg-warning/15 text-warning",
  danger: "bg-destructive/15 text-destructive", info: "bg-primary/15 text-primary",
};
export const Badge = ({ tone = "neutral", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) =>
  <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;

const STATUS: Record<string, [keyof typeof tones, string]> = {
  Awarded: ["info", "Awarded"], Live: ["success", "Live"], Paused: ["warning", "Paused"], Closed: ["neutral", "Closed"],
  DRAFT: ["neutral", "Draft"], PUBLISHED: ["success", "Published"], CLOSED: ["neutral", "Closed"],
};
export function StatusBadge({ status }: { status: string }) {
  const [tone, label] = STATUS[status] ?? ["neutral", status];
  return <Badge tone={tone}>{label}</Badge>;
}

export const Card = ({ className, children }: { className?: string; children: ReactNode }) =>
  <div className={cn("ui-card rounded-lg border bg-card", className)}>{children}</div>;
export const CardHeader = ({ title, hint, action }: { title: ReactNode; hint?: string; action?: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
    <div><h2 className="text-[12px] font-semibold">{title}</h2>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
    {action}
  </div>
);
export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-lg font-semibold tracking-tight">{title}</h1>{subtitle && <p className="text-[12px] text-muted-foreground">{subtitle}</p>}</div>
    <div className="flex flex-wrap items-center gap-2">{actions}</div>
  </div>
);
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("ui-skeleton rounded bg-muted", className)} />;

export function EmptyState({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="rounded border bg-muted p-3 text-muted-foreground">{icon}</div>
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-[12px] text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded border bg-muted p-0.5 text-xs font-medium">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded-[3px] px-2.5 py-1 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", value === o.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Overlays ──
let activeDialogLocks = 0;
let previousBodyOverflow = "";

export function Dialog({ open, onClose, title, children, wide, screenFilling }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; screenFilling?: boolean }) {
  useEffect(() => {
    if (!open) return;
    if (activeDialogLocks === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeDialogLocks += 1;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => {
      window.removeEventListener("keydown", h);
      activeDialogLocks = Math.max(0, activeDialogLocks - 1);
      if (activeDialogLocks === 0) {
        document.body.style.overflow = previousBodyOverflow;
        previousBodyOverflow = "";
      }
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal((
    <div className="ui-overlay fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className={cn("ui-dialog-panel relative max-h-[90vh] w-full overflow-y-auto rounded-lg border bg-card shadow-2xl", screenFilling ? "flex h-[82vh] max-w-[92vw] flex-col overflow-hidden" : wide ? "max-w-2xl" : "max-w-lg")}>
        <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between border-b bg-card px-5 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className={cn("p-5", screenFilling && "min-h-0 flex-1 overflow-auto")}>{children}</div>
      </div>
    </div>
  ), document.body);
}

const toastIcon = { success: <CheckCircle2 className="h-4 w-4 text-success" />, warning: <AlertTriangle className="h-4 w-4 text-warning" />, danger: <XCircle className="h-4 w-4 text-destructive" /> };
const toastBar = { success: "border-l-success", warning: "border-l-warning", danger: "border-l-destructive" };
export function Toast({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [notice, onClose]);
  if (!notice) return null;
  return (
    <div role="status" className={cn("ui-toast fixed right-4 top-16 z-50 flex max-w-sm items-start gap-3 rounded-lg border border-l-4 bg-card px-4 py-3 shadow-xl", toastBar[notice.tone])}>
      <span className="mt-0.5">{toastIcon[notice.tone]}</span>
      <div className="flex-1 text-xs"><p className="text-[12px] font-semibold">{notice.title}</p><p className="mt-0.5 text-muted-foreground">{notice.body}</p></div>
      <button onClick={onClose} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}
