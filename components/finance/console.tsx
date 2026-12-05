"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Skeleton, Toast } from "@/components/ui";
import { saveProject, useStore } from "@/lib/store";
import type { Notice, PaymentStatus, Project } from "@/lib/types";

interface Employee { id: string; name: string; email: string; active: boolean; salary: number; frequency: string }
interface Expense { id: string; title: string; category: string; amount: number; recurrence: string; dueDate: string; paymentStatus: PaymentStatus }
interface FinanceData { employees: Employee[]; expenses: Expense[] }
type FinanceSection = "surveys" | "salaries" | "expenses";
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
const freqMonths: Record<string, number> = { Weekly: 52 / 12, Monthly: 1, Quarterly: 1 / 3, Yearly: 1 / 12 };

export function MoneyTrackConsole() {
  const { projects } = useStore();
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<FinanceSection>("surveys");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [form, setForm] = useState({ title: "", category: "Operations", amount: "", recurrence: "One-time", dueDate: "" });
  const closeToast = useCallback(() => setNotice(null), []);

  const load = useCallback(async () => {
    const r = await fetch("/api/finance", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (r?.ok) setData({ employees: r.employees, expenses: r.expenses });
    else setNotice({ tone: "danger", title: "Money Track unavailable", body: r?.error ?? "Could not load financial records." });
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    const r = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);
    if (!r?.ok) { setNotice({ tone: "danger", title: "Could not save", body: r?.error ?? "Check the connection and try again." }); return false; }
    return true;
  }
  async function saveSalary(e: Employee, amount: number, frequency: string) {
    if (!Number.isFinite(amount) || amount < 0) return false;
    if (!await post({ kind: "salary", userId: e.id, amount, frequency })) return false;
    await load();
    setNotice({ tone: "success", title: "Salary saved", body: `${e.name} · ${money(amount)} / ${frequency.toLowerCase()}` });
    return true;
  }
  async function saveRevenue(p: Project, amount: number, paymentStatus: PaymentStatus, expectedPaymentDate: string) {
    if (!Number.isFinite(amount) || amount < 0) return false;
    const r = await saveProject({ ...p, paymentAmount: amount, paymentStatus, expectedPaymentDate });
    setNotice(r.ok ? { tone: "success", title: "Survey payment saved", body: `${p.id} · ${money(amount)} · ${paymentStatus}` } : { tone: "danger", title: "Could not save", body: r.error ?? "Check the amount and try again." });
    return r.ok === true;
  }
  async function addExpense(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true);
    const ok = await post({ kind: "expense", ...form, amount: Number(form.amount), paymentStatus: "Pending" });
    setBusy(false);
    if (!ok) return;
    setForm({ title: "", category: "Operations", amount: "", recurrence: "One-time", dueDate: "" });
    await load();
    setNotice({ tone: "success", title: "Expense added", body: "The expense is now included in Money Track." });
  }
  async function updateExpense(expense: Expense, patch: Partial<Expense>) {
    if (!await post({ kind: "expense", ...expense, ...patch })) return;
    await load();
  }
  async function deleteExpense(id: string) {
    if (!confirm("Delete this expense?")) return;
    const r = await fetch(`/api/finance?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((x) => x.json()).catch(() => null);
    if (!r?.ok) return setNotice({ tone: "danger", title: "Could not delete expense", body: r?.error ?? "Check the connection and try again." });
    await load();
  }

  const monthlyPayroll = useMemo(() => (data?.employees ?? []).reduce((sum, e) => sum + e.salary * (freqMonths[e.frequency] ?? 1), 0), [data]);
  const pendingRevenue = useMemo(() => projects.filter((p) => p.paymentStatus !== "Done").reduce((sum, p) => sum + (p.paymentAmount ?? 0), 0), [projects]);
  const pendingExpenses = useMemo(() => (data?.expenses ?? []).filter((e) => e.paymentStatus !== "Done").reduce((sum, e) => sum + e.amount, 0), [data]);
  const receivedRevenue = useMemo(() => projects.filter((p) => p.paymentStatus === "Done").reduce((sum, p) => sum + (p.paymentAmount ?? 0), 0), [projects]);
  const allExpenses = useMemo(() => (data?.expenses ?? []).reduce((sum, e) => sum + e.amount, 0), [data]);
  const totalOutflow = monthlyPayroll + allExpenses;

  return <div className="space-y-4">
    <PageHeader title="Money Track" subtitle="Survey revenue, employee payroll and recurring business expenses in one place." />

    <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
      <div>
        <p className="text-xs font-semibold">Finance section</p>
        <p className="text-[11px] text-muted-foreground">Choose what you want to manage.</p>
      </div>
      <Select id="money-track-section" className="w-full sm:w-60" value={section} onChange={(e) => setSection(e.target.value as FinanceSection)} aria-label="Finance section">
        <option value="surveys">Survey payments</option>
        <option value="salaries">Employee salaries</option>
        <option value="expenses">Expenses</option>
      </Select>
    </Card>

    <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" aria-label="Financial summary">
      {[["Survey revenue", money(projects.reduce((s, p) => s + (p.paymentAmount ?? 0), 0)), "Across all projects"], ["Received from surveys", money(receivedRevenue), "Payments marked done"], ["Pending payments", money(pendingRevenue), "Expected from survey clients"], ["Monthly payroll", money(monthlyPayroll), "Monthly equivalent"], ["Unpaid expenses", money(pendingExpenses), "One-time and recurring"], ["Total expenses", money(totalOutflow), "Payroll + all expenses"]].map(([label, value, hint]) =>
        <Card key={label} className="min-w-0 p-4"><p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-2 truncate text-xl font-semibold tabular sm:text-2xl">{loading ? "–" : value}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></Card>)}
    </section>

    {section === "surveys" && <Card className="overflow-hidden">
      <CardHeader title="Survey payments" hint="Set the amount due for each project. Payment status and expected date are shared with the dashboard and Excel export." />
      {loading ? <div className="space-y-3 p-4"><Skeleton className="h-8" /><Skeleton className="h-8" /></div> : projects.length ? <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs">
        <thead className="border-b bg-muted text-muted-foreground"><tr>{["Project", "Client", "Survey amount (INR)", "Payment", "Expected date", ""].map((h, i) => <th key={`${h}-${i}`} className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{projects.map((p) => <SurveyMoneyRow key={p.id} project={p} onSave={saveRevenue} />)}</tbody>
      </table></div> : <p className="p-8 text-center text-sm text-muted-foreground">No surveys to track yet.</p>}
    </Card>}

    {section === "salaries" && <Card className="overflow-hidden">
      <CardHeader title="Employee salaries" hint="Set each employee’s pay and pay frequency. Amounts are shown in INR." />
      {loading ? <div className="p-4"><Skeleton className="h-24" /></div> : data?.employees.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-xs">
        <thead className="border-b bg-muted text-muted-foreground"><tr>{["Employee", "Account", "Salary (INR)", "Frequency", ""].map((h) => <th key={h} className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{data.employees.map((e) => <SalaryRow key={e.id} employee={e} onSave={saveSalary} />)}</tbody>
      </table></div> : <p className="p-8 text-center text-sm text-muted-foreground">No employee accounts yet. Add them from Administrator → Users.</p>}
    </Card>}

    {section === "expenses" && <Card className="overflow-hidden">
      <CardHeader title="Expenses" hint="Add one-time costs or recurring expenses such as software, office rent or utilities." />
      <form onSubmit={addExpense} className="grid gap-3 border-b p-4 sm:grid-cols-2">
        <Field label="Expense name"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Office rent" required maxLength={120} /></Field>
        <Field label="Category"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option>Operations</option><option>Software</option><option>Travel</option><option>Office</option><option>Fieldwork</option><option>Other</option></Select></Field>
        <Field label="Amount (INR)"><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} step="0.01" min="0.01" placeholder="0.00" required /></Field>
        <Field label="Repeats"><Select value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })}><option>One-time</option><option>Weekly</option><option>Monthly</option><option>Quarterly</option><option>Yearly</option></Select></Field>
        <Field label="Next due date"><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
        <div className="flex items-end"><Button type="submit" disabled={busy || !form.amount} className="w-full">{busy ? "Adding…" : "Add expense"}</Button></div>
      </form>
      {loading ? <div className="p-4"><Skeleton className="h-24" /></div> : data?.expenses.length ? <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-xs">
        <thead className="border-b bg-muted text-muted-foreground"><tr>{["Expense", "Category", "Amount", "Repeats", "Next due", "Payment", ""].map((h) => <th key={h} className="px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-wider">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{data.expenses.map((e) => <tr key={e.id} className="hover:bg-muted/40">
          <td className="px-3 py-3 font-medium">{e.title}</td><td className="px-3 py-3 text-muted-foreground">{e.category}</td><td className="px-3 py-3 tabular">{money(e.amount)}</td><td className="px-3 py-3">{e.recurrence}</td><td className="px-3 py-3 font-mono text-muted-foreground">{e.dueDate || "—"}</td>
          <td className="px-3 py-3"><Select aria-label={`${e.title} status`} className="h-7 w-28" value={e.paymentStatus} onChange={(ev) => void updateExpense(e, { paymentStatus: ev.target.value as PaymentStatus })}><option>Pending</option><option>Done</option></Select></td>
          <td className="px-3 py-3 text-right"><Button variant="ghost" size="sm" className="text-destructive" onClick={() => void deleteExpense(e.id)}>Delete</Button></td>
        </tr>)}</tbody>
      </table></div> : <p className="p-8 text-center text-sm text-muted-foreground">No expenses yet. Add your first expense above.</p>}
    </Card>}
    <Toast notice={notice} onClose={closeToast} />
  </div>;
}

function SurveyMoneyRow({ project, onSave }: { project: Project; onSave: (p: Project, amount: number, status: PaymentStatus, expectedDate: string) => Promise<boolean> }) {
  const [amount, setAmount] = useState(String(project.paymentAmount ?? 0));
  const [status, setStatus] = useState<PaymentStatus>(project.paymentStatus ?? "Pending");
  const [expectedDate, setExpectedDate] = useState(project.expectedPaymentDate ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setAmount(String(project.paymentAmount ?? 0));
    setStatus(project.paymentStatus ?? "Pending");
    setExpectedDate(project.expectedPaymentDate ?? "");
  }, [project.paymentAmount, project.paymentStatus, project.expectedPaymentDate]);
  const cancel = () => {
    setAmount(String(project.paymentAmount ?? 0));
    setStatus(project.paymentStatus ?? "Pending");
    setExpectedDate(project.expectedPaymentDate ?? "");
    setEditing(false);
  };
  const save = async () => {
    setBusy(true);
    const saved = await onSave(project, Number(amount), status, expectedDate);
    setBusy(false);
    if (saved) setEditing(false);
  };
  return <tr className="hover:bg-muted/40">
    <td className="px-3 py-3"><p className="font-mono font-semibold text-primary">{project.id}</p><p className="max-w-[260px] truncate font-medium" title={project.name}>{project.name}</p></td>
    <td className="max-w-[180px] truncate px-3 py-3 text-muted-foreground" title={project.client}>{project.client}</td>
    <td className="px-3 py-3">{editing ? <Input aria-label={`${project.id} survey amount`} className="h-7 w-36" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /> : <span className="tabular">{money(project.paymentAmount ?? 0)}</span>}</td>
    <td className="px-3 py-3">{editing ? <Select aria-label={`${project.id} payment status`} className="h-7 w-28" value={status} onChange={(e) => setStatus(e.target.value as PaymentStatus)}><option>Pending</option><option>Done</option></Select> : <Badge tone={project.paymentStatus === "Done" ? "success" : "warning"}>{project.paymentStatus ?? "Pending"}</Badge>}</td>
    <td className="px-3 py-3">{editing ? <Input aria-label={`${project.id} expected payment date`} className="h-7 w-36" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /> : <span className="font-mono text-muted-foreground">{project.expectedPaymentDate || "—"}</span>}</td>
    <td className="px-3 py-3 text-right"><div className="flex justify-end gap-1">{editing ? <>
      <Button size="icon" variant="ghost" className="h-7 w-7 text-success" disabled={busy || !amount} onClick={() => void save()} aria-label={`Save ${project.id} payment`} title="Save changes">{busy ? <span className="text-[10px]">…</span> : <Check className="h-4 w-4" />}</Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={busy} onClick={cancel} aria-label="Cancel payment edit" title="Cancel"><X className="h-4 w-4" /></Button>
    </> : <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(true)} aria-label={`Edit ${project.id} payment`} title="Edit payment"><Pencil className="h-3.5 w-3.5" /></Button>}</div></td>
  </tr>;
}

function SalaryRow({ employee, onSave }: { employee: Employee; onSave: (e: Employee, amount: number, frequency: string) => Promise<boolean> }) {
  const [amount, setAmount] = useState(String(employee.salary));
  const [frequency, setFrequency] = useState(employee.frequency);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => { setAmount(String(employee.salary)); setFrequency(employee.frequency); }, [employee.salary, employee.frequency]);
  const cancel = () => { setAmount(String(employee.salary)); setFrequency(employee.frequency); setEditing(false); };
  const save = async () => {
    setBusy(true);
    const saved = await onSave(employee, Number(amount), frequency);
    setBusy(false);
    if (saved) setEditing(false);
  };
  return <tr className="hover:bg-muted/40"><td className="px-3 py-3 font-semibold">{employee.name}</td><td className="px-3 py-3 text-muted-foreground">{employee.email}{!employee.active && " · deactivated"}</td>
    <td className="px-3 py-3">{editing ? <Input aria-label={`${employee.name} salary`} autoFocus className="h-7 w-36" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /> : <span className="tabular">{money(employee.salary)}</span>}</td>
    <td className="px-3 py-3">{editing ? <Select aria-label={`${employee.name} pay frequency`} className="h-7 w-32" value={frequency} onChange={(e) => setFrequency(e.target.value)}><option>Weekly</option><option>Monthly</option><option>Quarterly</option><option>Yearly</option></Select> : employee.frequency}</td>
    <td className="px-3 py-3 text-right"><div className="flex justify-end gap-1">{editing ? <>
      <Button size="icon" variant="ghost" className="h-7 w-7 text-success" disabled={busy || !amount} onClick={() => void save()} aria-label={`Save ${employee.name} salary`} title="Save changes">{busy ? <span className="text-[10px]">…</span> : <Check className="h-4 w-4" />}</Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" disabled={busy} onClick={cancel} aria-label="Cancel salary edit" title="Cancel"><X className="h-4 w-4" /></Button>
    </> : <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(true)} aria-label={`Edit ${employee.name} salary`} title="Edit salary"><Pencil className="h-3.5 w-3.5" /></Button>}</div></td>
  </tr>;
}
