"use client";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Activity, BellRing, LayoutDashboard, ListChecks, Menu, Network, PanelLeftClose, PanelLeftOpen, ShieldCheck, WalletCards, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { UserMenu, useAuth } from "@/components/auth";
import { Button, Dialog } from "@/components/ui";
import type { Role } from "@/lib/types";

type NavItem = { href: string; label: string; icon: LucideIcon };
/** Main items by role. Administrator follows Panels for admin users. */
function navFor(role: Role): NavItem[] {
  if (role === "employee") return [{ href: "/", label: "My surveys", icon: ListChecks }];
  const base: NavItem[] = [{ href: "/", label: "Dashboard", icon: LayoutDashboard }, { href: "/monitor", label: "Live monitor", icon: Activity }];
  if (role === "client") return base;
  const management = [...base, { href: "/employees", label: "Money Track", icon: WalletCards }, { href: "/panels", label: "Panels", icon: Network }];
  return role === "admin" ? [...management, { href: "/admin", label: "Administrator", icon: ShieldCheck }] : management;
}

function PaymentReminder({ role }: { role: Role }) {
  const { projects } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);
  const tomorrow = useMemo(() => {
    const d = new Date(now); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, [now]);
  const due = useMemo(() => role === "admin" || role === "manager" ? projects.filter((p) => p.paymentStatus === "Pending" && p.expectedPaymentDate === tomorrow) : [], [projects, role, tomorrow]);
  const token = due.length ? `${tomorrow}:${due.map((p) => p.id).sort().join(",")}` : "";
  useEffect(() => {
    if (!token) { setOpen(false); return; }
    try { setOpen(localStorage.getItem("vornqis.payment-reminder.dismissed") !== token); }
    catch { setOpen(true); }
  }, [token]);
  const close = () => {
    try { if (token) localStorage.setItem("vornqis.payment-reminder.dismissed", token); } catch { /* storage may be disabled */ }
    setOpen(false);
  };
  return <Dialog open={open} onClose={close} title="Payment due tomorrow">
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">These pending project payments are expected tomorrow, {tomorrow}.</p>
      <div className="max-h-72 space-y-2 overflow-y-auto">{due.map((p) => <div key={p.id} className="flex items-center justify-between gap-4 rounded border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0"><p className="font-mono text-xs text-primary">{p.id}</p><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.client}</p></div>
        <span className="shrink-0 text-sm font-semibold tabular">₹{(p.paymentAmount ?? 0).toLocaleString("en-IN")}</span>
      </div>)}</div>
      <div className="flex justify-end border-t pt-3"><Button onClick={close}><BellRing className="h-4 w-4" /> Got it</Button></div>
    </div>
  </Dialog>;
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} aria-label="Open menu" className="fixed left-3 top-3 z-30 rounded border bg-card p-2 shadow-sm hover:bg-muted lg:hidden"><Menu className="h-4 w-4" /></button>;
}

export function Sidebar({ open, onClose, folded, onToggleFold }: { open: boolean; onClose: () => void; folded: boolean; onToggleFold: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const [warmedRoutes, setWarmedRoutes] = useState<Set<string>>(() => new Set());
  const { connected } = useStore();
  const { user } = useAuth();
  // Folded rail (desktop only): icons alone. No labels, no tooltips, no status text, so it gives nothing away at a glance.
  const rail = folded;
  const warmRoute = (href: string) => {
    setWarmedRoutes((current) => current.has(href) ? current : new Set(current).add(href));
    router.prefetch(href);
  };
  const item = (n: NavItem) => {
    const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
    const Icon = n.icon;
    return (
      // Keep routes cold until the user shows intent, then prefetch the full route (including dynamic pages).
      <Link key={n.href} href={n.href} prefetch={warmedRoutes.has(n.href)} onClick={onClose} aria-current={active ? "page" : undefined} aria-label={n.label}
        onMouseEnter={() => warmRoute(n.href)} onFocus={() => warmRoute(n.href)} onTouchStart={() => warmRoute(n.href)}
        className={cn("relative flex items-center gap-2.5 rounded px-3 py-2 text-[12.5px] font-medium transition-colors", rail && "lg:justify-center lg:px-0",
          active ? "bg-chrome-foreground/10 text-chrome-foreground" : "text-chrome-muted hover:bg-chrome-foreground/5 hover:text-chrome-foreground")}>
        {active && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-gold" />}
        <Icon className={cn("h-4 w-4 shrink-0", active && "text-gold")} />
        <span className={cn(rail && "lg:hidden")}>{n.label}</span>
      </Link>
    );
  };
  return (
    <>
      <PaymentReminder role={user.role} />
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={onClose} />}
      <aside className={cn("fixed inset-y-0 left-0 z-50 flex w-56 flex-col border-r border-chrome-border bg-chrome text-chrome-foreground transition-[transform,width] duration-200 lg:translate-x-0", rail && "lg:w-14 lg:border-r-0", open ? "translate-x-0" : "-translate-x-full")}>
        {rail && <button onClick={onToggleFold} aria-label="Expand sidebar" aria-expanded={false} title="Expand sidebar"
          className="hidden h-14 w-full shrink-0 items-center justify-center text-chrome-muted hover:bg-chrome-foreground/5 hover:text-chrome-foreground lg:flex">
          <PanelLeftOpen className="h-4 w-4" />
        </button>}
        <div className={cn("flex min-h-0 flex-1 flex-col", rail && "lg:hidden")}>
          <div className="flex h-14 items-center justify-between px-5">
            <Link href="/" onClick={onClose} aria-label="VORNQIS home" className="flex items-center gap-2.5">
              <span className="flex h-8 w-9 shrink-0 items-center justify-center rounded-[4px] bg-[#001b43]">
                <Image src="/vornqis-mark.png" alt="" width={34} height={27} className="h-[27px] w-[34px] object-contain" priority />
              </span>
              <span className="text-[15px] font-semibold tracking-[0.12em]">VORNQIS</span>
            </Link>
            <span aria-label={connected ? "Live updates connected" : "Reconnecting"} title={connected ? "Live updates connected" : "Reconnecting"}
              className={cn("ml-auto mr-2 h-2 w-2 shrink-0 rounded-full", connected ? "live-dot bg-st-complete" : "bg-st-dropped")} />
            <button onClick={onToggleFold} aria-label="Fold sidebar" aria-expanded={true} title="Fold sidebar"
              className="hidden h-7 w-6 shrink-0 items-center justify-center rounded text-chrome-muted hover:bg-chrome-foreground/5 hover:text-chrome-foreground lg:flex">
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button onClick={onClose} aria-label="Close menu" className="rounded p-1 text-chrome-muted hover:text-chrome-foreground lg:hidden"><X className="h-4 w-4" /></button>
          </div>
          <div className="mx-5 h-px bg-gradient-to-r from-gold/60 via-gold/20 to-transparent" />
          <nav className="flex-1 space-y-0.5 px-3 py-4" aria-label="Main">{navFor(user.role).map(item)}</nav>
          <div className="space-y-0.5 border-t border-chrome-border px-3 py-3">
            <UserMenu />
          </div>
        </div>
      </aside>
    </>
  );
}
