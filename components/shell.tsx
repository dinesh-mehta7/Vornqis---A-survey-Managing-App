"use client";
import { ReactNode, useEffect, useState } from "react";
import { AuthProvider } from "@/components/auth";
import { MobileMenuButton, Sidebar } from "@/components/header";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { User } from "@/lib/types";

export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);        // mobile drawer
  const [folded, setFolded] = useState(false);    // desktop rail
  useEffect(() => { try { setFolded(localStorage.getItem("surveyhub.sidebar") === "folded"); } catch { /* blocked */ } }, []);
  const toggleFold = () => setFolded((f) => { const n = !f; try { localStorage.setItem("surveyhub.sidebar", n ? "folded" : "open"); } catch { /* blocked */ } return n; });
  return (
    <AuthProvider initial={user}>
      <Sidebar open={open} onClose={() => setOpen(false)} folded={folded} onToggleFold={toggleFold} />
      <div className={cn("min-w-0 transition-[padding] duration-200", folded ? "lg:pl-14" : "lg:pl-56")}>
        <MobileMenuButton onClick={() => setOpen(true)} />
        <main key={pathname} className="route-enter mx-auto min-w-0 w-full max-w-[1440px] overflow-x-hidden px-4 pb-6 pt-14 sm:px-6 lg:px-8 lg:pt-6">{children}</main>
      </div>
    </AuthProvider>
  );
}
