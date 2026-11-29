import { guard, json } from "@/lib/server/auth";
import { clearEvents, purgeTestData, snapshotFor } from "@/lib/server/db";
import { backupNow } from "@/lib/server/persist";
import { audit } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "maintenance"); if (g.res) return g.res;
  const b = await req.json().catch(() => ({}));
  if (b.action === "clear-events") {
    await clearEvents();
    await audit(g.user.email, "maintenance", "Activity feed cleared");
    return json({ ok: true, snapshot: await snapshotFor(g.user) });
  }
  if (b.action === "purge-test") {
    const n = await purgeTestData();
    await audit(g.user.email, "maintenance", `Removed ${n} test respondents`);
    return json({ ok: true, removed: n, snapshot: await snapshotFor(g.user) });
  }
  if (b.action === "backup") {
    const r = await backupNow();
    await audit(g.user.email, "maintenance", r.ok ? "Backup created" : `Backup failed: ${r.error}`);
    return json(r, r.ok ? 200 : 500);
  }
  return json({ ok: false, error: "Unknown action." }, 400);
}
