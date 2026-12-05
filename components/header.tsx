"use client";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Activity, BellRing, LayoutDashboard, ListChecks, Network, ShieldCheck, WalletCards, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { UserMenu, useAuth } from "@/components/auth";
import { Button, Dialog } from "@/components/ui";
import type { Role } from "@/lib/types";

type NavItem = { href: string; label: string; icon: LucideIcon };
function navFor(role: Role): NavItem[] {
  if (role === "employee") return [{ href: "/", label: "My work", icon: ListChecks }];
  const base: NavItem[] = [{ href: "/", label: "Surveys", icon: LayoutDashboard }, { href: "/monitor", label: "Monitor", icon: Activity }];
  const management = [...base, { href: "/employees", label: "Pay", icon: WalletCards }, { href: "/panels", label: "Panels", icon: Network }];
  return role === "admin" ? [...management, { href: "/admin", label: "Admin", icon: ShieldCheck }] : management;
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
    try { setOpen(localStorage.getItem("vornqis.payment-reminder.dismissed") !== token); } catch { setOpen(true); }
  }, [token]);
  const close = () => {
    try { if (token) localStorage.setItem("vornqis.payment-reminder.dismissed", token); } catch { /* storage may be disabled */ }
    setOpen(false);
  };
  return <Dialog open={open} onClose={close} title="Payment due tomorrow">
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Pending project payments due tomorrow, {tomorrow}.</p>
      <div className="max-h-72 space-y-2 overflow-y-auto">{due.map((p) => <div key={p.id} className="flex items-center justify-between gap-4 rounded-md border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0"><p className="font-mono text-xs text-primary">{p.id}</p><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.client}</p></div>
        <span className="shrink-0 text-sm font-semibold tabular">₹{(p.paymentAmount ?? 0).toLocaleString("en-IN")}</span>
      </div>)}</div>
      <div className="flex justify-end border-t pt-3"><Button onClick={close}><BellRing className="h-4 w-4" /> Got it</Button></div>
    </div>
  </Dialog>;
}

export function TopNavigation() {
  const path = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { projects } = useStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);
  const paymentDueSoon = useMemo(() => {
    if (user.role !== "admin" && user.role !== "manager") return false;
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today);
    cutoff.setDate(cutoff.getDate() + 2);
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
    return projects.some((p) => p.paymentStatus === "Pending" && (p.paymentAmount ?? 0) > 0 && !!p.expectedPaymentDate && p.expectedPaymentDate <= cutoffKey);
  }, [now, projects, user.role]);
  return <>
    <PaymentReminder role={user.role} />
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap lg:px-10">
        <Link href="/" aria-label="VORNQIS home" className="flex shrink-0 items-center gap-2.5">
          <span className="flex h-8 w-9 items-center justify-center rounded-lg bg-primary"><Image src="/vornqis-mark.png" alt="" width={34} height={27} className="h-[27px] w-[34px] object-contain" priority /></span>
          <span className="text-sm font-bold tracking-[0.1em]">VORNQIS</span>
        </Link>
        <nav className="order-3 flex w-full min-w-0 gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:flex-1 lg:justify-center" aria-label="Main">
          {navFor(user.role).map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return <Link key={href} href={href} prefetch onMouseEnter={() => router.prefetch(href)} onFocus={() => router.prefetch(href)} aria-current={active ? "page" : undefined} aria-label={label === "Pay" && paymentDueSoon ? "Pay, payment due within two days" : undefined}
              className={cn("inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors", active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              <span className="relative inline-flex">
                <Icon className="h-4 w-4" />
                {label === "Pay" && paymentDueSoon && <span aria-label="Payment due within two days" title="Payment due within two days" className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-card bg-destructive" />}
              </span><span>{label}</span>
            </Link>;
          })}
        </nav>
        <div className="ml-auto lg:order-3"><UserMenu placement="below" /></div>
      </div>
    </header>
  </>;
}
