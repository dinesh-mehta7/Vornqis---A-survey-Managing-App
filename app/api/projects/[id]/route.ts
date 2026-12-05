import { safeDecode } from "@/lib/links";
import { guard, json } from "@/lib/server/auth";
import { after } from "next/server";
import { deleteProject } from "@/lib/server/db";
import { audit, dropProjectAccess } from "@/lib/server/users";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard(req, "project.delete"); if (g.res) return g.res;
  const id = safeDecode((await ctx.params).id);
  await Promise.all([deleteProject(id), dropProjectAccess(id)]);
  after(() => audit(g.user.email, "project.delete", id).catch((error) => console.error("[surveyhub] project delete audit failed", error)));
  return json({ ok: true });
}
