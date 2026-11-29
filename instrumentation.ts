// Instrumentation — runs once at server boot (Node.js runtime only).
// The check on NEXT_RUNTIME must stay right around the import: that is how Next knows not to bundle the server code
// (node:crypto, Prisma) for the edge runtime.

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Not awaited: the server starts at once; boot() retries the database in the background.
    import("./lib/server/boot").then((m) => m.boot()).catch((e) => console.error("[surveyhub] boot error:", e));
  }
}
