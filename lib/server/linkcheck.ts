// Admin "check link": is the Company's survey link reachable? Node runtime only.
//
// The URL is supplied by a Company user, so this is a server-side-request-forgery risk. The guards:
//  * http(s) only, on ordinary web ports
//  * the address is validated at connect time (inside the DNS lookup the socket actually uses),
//    so a hostname cannot resolve to a public IP for the check and a private one for the connection
//  * private, loopback, link-local and cloud-metadata ranges are refused, for IP literals too
//  * redirects are followed by hand (max 4) and every hop goes through the same checks
//  * only the status line is read; the body is discarded
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const blocked = new net.BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32], ["64:ff9b::", 96]] as const) blocked.addSubnet(a, n, "ipv6");

export function isBlockedAddress(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  const hex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (hex) { const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16); return blocked.check([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join("."), "ipv4"); }
  const fam = net.isIP(ip);
  if (!fam) return true; // not an IP at all: refuse
  return blocked.check(ip, fam === 4 ? "ipv4" : "ipv6");
}

type LookupCb = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void;
function safeLookup(hostname: string, options: dns.LookupOptions | LookupCb, cb?: LookupCb) {
  const done = (typeof options === "function" ? options : cb) as LookupCb;
  const wantAll = typeof options === "object" && !!options.all;
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addrs) => {
    if (err) return done(err);
    if (!addrs.length || addrs.some((a) => isBlockedAddress(a.address))) return done(Object.assign(new Error("blocked address"), { code: "EBLOCKED" }) as NodeJS.ErrnoException);
    return wantAll ? done(null, addrs) : done(null, addrs[0].address, addrs[0].family);
  });
}

const PORTS = new Set(["", "80", "443", "8080", "8443"]);

function once(url: URL, readHtml = false): Promise<{ status: number; location?: string; body?: string }> {
  return new Promise((resolve, reject) => {
    if (!/^https?:$/.test(url.protocol)) return reject(Object.assign(new Error("protocol"), { code: "EPROTO_BLOCKED" }));
    if (!PORTS.has(url.port)) return reject(Object.assign(new Error("port"), { code: "EPORT_BLOCKED" }));
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && isBlockedAddress(host)) return reject(Object.assign(new Error("blocked address"), { code: "EBLOCKED" })); // IP literals skip DNS
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request({
      hostname: host, port: url.port || undefined, path: url.pathname + url.search, method: "GET", agent: false, timeout: 8000,
      lookup: safeLookup as unknown as net.LookupFunction,
      headers: { "User-Agent": "SurveyHub-LinkCheck/1.0", Accept: "text/html,*/*;q=0.8" },
    }, (res) => {
      if (!readHtml || !String(res.headers["content-type"] ?? "").toLowerCase().includes("text/html")) {
        resolve({ status: res.statusCode ?? 0, location: res.headers.location }); res.destroy(); return;
      }
      const chunks: Buffer[] = []; let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 512_000) { res.destroy(); return; }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: Buffer.concat(chunks).toString("utf8") }));
      res.on("close", () => { if (!res.complete) resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: Buffer.concat(chunks).toString("utf8") }); });
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })));
    req.on("error", reject);
    req.end();
  });
}

const decodeHtml = (s: string) => s.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();

export async function inspectSurveyLink(raw: string): Promise<{ title: string; description: string; finalUrl: string }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 5; hop++) {
    const r = await once(url, true);
    if (r.status >= 300 && r.status < 400 && r.location) {
      if (hop === 4) break;
      url = new URL(r.location, url); continue;
    }
    const html = r.body ?? "";
    const meta = (key: string) => {
      const re = new RegExp(`<meta\\b(?=[^>]*(?:name|property)=[\"']${key}[\"'])[^>]*>`, "i");
      const tag = html.match(re)?.[0] ?? "";
      return decodeHtml(tag.match(/content=[\"']([^\"']*)[\"']/i)?.[1] ?? "");
    };
    const title = meta("og:title") || meta("twitter:title") || decodeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    return { title: title.slice(0, 120), description: (meta("og:description") || meta("description")).slice(0, 300), finalUrl: url.toString() };
  }
  return { title: "", description: "", finalUrl: url.toString() };
}

export interface LinkCheck { ok: boolean; status?: number; note: string }

export async function checkLink(raw: string): Promise<LinkCheck> {
  let url: URL;
  try { url = new URL(raw); } catch { return { ok: false, note: "Not a valid URL." }; }
  try {
    for (let hop = 0; hop < 5; hop++) {
      const r = await once(url);
      if (r.status >= 300 && r.status < 400 && r.location) {
        if (hop === 4) return { ok: false, status: r.status, note: "Too many redirects." };
        url = new URL(r.location, url);
        continue;
      }
      if (r.status > 0 && r.status < 300) return { ok: true, status: r.status, note: `Reachable (HTTP ${r.status}).` };
      if ([401, 403, 429, 999].includes(r.status)) return { ok: true, status: r.status, note: `Server answered HTTP ${r.status} to the automated check. It is probably up but blocks bots: open it in the browser to confirm.` };
      return { ok: false, status: r.status, note: `The survey link answered HTTP ${r.status}.` };
    }
    return { ok: false, note: "Too many redirects." };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const note = code === "ENOTFOUND" || code === "EAI_AGAIN" ? "Domain not found."
      : code === "EBLOCKED" ? "Address refused: it points to a private or internal network."
      : code === "EPORT_BLOCKED" ? "Port refused: use a normal web address (80, 443, 8080 or 8443)."
      : code === "EPROTO_BLOCKED" ? "Only http and https links can be checked."
      : code === "ETIMEOUT" ? "Timed out after 8 seconds."
      : code === "ECONNREFUSED" ? "Connection refused."
      : /certificate|SSL|TLS|CERT/i.test(String((e as Error).message) + String(code)) ? "TLS certificate problem."
      : `Could not connect (${code ?? (e as Error).message}).`;
    return { ok: false, note };
  }
}
