// Startup work, run once from instrumentation.ts (Node.js runtime only).
// Creates the first administrator and loads the demo data. If the database cannot be reached yet (Supabase waking up,
// a flaky network, wrong DATABASE_URL), it keeps trying in the background instead of giving up after one attempt,
// so you never have to restart the server just because the database was a few seconds late.
import { initAuth } from "./users";
import { initEngine } from "./db";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function boot() {
  for (let attempt = 1; ; attempt++) {
    try {
      await initAuth();
      await initEngine();
      if (attempt > 1) console.log("[surveyhub] database connected, startup finished");
      return;
    } catch (e) {
      const msg = e instanceof Error ? e.message.split("\n").filter(Boolean).pop() : String(e);
      console.error(`[surveyhub] startup attempt ${attempt} failed: ${msg}`);
      if (attempt === 1) console.error("[surveyhub] Check DATABASE_URL / DIRECT_URL in .env and run `npx prisma db push`. Retrying in the background…");
      if (attempt >= 20) return; // about 10 minutes
      await wait(Math.min(30_000, 2_000 * attempt));
    }
  }
}
