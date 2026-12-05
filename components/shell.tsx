"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import { AuthProvider } from "@/components/auth";
import { TopNavigation } from "@/components/header";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";

export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const pathname = usePathname();
  const { snapshot } = useStore();
  const lastPath = useRef(pathname);
  const [routeLoading, setRouteLoading] = useState(false);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setRouteLoading(true);
    const timer = window.setTimeout(() => setRouteLoading(false), 1100);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  const loading = !snapshot || routeLoading;
  return (
    <AuthProvider initial={user}>
      {loading && <div className="loading-line" role="progressbar" aria-label="Loading" />}
      <TopNavigation />
      <main key={pathname} className="route-enter mx-auto min-w-0 w-full max-w-[1600px] overflow-x-hidden px-4 pb-8 pt-6 sm:px-6 lg:px-10 lg:pt-8">{children}</main>
    </AuthProvider>
  );
}
