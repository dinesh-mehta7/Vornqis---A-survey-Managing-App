// One permission table, shared by the server (which enforces it) and the UI (which hides what you cannot do).
import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = { admin: "Administrator", manager: "Project manager", client: "Company (client)", employee: "Employee" };
export const ROLE_HINT: Record<Role, string> = {
  admin: "Everything: creates surveys, hands out redirect URLs, saves company links, plus users, audit log and maintenance.",
  manager: "Creates surveys, hands out redirect URLs, saves company links, edits projects, test traffic. Cannot delete projects or manage users.",
  client: "The company. Read-only: sees live results for its own surveys only (assign them in Admin → Users).",
  employee: "Link user. Sees active surveys on a personal dashboard, takes them, and sees each outcome update automatically.",
};

export type Action = "project.write" | "project.delete" | "links" | "simulate" | "users" | "audit" | "maintenance"
  | "survey.create" | "survey.take" | "panel.write" | "panel.delete";
const MATRIX: Record<Action, Role[]> = {
  "project.write": ["admin", "manager"],
  "project.delete": ["admin"],
  links: ["admin", "manager"],
  simulate: ["admin", "manager"],
  users: ["admin"],
  audit: ["admin"],
  maintenance: ["admin"],
  "survey.create": ["admin", "manager"], // create a survey (gets its redirect URLs), save the company's active link
  "survey.take": ["employee"],   // Employee: start an approved survey
  "panel.write": ["admin", "manager"], // save a panel company's redirect URLs, assign them to projects
  "panel.delete": ["admin"],
};
export const can = (role: Role | undefined, action: Action) => !!role && MATRIX[action].includes(role);
/** Admins and managers see every project, companies only their own, employees none (they use their personal dashboard). */
export const canSeeProject = (u: { role: Role; projectIds: string[] }, pid: string) =>
  u.role === "admin" || u.role === "manager" || (u.role === "client" && u.projectIds.includes(pid));
