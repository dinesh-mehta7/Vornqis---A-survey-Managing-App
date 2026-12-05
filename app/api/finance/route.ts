import { guard, json } from "@/lib/server/auth";
import { audit } from "@/lib/server/users";
import { notify } from "@/lib/server/db";
import prisma from "@/lib/server/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FREQUENCIES = ["Weekly", "Monthly", "Quarterly", "Yearly"] as const;
const RECURRENCES = ["One-time", "Weekly", "Monthly", "Quarterly", "Yearly"] as const;
const isoDate = (value: unknown) => {
  const date = String(value ?? "");
  if (!date) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? null : date;
};

export async function GET(req: Request) {
  const g = await guard(req, ["admin", "manager"]); if (g.res) return g.res;
  const [users, expenses] = await Promise.all([
    prisma.user.findMany({ where: { role: "employee" }, select: { id: true, name: true, email: true, active: true, salary: { select: { amount: true, frequency: true } } }, orderBy: { name: "asc" } }),
    prisma.financialExpense.findMany({ orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }] }),
  ]);
  return json({ ok: true, employees: users.map((u) => ({ id: u.id, name: u.name, email: u.email, active: u.active, salary: u.salary?.amount ?? 0, frequency: u.salary?.frequency ?? "Monthly" })), expenses });
}

export async function POST(req: Request) {
  const g = await guard(req, ["admin", "manager"]); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid request." }, 400);

  if (body.kind === "salary") {
    const userId = String(body.userId ?? ""), amount = Number(body.amount), frequency = String(body.frequency ?? "Monthly");
    const user = await prisma.user.findFirst({ where: { id: userId, role: "employee" }, select: { id: true, name: true } });
    if (!user) return json({ ok: false, error: "Employee not found." }, 404);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000) return json({ ok: false, error: "Enter a valid salary amount." }, 400);
    if (!FREQUENCIES.includes(frequency as typeof FREQUENCIES[number])) return json({ ok: false, error: "Choose a valid salary frequency." }, 400);
    await prisma.employeeSalary.upsert({ where: { userId }, create: { userId, amount, frequency }, update: { amount, frequency } });
    await audit(g.user.email, "finance.salary", `${user.name} · ${amount} INR / ${frequency.toLowerCase()}`);
    notify();
    return json({ ok: true });
  }

  if (body.kind === "expense") {
    const id = String(body.id ?? "").trim();
    const title = String(body.title ?? "").trim();
    const category = String(body.category ?? "Other").trim();
    const amount = Number(body.amount);
    const recurrence = String(body.recurrence ?? "One-time");
    const paymentStatus = String(body.paymentStatus ?? "Pending");
    const dueDate = isoDate(body.dueDate);
    if (!title || title.length > 120) return json({ ok: false, error: "Enter an expense name (up to 120 characters)." }, 400);
    if (!category || category.length > 40) return json({ ok: false, error: "Enter a valid expense category." }, 400);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return json({ ok: false, error: "Enter a valid amount greater than zero." }, 400);
    if (!RECURRENCES.includes(recurrence as typeof RECURRENCES[number])) return json({ ok: false, error: "Choose a valid recurrence." }, 400);
    if (dueDate === null) return json({ ok: false, error: "Choose a valid due date." }, 400);
    if (paymentStatus !== "Pending" && paymentStatus !== "Done") return json({ ok: false, error: "Expense status must be Pending or Done." }, 400);
    const data = { title, category, amount, recurrence, dueDate, paymentStatus };
    const row = id
      ? await prisma.financialExpense.update({ where: { id }, data })
      : await prisma.financialExpense.create({ data });
    await audit(g.user.email, id ? "finance.expense.update" : "finance.expense.create", `${title} · ₹${amount} · ${recurrence}`);
    return json({ ok: true, expense: row });
  }

  return json({ ok: false, error: "Unknown finance action." }, 400);
}

export async function DELETE(req: Request) {
  const g = await guard(req, ["admin", "manager"]); if (g.res) return g.res;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const expense = await prisma.financialExpense.findUnique({ where: { id } });
  if (!expense) return json({ ok: false, error: "Expense not found." }, 404);
  await prisma.financialExpense.delete({ where: { id } });
  await audit(g.user.email, "finance.expense.delete", expense.title);
  return json({ ok: true });
}
