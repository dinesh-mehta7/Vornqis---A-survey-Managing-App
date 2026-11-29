// Stub — file persistence is replaced by PostgreSQL.
// This file is kept for compatibility; nothing uses it at runtime.
export const DATA_DIR = process.env.DATA_DIR || ".data"; // legacy, unused

export function readJson<T>(_name: string): T | null { return null; }
export function writeJson(_name: string, _data: unknown) { /* no-op: Prisma handles persistence */ }
export function onShutdown(_fn: () => void) { /* no-op: Prisma handles cleanup */ }
export async function backupNow(): Promise<{ ok: boolean; dir?: string; error?: string }> {
  return { ok: true, dir: "postgres" };
}
