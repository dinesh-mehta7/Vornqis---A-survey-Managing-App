// Runs work after the HTTP response has been sent (Next's after()), falling back to a plain detached promise.
import { after } from "next/server";

export function later(fn: () => Promise<unknown>) {
  try { after(fn); } catch { void fn().catch(() => {}); }
}
