// Minimal standalone HTML for respondent-facing pages (no app shell, no theme).
export function html(title: string, message: string, ok: boolean, status = 200) {
  const colour = ok ? "#1f7a5a" : "#b3384a";
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:15px/1.5 system-ui,sans-serif;background:#f1f3f6;color:#1b2430}
main{max-width:360px;margin:16px;padding:32px;text-align:center;background:#fff;border:1px solid #d9dee6;border-radius:6px}
h1{font-size:16px;margin:14px 0 6px}p{margin:0;color:#5a6575;font-size:13px}i{display:block;width:10px;height:10px;border-radius:50%;margin:0 auto;background:${colour}}
@media(prefers-color-scheme:dark){body{background:#0b0b0b;color:#eaeaea}main{background:#141414;border-color:#2a2a2a}p{color:#9a9a9a}}</style></head>
<body><main><i></i><h1>${title}</h1><p>${message}</p></main></body></html>`;
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
