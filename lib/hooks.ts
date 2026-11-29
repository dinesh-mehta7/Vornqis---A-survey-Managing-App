"use client";
import { useEffect, useState } from "react";

/** Current time in ms, refreshed every `every` ms. Drives "12s ago" labels and running timers. */
export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
