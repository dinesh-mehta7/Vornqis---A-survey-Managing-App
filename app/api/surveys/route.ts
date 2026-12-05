// Step 1 of the flow: create a survey. The reply carries its ID (and the fresh snapshot); the four redirect URLs follow from the ID.
import { guard, json } from "@/lib/server/auth";
import { createSurvey } from "@/lib/server/surveys";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const g = await guard(req, "survey.create"); if (g.res) return g.res;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "Invalid body" }, 400);
  const r = await createSurvey(g.user, body);
  if (!r.ok) return json(r, 400);
  const project = {
    id: r.id, name: String(body.name ?? ""), client: String(body.client ?? ""), status: body.status === "Live" ? "Live" : "Awarded",
    paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: Math.floor(Number(body.target)),
    estIr: Number(body.estIr) || 0, bidLoi: Number(body.bidLoi) || 0, capturedLoi: 0,
    completes: 0, terminates: 0, overquota: 0, securityTerminates: 0,
    surveyUrl: String(body.surveyUrl ?? ""), ridParam: r.ridParam, invited: 0, timeoutMin: 30,
    approval: "APPROVED",
  };
  return json({ ok: true, id: r.id, project }, 201);
}
