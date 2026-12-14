// Add (or update) the sentences in src/new-sentences.json to sentences.json, after checking each one.
// Then run src/add-rules.mjs and src/add-lessons.mjs to tag them.
//   node src/add-sentences.mjs
// dx = lesson days a sentence was written for (src/add-lessons.mjs adds them to d).
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const S = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const NEW = JSON.parse(readFileSync(new URL("src/new-sentences.json", root), "utf8"));
const low = (s) => String(s).toLowerCase();
const problems = [];
const seenIds = new Set();
for (const s of NEW) {
  const where = `${s.id} "${s.pt}"`;
  if (!/^f\d{4}$/.test(s.id) || seenIds.has(s.id)) problems.push(`${where}: bad or repeated id`);
  seenIds.add(s.id);
  for (const k of ["pt", "en", "cloze", "opts", "level", "why", "w"]) if (!s[k]) problems.push(`${where}: missing ${k}`);
  if (!new RegExp(`(^|[^\\p{L}])${s.cloze.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(s.pt)) problems.push(`${where}: the missing word "${s.cloze}" isn't in the sentence`);
  if ((s.opts || []).length !== 3 || s.opts.some((o) => low(o) === low(s.cloze) || (s.alts || []).some((a) => low(a) === low(o)))) problems.push(`${where}: opts must be 3 wrong answers`);
  if ((s.alts || []).some((a) => low(a) === low(s.cloze))) problems.push(`${where}: an alt repeats the answer`);
  if (!["A1", "A2", "B1"].includes(s.level)) problems.push(`${where}: level`);
  if (!s.w.root || !s.w.meaning || !s.w.pos || !s.w.form) problems.push(`${where}: word card incomplete`);
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
let added = 0, updated = 0;
for (const s of NEW) {
  const i = S.findIndex((x) => x.id === s.id);
  if (i >= 0) { S[i] = Object.assign({}, s, S[i].sp ? { sp: S[i].sp } : {}, S[i].d ? { d: S[i].d } : {}); updated++; }
  else { S.push(s); added++; }
}
writeFileSync(new URL("sentences.json", root), JSON.stringify(S));
console.log(`${added} added, ${updated} updated: ${S.length} sentences`);
