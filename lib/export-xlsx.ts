// Fieldwork report as a real Excel workbook: one value per cell, typed numbers, filters, frozen header, totals row.
import type { Project } from "@/lib/types";
import { clicks, irOf, type IrFormula } from "@/lib/metrics";

const INK = "FF123B33", GOLD = "FFB8923F", IVORY = "FFF8F4EA", LINE = "FFD9D1BE";
const thin = { style: "thin" as const, color: { argb: LINE } };

const COLS = [
  { header: "Project ID", key: "id", width: 12 }, { header: "Survey name", key: "name", width: 30 }, { header: "Client", key: "client", width: 22 },
  { header: "Status", key: "status", width: 11 }, { header: "Target", key: "target", width: 10, n: "#,##0" },
  { header: "Completes", key: "completes", width: 11, n: "#,##0" }, { header: "Terminates", key: "terminates", width: 11, n: "#,##0" },
  { header: "Overquota", key: "overquota", width: 11, n: "#,##0" }, { header: "Security", key: "security", width: 10, n: "#,##0" },
  { header: "Clicks", key: "clicks", width: 10, n: "#,##0" }, { header: "Quota filled", key: "filled", width: 12, n: "0.0%" },
  { header: "Estimated IR", key: "est", width: 12, n: "0.0%" }, { header: "Actual IR", key: "ir", width: 11, n: "0.0%" },
  { header: "Bid LOI (min)", key: "bid", width: 13, n: "0.0" }, { header: "Captured LOI (min)", key: "cap", width: 17, n: "0.0" },
  { header: "Survey amount (INR)", key: "paymentAmount", width: 18, n: "₹#,##0.00" },
  { header: "Payment", key: "paymentStatus", width: 13 }, { header: "Expected payment date", key: "expectedPaymentDate", width: 22, d: "dd mmm yyyy" },
] as const;

export async function buildFieldworkWorkbook(list: Project[], formula: IrFormula, when = new Date(), period = "All activity") {
  const { Workbook } = await import("exceljs");
  const wb = new Workbook();
  wb.creator = "VORNQIS"; wb.created = when;
  const ws = wb.addWorksheet("Fieldwork", { views: [{ state: "frozen", ySplit: 6, showGridLines: false }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = COLS.map((c) => ({ key: c.key, width: c.width }));

  // Title block: label and value sit in separate cells.
  ws.getCell("A1").value = "VORNQIS · Fieldwork report"; ws.getCell("A1").font = { name: "Calibri", size: 16, bold: true, color: { argb: INK } };
  ws.getCell("A2").value = "Generated"; ws.getCell("B2").value = when; ws.getCell("B2").numFmt = "dd mmm yyyy, hh:mm"; ws.getCell("B2").alignment = { horizontal: "left" };
  ws.getCell("A3").value = "IR formula"; ws.getCell("B3").value = formula === "standard" ? "Completes ÷ (Completes + Terminates)" : "Completes ÷ (Completes + Terminates + Overquota)";
  ws.getCell("A4").value = "Activity period"; ws.getCell("B4").value = period;
  for (const a of ["A2", "A3", "A4"]) ws.getCell(a).font = { bold: true, color: { argb: "FF6B6A5E" } };
  ws.getRow(1).height = 26;

  const HEAD = 6, first = HEAD + 1, last = HEAD + list.length;
  const head = ws.getRow(HEAD); head.height = 30;
  COLS.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
    cell.alignment = { vertical: "middle", horizontal: i < 4 ? "left" : "right", wrapText: true };
    cell.border = { bottom: { style: "medium", color: { argb: GOLD } } };
  });

  list.forEach((p, i) => {
    const r = ws.getRow(first + i), n = first + i;
    const row: Record<string, unknown> = {
      id: p.id, name: p.name, client: p.client, status: p.status, paymentStatus: p.paymentStatus, paymentAmount: p.paymentAmount, target: p.target, completes: p.completes, terminates: p.terminates,
      overquota: p.overquota, security: p.securityTerminates,
      clicks: { formula: `SUM(F${n}:I${n})`, result: clicks(p) },                       // completes + terminates + overquota + security
      filled: { formula: `IF(E${n}>0,F${n}/E${n},0)`, result: p.target > 0 ? p.completes / p.target : 0 },
      est: p.estIr / 100, ir: irOf(p, formula) / 100, bid: p.bidLoi, cap: p.capturedLoi,
      expectedPaymentDate: p.expectedPaymentDate ? new Date(`${p.expectedPaymentDate}T00:00:00.000Z`) : "",
    };
    COLS.forEach((c, k) => {
      const cell = r.getCell(k + 1);
      cell.value = row[c.key] as never;
      if ("n" in c) { cell.numFmt = c.n; cell.alignment = { horizontal: "right" }; }
      if ("d" in c) { cell.numFmt = c.d; cell.alignment = { horizontal: "center" }; }
      cell.border = { bottom: thin };
      if (i % 2) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: IVORY } };
    });
    r.getCell(1).font = { bold: true, color: { argb: INK } };
  });

  // Totals row (live formulas).
  const t = ws.getRow(last + 1);
  t.getCell(1).value = "Total";
  (["E", "F", "G", "H", "I", "J"] as const).forEach((col) => { const c = t.getCell(col); c.value = { formula: `SUM(${col}${first}:${col}${last})` }; c.numFmt = "#,##0"; c.alignment = { horizontal: "right" }; });
  t.eachCell({ includeEmpty: true }, (c) => { if (Number(c.col) <= COLS.length) { c.font = { bold: true, color: { argb: INK } }; c.border = { top: { style: "medium", color: { argb: GOLD } } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFE8D6" } }; } });

  if (list.length) ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: last, column: COLS.length } };
  return wb;
}

export async function downloadFieldworkXlsx(list: Project[], formula: IrFormula, period = "All activity") {
  const wb = await buildFieldworkWorkbook(list, formula, new Date(), period);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = `fieldwork-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
  URL.revokeObjectURL(url);
}
