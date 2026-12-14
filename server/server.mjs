// Mil Frases home server: the installed app on the phone sends its progress and every answer here
// whenever it's on the home Wi-Fi, so Claude can read them on this computer.
//
//   POST /mil-frases/sync   body (text/plain JSON): { v: 1, progress: {...}, answers: { "YYYY-MM-DD": [entry, ...] } }
//                           → { ok: true, progress: <merged progress>, days: { "YYYY-MM-DD": count } }
//   GET  /mil-frases/ping   → { ok: true }
//
// Data lands in DATA_DIR (default ~/code/mil-frases-data, outside the public app repo):
//   progress.json                 the app's progress, merged card by card (newest change wins)
//   answers/YYYY-MM-DD.json       { e: [...] } every answer that day, merged (never loses one)
//   sync.log                      one line per sync
// Run: node server/server.mjs   (PORT, DATA_DIR and ALLOW_ORIGINS can be set in the environment)
import http from "node:http";
import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const PORT = +(process.env.PORT || 8790);
const DATA_DIR = process.env.DATA_DIR || join(homedir(), "code", "mil-frases-data");
const ALLOW = (process.env.ALLOW_ORIGINS || "https://dallasfrankel.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_BODY = 8 * 1024 * 1024;
mkdirSync(join(DATA_DIR, "answers"), { recursive: true });

const readJSON = (file, fallback) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; } };
const writeJSON = (file, data) => { const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(data)); renameSync(tmp, file); };
const log = (line) => appendFileSync(join(DATA_DIR, "sync.log"), `${new Date().toISOString()} ${line}\n`);

/* Same rules as the app's own merge: per card the newest change wins (card[5] = last change ms);
   per day the log keeps the larger counts; settings come from whichever side saved last (st). */
function mergeProgress(a, b) {
  const out = { v: 1, c: {}, log: {}, set: {}, st: 0 };
  for (const src of [a, b]) {
    if (!src || typeof src !== "object") continue;
    for (const [id, c] of Object.entries(src.c || {})) if (Array.isArray(c) && (!out.c[id] || (c[5] || 0) > (out.c[id][5] || 0))) out.c[id] = c;
    for (const [d, l] of Object.entries(src.log || {})) { const cur = out.log[d] || [0, 0, 0]; out.log[d] = [0, 1, 2].map((i) => Math.max(cur[i] || 0, (l && l[i]) || 0)); }
  }
  const newer = ((b && b.st) || 0) > ((a && a.st) || 0) ? b : a;
  out.set = (newer && newer.set) || (a && a.set) || (b && b.set) || {}; out.st = (newer && newer.st) || 0;
  return out;
}
const entryKey = (x) => `${x.t}:${x.id}:${x.k}`;
function mergeEntries(a, b) { const m = new Map(); for (const x of [...(a || []), ...(b || [])]) if (x && typeof x === "object" && x.t && x.id) m.set(entryKey(x), x); return [...m.values()].sort((x, y) => x.t - y.t); }

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ALLOW.includes(origin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Private-Network", "true");   // Chrome's local-network preflight
    res.setHeader("Access-Control-Max-Age", "600");
  }
}
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };

const server = http.createServer((req, res) => {
  cors(req, res);
  const path = (req.url || "").split("?")[0];
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (req.method === "GET" && path === "/mil-frases/ping") return send(res, 200, { ok: true });
  if (req.method !== "POST" || path !== "/mil-frases/sync") return send(res, 404, { ok: false });
  let size = 0; const chunks = [];
  req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { send(res, 413, { ok: false, error: "too big" }); req.destroy(); } else chunks.push(c); });
  req.on("end", () => {
    if (res.writableEnded) return;
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(res, 400, { ok: false, error: "bad json" }); }
    try {
      const progFile = join(DATA_DIR, "progress.json");
      const merged = mergeProgress(readJSON(progFile, null), body.progress);
      writeJSON(progFile, merged);
      const days = {}; let added = 0;
      for (const [d, list] of Object.entries(body.answers || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Array.isArray(list)) continue;   // day names only: never a path from the request
        const file = join(DATA_DIR, "answers", d + ".json");
        const had = (readJSON(file, { e: [] }).e) || [];
        const all = mergeEntries(had, list);
        added += all.length - had.length;
        if (all.length !== had.length || !existsSync(file)) writeJSON(file, { e: all });
        days[d] = all.length;
      }
      log(`${req.socket.remoteAddress} cards=${Object.keys(merged.c).length} days=${Object.keys(days).join(",") || "-"} new_answers=${added}`);
      send(res, 200, { ok: true, progress: merged, days, added });
    } catch (e) { log("error " + e.message); send(res, 500, { ok: false, error: "save failed" }); }
  });
});
server.listen(PORT, "0.0.0.0", () => console.log(`Mil Frases server on :${PORT}, saving to ${DATA_DIR}`));
