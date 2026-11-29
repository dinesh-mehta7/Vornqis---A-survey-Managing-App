// Server-Sent Events: pushes a fresh snapshot whenever anything changes + a 30s tick.
import { guard, userFromRequest } from "@/lib/server/auth";
import { snapshotFor, subscribe } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const g = await guard(req); if (g.res) return g.res;
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = async () => {
        const u = await userFromRequest(req);
        if (!u) return stop();
        try { ctrl.enqueue(enc.encode(`event: snapshot\ndata: ${JSON.stringify(await snapshotFor(u))}\n\n`)); } catch { stop(); }
      };
      const unsub = subscribe(() => { send().catch(console.error); });
      const tick = setInterval(() => { send().catch(console.error); }, 30_000);
      const ka = setInterval(() => { try { ctrl.enqueue(enc.encode(`: ka\n\n`)); } catch { stop(); } }, 20_000);
      stop = () => { unsub(); clearInterval(tick); clearInterval(ka); try { ctrl.close(); } catch { /* already closed */ } };
      req.signal.addEventListener("abort", stop);
      send().catch(console.error);
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
