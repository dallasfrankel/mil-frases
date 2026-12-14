// Mil Frases server: the installed app on the phone sends its progress and every answer here (through the Cloudflare
// tunnel, server/tunnel.mjs) whenever it has internet, so Claude can read them on this computer.
//
//   POST /mil-frases/sync   body (text/plain JSON): { auth: { pub, ts, nonce, sig }, data: "<JSON string>" }
//        data = { v: 1, progress: {...}, answers: { "YYYY-MM-DD": [entry, ...] } }
//        pub  = the phone's ECDSA P-256 public key (JWK); its private half never leaves the phone's browser.
//        sig  = ECDSA-SHA256 over `${ts}\n${nonce}\n${data}` (raw r||s, base64url). ts within ±10 minutes and a nonce
//               used once stop replays. Only a paired key may send.
//        → { ok: true, progress: <merged progress>, days: { "YYYY-MM-DD": count }, added, plan?: <DATA_DIR/plan.json, cleaned> }
//   GET  /mil-frases/ping   → { ok: true }
//
// Approval: a phone may send only once its key is in keys.json. A key the server doesn't know is refused and remembered
// in pending.json with its code (8 characters, shown in the app's Settings); the user reads that code to Claude, who
// approves it with `node server/approve.mjs <CODE>`. Nothing is ever approved automatically: anyone can open the public
// app page (crawlers do, within a minute of an update), so "first to arrive" can't be trusted.
//
// Data lands in DATA_DIR (default ~/code/mil-frases-data, outside the public app repo; folder 700, files 600):
//   progress.json, answers/YYYY-MM-DD.json ({ e: [...] }), sync.log, keys.json, pending.json
// Everything that comes in is checked and rebuilt from known fields only, with size caps, before it is saved.
// Run: node server/server.mjs   (PORT, HOST, DATA_DIR, ALLOW_ORIGINS can be set in the environment)
import http from "node:http";
import crypto from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, existsSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const PORT = +(process.env.PORT || 8790);
const HOST = process.env.HOST || "127.0.0.1";               // only the tunnel (on this computer) talks to it
const DATA_DIR = process.env.DATA_DIR || join(homedir(), "code", "mil-frases-data");
const ALLOW = (process.env.ALLOW_ORIGINS || "https://dallasfrankel.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_BODY = 2 * 1024 * 1024;
const MAX_SKEW = 10 * 60 * 1000;
mkdirSync(join(DATA_DIR, "answers"), { recursive: true, mode: 0o700 });
try { chmodSync(DATA_DIR, 0o700); chmodSync(join(DATA_DIR, "answers"), 0o700); } catch {}

const readJSON = (file, fallback) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; } };
const writeJSON = (file, data) => { const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 }); renameSync(tmp, file); };
const log = (line) => appendFileSync(join(DATA_DIR, "sync.log"), `${new Date().toISOString()} ${line}\n`, { mode: 0o600 });

/* ---------- checking what comes in: rebuild from known fields, drop anything else ---------- */
const isDay = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
// f1234 = a sentence. Made by the app from the sentences: w.comer = a verb's word card, c.comer.pres.2 = a drill,
// b.f1234.5 = sentence f1234 asked again with the blank on its 5th word (b.f1234.q: on "o que").
const isId = (id) => typeof id === "string" && /^(f\d{3,6}|w\.\p{Ll}{2,24}|c\.\p{Ll}{2,24}\.(pres|pret|impf|cond|psub|isub|fsub|pinf|ger)\.[0-5]|b\.f\d{3,6}\.(\d{1,2}|q))$/u.test(id);
const num = (x, lo, hi) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
const SITUATIONS = new Set(["newRight", "newWrong", "right1", "right2", "right3", "right4", "wrong", "checkup", "wrongMastered", "manual"]);
function cleanProgress(p) {
  if (!p || typeof p !== "object") return null;
  const out = { v: 1, c: {}, log: {}, star: {}, back: {}, ld: {}, lx: {}, set: {}, st: num(p.st, 0, 1e14) || 0 };
  for (const [id, c] of Object.entries(p.c || {}).slice(0, 20000)) {
    if (!isId(id) || !Array.isArray(c)) continue;
    const n = c.slice(0, 7).map((x) => num(x, -1e14, 1e14));
    if (n.length < 6 || n.some((x) => x === null)) continue;
    out.c[id] = n.length === 7 && SITUATIONS.has(c[7]) ? [...n, c[7]] : n;     // [mastery, due, seen, right, wrong, changed, review day, situation]
  }
  // lessons: ld[day] = [done 1/0, changed ms, score, total, [pinned sentence ids]]; lx[day or "2x"] = { exercise: 1 / 0 }
  const isDayN = (n) => /^([1-9]|1\d|2[0-8])$/.test(n);
  for (const [n, x] of Object.entries(p.ld && typeof p.ld === "object" ? p.ld : {}).slice(0, 40)) {
    if (!isDayN(n) || !Array.isArray(x) || (x[0] !== 0 && x[0] !== 1) || num(x[1], 0, 1e14) === null) continue;
    out.ld[n] = [x[0], x[1], num(x[2], 0, 1000) || 0, num(x[3], 0, 1000) || 0, Array.isArray(x[4]) ? x[4].filter(isId).slice(0, 60) : []];
  }
  for (const [k, x] of Object.entries(p.lx && typeof p.lx === "object" ? p.lx : {}).slice(0, 60)) {
    if (!isDayN(k.replace(/x$/, "")) || !x || typeof x !== "object" || Array.isArray(x)) continue;
    const o = {}; for (const [i, v] of Object.entries(x).slice(0, 200)) if (/^\d{1,3}$/.test(i) && (v === 0 || v === 1)) o[i] = v;
    out.lx[k] = o;
  }
  for (const [d, l] of Object.entries(p.log || {}).slice(0, 5000)) {
    if (!isDay(d) || !Array.isArray(l)) continue;
    out.log[d] = [0, 1, 2].map((i) => num(l[i], 0, 1e6) || 0);
  }
  // marked important (star) and sent to the back of the line (back): [1 on / 0 off, changed ms]
  for (const key of ["star", "back"]) for (const [id, x] of Object.entries(p[key] && typeof p[key] === "object" ? p[key] : {}).slice(0, 20000)) {
    if (!isId(id) || !Array.isArray(x) || (x[0] !== 0 && x[0] !== 1) || num(x[1], 0, 1e14) === null) continue;
    out[key][id] = [x[0], x[1]];
  }
  for (const [k, v] of Object.entries(p.set || {}).slice(0, 40)) {
    if (!/^[A-Za-z]{1,20}$/.test(k)) continue;
    if (typeof v === "boolean" || num(v, -1e6, 1e6) !== null || (typeof v === "string" && v.length <= 40)) out.set[k] = v;
    else if (Array.isArray(v)) { if (v.length <= 10 && v.every((x) => num(x, 0, 100000) !== null)) out.set[k] = v.slice(); }
    else if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = {}; for (const [kk, vv] of Object.entries(v).slice(0, 40)) if (/^[A-Za-z0-9]{1,20}$/.test(kk) && num(vv, 0, 100000) !== null) o[kk] = vv;
      out.set[k] = o;
    }
  }
  return out;
}
const KINDS = new Set(["first", "near", "spanish", "retry", "again"]);   // again = a miss shown again later the same day
function cleanEntry(x) {
  if (!x || typeof x !== "object" || num(x.t, 1e12, 1e14) === null || !isId(x.id) || !KINDS.has(x.k)) return null;
  const e = { t: x.t, id: x.id, a: typeof x.a === "string" ? x.a.slice(0, 300) : "", ok: x.ok ? 1 : 0, k: x.k, m: x.m === "choice" ? "choice" : "type" };   // 300: whole translated sentences
  if (num(x.off, 1, 10) !== null) e.off = x.off;
  if (x.dk) e.dk = 1;
  if (x.ov) e.ov = 1;
  if (x.q) e.q = 1;                               // asked Claude about this sentence
  if (x.fs === 0 || x.fs === 1) e.fs = x.fs;      // first sight: never shown before in any form (how concepts are judged)
  return e;
}

/* Same rules as the app's own merge: per card the newest change wins (card[5] = last change ms), and per star too;
   per day the log keeps the larger counts; settings come from whichever side saved last (st). */
function mergeProgress(a, b) {
  const out = { v: 1, c: {}, log: {}, star: {}, back: {}, ld: {}, lx: {}, set: {}, st: 0 };
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [id, c] of Object.entries(src.c || {})) if (!out.c[id] || (c[5] || 0) > (out.c[id][5] || 0)) out.c[id] = c;
    for (const key of ["star", "back", "ld"]) for (const [id, x] of Object.entries(src[key] || {})) if (!out[key][id] || (x[1] || 0) > (out[key][id][1] || 0)) out[key][id] = x;
    for (const [k, x] of Object.entries(src.lx || {})) out.lx[k] = Object.assign({}, x, out.lx[k] || {});     // a first try sticks
    for (const [d, l] of Object.entries(src.log || {})) { const cur = out.log[d] || [0, 0, 0]; out.log[d] = [0, 1, 2].map((i) => Math.max(cur[i] || 0, l[i] || 0)); }
  }
  const newer = ((b && b.st) || 0) > ((a && a.st) || 0) ? b : a;
  out.set = (newer && newer.set) || (a && a.set) || (b && b.set) || {}; out.st = (newer && newer.st) || 0;
  return out;
}
const entryKey = (x) => `${x.t}:${x.id}:${x.k}`;
function mergeEntries(a, b) { const m = new Map(); for (const x of [...(a || []), ...(b || [])]) m.set(entryKey(x), x); return [...m.values()].sort((x, y) => x.t - y.t).slice(-5000); }

/* The learning plan Claude writes (DATA_DIR/plan.json, by hand or with src/topic-report.mjs alongside). It goes back to the
   phone with every sync, rebuilt from known fields only. */
function plan() {
  const p = readJSON(join(DATA_DIR, "plan.json"), null);
  if (!p || typeof p !== "object") return null;
  const str = (x, n) => (typeof x === "string" ? x.slice(0, n) : undefined);
  const topic = (x) => typeof x === "string" && /^[a-z-]{2,30}$/.test(x);
  return {
    v: 1, at: str(p.at, 40), next: typeof p.next === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.next) ? p.next : undefined,
    title: str(p.title, 120), note: str(p.note, 2000),
    focus: Array.isArray(p.focus) ? p.focus.filter(topic).slice(0, 6) : [],
    focusShare: num(p.focusShare, 0.1, 0.6) || undefined,
    steps: Array.isArray(p.steps) ? p.steps.slice(0, 8).map((x) => ({ text: str(x && x.text, 200) || "", lesson: num(x && x.lesson, 1, 28) || undefined, topic: x && topic(x.topic) ? x.topic : undefined })) : [],
  };
}

/* ---------- who may send: a paired phone key, a fresh timestamp, a nonce never seen before, a valid signature ---------- */
const keysFile = join(DATA_DIR, "keys.json"), pendingFile = join(DATA_DIR, "pending.json");
const samePub = (a, b) => a && b && a.x === b.x && a.y === b.y;
/* The phone's code: SHA-256 of "x.y", first 40 bits in Crockford base32, as XXXX-XXXX (the app works it out the same way). */
export function phoneCode(pub) {
  const h = crypto.createHash("sha256").update(`${pub.x}.${pub.y}`).digest();
  const A = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; let bits = 0n;
  for (const b of h.subarray(0, 5)) bits = (bits << 8n) | BigInt(b);
  let out = ""; for (let i = 7; i >= 0; i--) out += A[Number((bits >> BigInt(i * 5)) & 31n)];
  return out.slice(0, 4) + "-" + out.slice(4);
}
const nonces = new Map();
function checkAuth(auth, data, who, ua) {
  if (!auth || typeof auth !== "object" || typeof data !== "string") return "bad request";
  const { pub, ts, nonce, sig } = auth;
  if (!pub || pub.kty !== "EC" || pub.crv !== "P-256" || typeof pub.x !== "string" || typeof pub.y !== "string") return "bad key";
  if (typeof ts !== "number" || Math.abs(Date.now() - ts) > MAX_SKEW) return "stale or future timestamp";
  if (typeof nonce !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(nonce) || nonces.has(nonce)) return "reused nonce";
  if (typeof sig !== "string" || sig.length > 200) return "bad signature";
  let ok = false;
  try {
    const key = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.x, y: pub.y }, format: "jwk" });
    ok = crypto.verify("sha256", Buffer.from(`${ts}\n${nonce}\n${data}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
  } catch { ok = false; }
  if (!ok) return "bad signature";
  const now = Date.now(); for (const [n, t] of nonces) if (now - t > 2 * MAX_SKEW) nonces.delete(n); nonces.set(nonce, now);
  const k = readJSON(keysFile, { keys: [] });
  if (k.keys.some((x) => samePub(x.pub, pub))) return null;
  // Not approved: remember it with its code, so it can be approved once the user reads the code out; refuse for now.
  const code = phoneCode(pub), iso = new Date().toISOString(), p = readJSON(pendingFile, { pending: [] });
  const had = p.pending.find((x) => x.code === code);
  if (had) Object.assign(had, { last: iso, from: who, ua: String(ua || "").slice(0, 200), tries: (had.tries || 1) + 1 });
  else p.pending.push({ code, pub: { kty: "EC", crv: "P-256", x: pub.x, y: pub.y }, first: iso, last: iso, from: who, ua: String(ua || "").slice(0, 200), tries: 1 });
  p.pending = p.pending.sort((a, b) => b.last.localeCompare(a.last)).slice(0, 30);
  writeJSON(pendingFile, p);
  return "unknown phone";
}

/* ---------- limits: per address and overall, so a stranger can't flood the server or its log ---------- */
const hits = new Map(), refusedLogged = new Map(); let allHits = [];
function limited(who) {
  const now = Date.now();
  allHits = allHits.filter((t) => now - t < 60000); allHits.push(now);
  const mine = (hits.get(who) || []).filter((t) => now - t < 60000); mine.push(now); hits.set(who, mine);
  if (hits.size > 1000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 60000) hits.delete(k);
  return mine.length > 20 || allHits.length > 120;
}
function logRefused(who, why) {
  const now = Date.now(), last = refusedLogged.get(who) || 0;
  if (now - last > 10 * 60 * 1000) { refusedLogged.set(who, now); log(`${who} refused: ${why}`); }
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ALLOW.includes(origin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST");
    res.setHeader("Access-Control-Max-Age", "600");
  }
}
const send = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  res.end(JSON.stringify(obj));
};

const server = http.createServer((req, res) => {
  cors(req, res);
  const path = (req.url || "").split("?")[0];
  const who = String(req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "?").slice(0, 60);
  if (req.method === "GET" && path === "/mil-frases/ping") return send(res, 200, { ok: true });
  if (req.method !== "POST" || path !== "/mil-frases/sync") return send(res, 404, { ok: false });
  if (limited(who)) return send(res, 429, { ok: false, error: "slow down" });
  if (+(req.headers["content-length"] || 0) > MAX_BODY) { send(res, 413, { ok: false }); return req.destroy(); }
  let size = 0; const chunks = [];
  req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { send(res, 413, { ok: false }); req.destroy(); } else chunks.push(c); });
  req.on("end", () => {
    if (res.writableEnded) return;
    let outer, body;
    try { outer = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(res, 400, { ok: false }); }
    const why = checkAuth(outer && outer.auth, outer && outer.data, who, req.headers["user-agent"]);
    if (why) { logRefused(who, why === "unknown phone" ? `not approved (code ${phoneCode(outer.auth.pub)})` : why); return send(res, 403, { ok: false, error: why === "unknown phone" ? "unknown phone" : "refused" }); }
    try { body = JSON.parse(outer.data); } catch { return send(res, 400, { ok: false }); }
    try {
      const progFile = join(DATA_DIR, "progress.json");
      const merged = mergeProgress(readJSON(progFile, null), cleanProgress(body && body.progress));
      writeJSON(progFile, merged);
      const days = {}; let added = 0;
      for (const [d, list] of Object.entries((body && body.answers) || {}).slice(0, 70)) {
        if (!isDay(d) || !Array.isArray(list)) continue;   // day names only: never a path from the request
        const clean = list.slice(0, 5000).map(cleanEntry).filter(Boolean);
        const file = join(DATA_DIR, "answers", d + ".json");
        const had = (readJSON(file, { e: [] }).e) || [];
        const all = mergeEntries(had, clean);
        added += Math.max(0, all.length - had.length);
        if (all.length !== had.length || !existsSync(file)) writeJSON(file, { e: all });
        days[d] = all.length;
      }
      log(`${who} cards=${Object.keys(merged.c).length} important=${Object.values(merged.star).filter((x) => x[0]).length} back=${Object.values(merged.back).filter((x) => x[0]).length} lessons=${Object.values(merged.ld).filter((x) => x[0]).length} days=${Object.keys(days).join(",") || "-"} new_answers=${added}`);
      send(res, 200, Object.assign({ ok: true, progress: merged, days, added }, plan() ? { plan: plan() } : {}));
    } catch (e) { log("error " + e.message); send(res, 500, { ok: false }); }
  });
});
server.headersTimeout = 20000; server.requestTimeout = 30000;
if (!process.env.NO_LISTEN) server.listen(PORT, HOST, () => console.log(`Mil Frases server on ${HOST}:${PORT}, saving to ${DATA_DIR}`));
