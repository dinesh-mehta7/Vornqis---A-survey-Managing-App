// Create, edit and delete panel companies. A panel's redirect URLs are saved once here and reused by every project
// that points at it; a new panel is only needed for a new company, and a URL only changes when the panel changes it.
import { Prisma } from "@prisma/client";
import { notify, forgetProjects } from "./db";
import { forgetPanels } from "./panels";
import { audit } from "./users";
import prisma from "./prisma";
import { PANEL_OUTCOMES, validPanelUrl } from "../links";

type Ok<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

interface PanelInput { id?: unknown; name?: unknown; completeUrl?: unknown; terminateUrl?: unknown; overquotaUrl?: unknown; securityUrl?: unknown; singleUrl?: unknown; statusParam?: unknown; idParam?: unknown; active?: unknown }

function parse(input: PanelInput): Ok<{ data: { name: string; completeUrl: string; terminateUrl: string; overquotaUrl: string; securityUrl: string; singleUrl: string; statusParam: string; idParam: string; active: boolean } }> {
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return fail("Enter the panel company name (2 to 80 characters).");
  const idParam = String(input.idParam ?? "").trim() || "pid";
  if (!/^[A-Za-z_][\w-]{0,31}$/.test(idParam)) return fail("The ID parameter may use letters, numbers, dash and underscore only.");
  const statusParam = String(input.statusParam ?? "").trim() || "status";
  if (!/^[A-Za-z_][\w-]{0,31}$/.test(statusParam)) return fail("The status parameter may use letters, numbers, dash and underscore only.");
  const singleUrl = String(input.singleUrl ?? "").trim();
  if (singleUrl && !validPanelUrl(singleUrl)) return fail("The panel redirect URL must be a full http(s) address without a username or password.");
  const urls: Record<string, string> = {};
  for (const o of PANEL_OUTCOMES) {
    const v = String(input[o.field] ?? "").trim();
    // With one single URL the separate Complete / Terminate / Quota Full URLs are optional; without it all three are needed.
    if (!v && o.required && !singleUrl) return fail(`Enter the panel's redirect URL (or its ${o.label}).`);
    if (v && !validPanelUrl(v)) return fail(`${o.label} must be a full http(s) address without a username or password.`);
    urls[o.field] = v;
  }
  return { ok: true, data: { name, idParam, statusParam, singleUrl, active: input.active !== false, completeUrl: urls.completeUrl, terminateUrl: urls.terminateUrl, overquotaUrl: urls.overquotaUrl, securityUrl: urls.securityUrl } };
}

export async function savePanel(actor: string, input: PanelInput): Promise<Ok<{ id: string; created: boolean }>> {
  const p = parse(input); if (!p.ok) return p;
  const id = typeof input.id === "string" && input.id ? input.id : null;
  try {
    if (id) {
      const cur = await prisma.panel.findUnique({ where: { id } });
      if (!cur) return fail("Panel not found.");
      // The slug is part of links already given to the panel, so it never changes when the name is edited.
      await prisma.panel.update({ where: { id }, data: p.data });
      await audit(actor, "panel.update", `${p.data.name}`);
    } else {
      const base = slugify(p.data.name) || "panel";
      let slug = base;
      for (let i = 2; await prisma.panel.findUnique({ where: { slug } }); i++) slug = `${base.slice(0, 36)}-${i}`;
      const made = await prisma.panel.create({ data: { ...p.data, slug } });
      await audit(actor, "panel.create", p.data.name);
      forgetPanels(); forgetProjects(); notify();
      return { ok: true, id: made.id, created: true };
    }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("A panel with this name already exists. Edit that one instead of adding it again.");
    throw e;
  }
  forgetPanels(); forgetProjects(); notify();
  return { ok: true, id: id!, created: false };
}

export async function deletePanel(actor: string, id: string): Promise<Ok> {
  const cur = await prisma.panel.findUnique({ where: { id }, include: { _count: { select: { projects: true } } } });
  if (!cur) return fail("Panel not found.");
  // Deleting would silently stop returning that panel's respondents. Make the admin move the projects first.
  if (cur._count.projects > 0) return fail(`${cur._count.projects} project(s) still use ${cur.name}. Move them to another panel first.`);
  await prisma.panel.delete({ where: { id } });
  await audit(actor, "panel.delete", cur.name);
  forgetPanels(); forgetProjects(); notify();
  return { ok: true };
}
