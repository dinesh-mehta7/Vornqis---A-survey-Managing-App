// One permission table, shared by the server (which enforces it) and the UI (which hides what you cannot do).
import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", manager: "Manager", employee: "Employee" };
export const ROLE_HINT: Record<Role, string> = {
  admin: "Full access, including users and system settings.",
  manager: "Manage surveys, fieldwork, and employee pay.",
  employee: "Open survey links and see your progress and pay.",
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
/** Admins and managers see projects; employees use their personal dashboard. */
export const canSeeProject = (u: { role: Role; projectIds: string[] }, _pid: string) =>
  u.role === "admin" || u.role === "manager";
