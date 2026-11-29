import { guard, json } from "@/lib/server/auth";
import { prisma } from "@/lib/server/prisma";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Admin and project manager: every employee account with a tally of the surveys they took. */
export async function GET(req: Request) {
  const g = await guard(req, ["admin", "manager"]); if (g.res) return g.res;
  const users = await prisma.user.findMany({
    where: { role: "employee" },
    select: { id: true, name: true, email: true, active: true, lastLoginAt: true, attempts: { select: { pid: true, status: true, loi: true, endedAt: true, openedAt: true, invitedAt: true } } },
    orderBy: { name: "asc" },
  });
  const employees = users.map((u) => {
    const n = (s: string) => u.attempts.filter((a) => a.status === s).length;
    const last = u.attempts.map((a) => a.endedAt ?? a.openedAt ?? a.invitedAt).filter(Boolean).sort().pop() ?? null;
    const done = u.attempts.filter((a) => a.status === "completed" && a.loi);
    return {
      id: u.id, name: u.name, email: u.email, active: u.active, lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      attempts: u.attempts.length, inProgress: n("started"), completed: n("completed"),
      notCompleted: n("terminated") + n("overquota") + n("security") + n("dropped"),
      avgLoi: done.length ? done.reduce((t, a) => t + (a.loi ?? 0), 0) / done.length : 0,
      lastAt: last ? new Date(last).toISOString() : null,
    };
  });
  return json({ ok: true, employees });
}
