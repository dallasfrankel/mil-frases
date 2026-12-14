// Approve a phone for the Mil Frases server, by the code the app shows in Settings → "Send to Claude's computer".
//   node server/approve.mjs                 list approved phones and phones waiting for approval
//   node server/approve.mjs <CODE>          approve the waiting phone with that code
//   node server/approve.mjs --remove <CODE> take an approved phone off the list
// (DATA_DIR can be set in the environment; default ~/code/mil-frases-data.) The server reads the files on every
// request, so there's nothing to restart.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const DATA_DIR = process.env.DATA_DIR || join(homedir(), "code", "mil-frases-data");
const keysFile = join(DATA_DIR, "keys.json"), pendingFile = join(DATA_DIR, "pending.json");
const readJSON = (file, fallback) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; } };
const writeJSON = (file, data) => { const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 }); renameSync(tmp, file); };
const norm = (c) => String(c || "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
const show = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;
const keys = readJSON(keysFile, { keys: [] }), pend = readJSON(pendingFile, { pending: [] });
const [a, b] = process.argv.slice(2);

if (!a) {
  console.log("Approved:"); for (const k of keys.keys) console.log(`  ${k.code || "?"}  since ${k.added}  ${k.from || ""}  ${(k.ua || "").slice(0, 90)}`);
  if (!keys.keys.length) console.log("  (none)");
  console.log("Waiting:"); for (const p of pend.pending) console.log(`  ${p.code}  first ${p.first}  last ${p.last}  tries ${p.tries}  ${p.from}  ${(p.ua || "").slice(0, 90)}`);
  if (!pend.pending.length) console.log("  (none)");
} else if (a === "--remove") {
  const before = keys.keys.length;
  keys.keys = keys.keys.filter((k) => norm(k.code) !== norm(b));
  writeJSON(keysFile, keys);
  console.log(before === keys.keys.length ? `No approved phone has code ${b}.` : `Removed ${b}.`);
} else {
  const p = pend.pending.find((x) => norm(x.code) === norm(a));
  if (!p) { console.log(`No waiting phone has code ${a}. Open the app (online) so it tries once, then run this again.`); process.exit(1); }
  if (!keys.keys.some((k) => k.pub.x === p.pub.x && k.pub.y === p.pub.y)) keys.keys.push({ code: p.code, pub: p.pub, added: new Date().toISOString(), from: p.from, ua: p.ua });
  pend.pending = pend.pending.filter((x) => x !== p);
  writeJSON(keysFile, keys); writeJSON(pendingFile, pend);
  console.log(`Approved ${show(norm(p.code))} (${p.from}, ${(p.ua || "").slice(0, 80)}).`);
}
