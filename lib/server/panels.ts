// Panel companies: reads, a small cache, and the one function that turns "outcome + respondent" into the panel's URL.
// No imports from db.ts, so db.ts can use this without a circle. Changes (create / edit / delete) are in panel-admin.ts.
import prisma from "./prisma";
import { PANEL_URL_FIELD, panelOutcomeRedirect, type OutcomeKey, type PanelUrls } from "../links";
import type { Panel } from "../types";

export interface PanelRow {
  id: string; name: string; slug: string; active: boolean; idParam: string;
  completeUrl: string; terminateUrl: string; overquotaUrl: string; securityUrl: string; singleUrl: string; statusParam: string;
}

// The end redirect must answer fast and survive a slow database, like the entry link does: 10 s cache, and the last
// known copy keeps being served if the database cannot be reached.
const cache = new Map<string, { at: number; p: PanelRow | null }>();
export const forgetPanels = () => cache.clear();

async function cached(key: string, load: () => Promise<PanelRow | null>): Promise<PanelRow | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.p;
  try {
    const p = await load();
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), p });
    return p;
  } catch (e) {
    if (hit) return hit.p;
    throw e;
  }
}

export const panelById = (id: string | null | undefined) => (id ? cached(`id:${id}`, () => prisma.panel.findUnique({ where: { id } })) : Promise.resolve(null));
export const panelBySlug = (slug: string | null | undefined) => {
  const s = (slug ?? "").trim().toLowerCase();
  return s ? cached(`slug:${s}`, () => prisma.panel.findUnique({ where: { slug: s } })) : Promise.resolve(null);
};

/** Stored overrides are JSON; keep only the four known keys with string values. */
export function cleanOverrides(raw: unknown): PanelUrls | null {
  if (!raw || typeof raw !== "object") return null;
  const out: PanelUrls = {};
  for (const k of Object.keys(PANEL_URL_FIELD) as OutcomeKey[]) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length ? out : null;
}

/** The URL to send this respondent to, or null when the panel has no usable URL for this outcome
 *  (the caller then shows the neutral thank-you page, so nobody ever lands on an error). */
export function resolvePanelRedirect(panel: PanelRow | null, overrides: unknown, outcome: OutcomeKey, rid: string): string | null {
  if (!panel) return null;
  return panelOutcomeRedirect(panel, outcome, rid, cleanOverrides(overrides));
}

export async function listPanels(): Promise<Panel[]> {
  const rows = await prisma.panel.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { projects: true } } } });
  return rows.map((p) => ({
    id: p.id, name: p.name, slug: p.slug, completeUrl: p.completeUrl, terminateUrl: p.terminateUrl,
    overquotaUrl: p.overquotaUrl, securityUrl: p.securityUrl, singleUrl: p.singleUrl, statusParam: p.statusParam, idParam: p.idParam, active: p.active, projectCount: p._count.projects,
  }));
}
