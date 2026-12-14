// Add (or update) the hand-written items in src/new-*.json (new-sentences.json, new-tasks.json, …) to sentences.json, after
// checking each one. Then run src/add-rules.mjs, src/add-lessons.mjs and src/add-topics.mjs to tag them.
//   node src/add-sentences.mjs
// Kinds of item (t):
//   (none)  one blank: cloze is the missing word, alts other accepted answers, opts 3 wrong ones, w the word card
//   "tf"    a change to make: from (the sentence shown), ask (what to do), pt (the result), cloze (the word to type)
//   "two"   two blanks: cloze and cloze2 (in sentence order), alts / alts2, hint / hint2 (shown under each box)
//   "tr"    translate the whole sentence: en (or es, with from "es") is the prompt, pt the answer, alts other accepted
//           sentences, focus the words that are the point (cloze is set to the first of them, for lists and links)
// dx = lesson days a sentence was written for (src/add-lessons.mjs adds them to d); g on a task = the topics it was written
// for (kept as gx; src/add-topics.mjs adds the rest), and its topics' lesson days go into dx.
// before = an id: a new item goes just before it in the order (where new sentences come from), not at the end. The words
// that whole-sentence translations need are taught this way (src/new-words.json), well before the translations.
// Then src/add-words.mjs works out the words each item teaches and each translation needs.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const S = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const TOPICS = Object.fromEntries(JSON.parse(readFileSync(new URL("topics.json", root), "utf8")).topics.map((t) => [t.id, t]));
// Every src/new-*.json (new-sentences.json, new-tasks.json, new-tasks-2.json…).
const NEW = readdirSync(new URL("src/", root)).filter((f) => /^new-.*\.json$/.test(f)).sort().flatMap((f) => JSON.parse(readFileSync(new URL("src/" + f, root), "utf8")));
const low = (s) => String(s).toLowerCase();
const inSentence = (pt, word) => new RegExp(`(^|[^\\p{L}])${String(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(pt);
const problems = [];
const seenIds = new Set();
for (const s of NEW) {
  const where = `${s.id} "${s.pt}"`, t = s.t || "";
  if (!/^f\d{4}$/.test(s.id) || seenIds.has(s.id)) problems.push(`${where}: bad or repeated id`);
  seenIds.add(s.id);
  if (!["", "tf", "two", "tr"].includes(t)) problems.push(`${where}: unknown t "${t}"`);
  if (!["A1", "A2", "B1"].includes(s.level)) problems.push(`${where}: level`);
  if (s.before && !/^f\d{4}$/.test(s.before)) problems.push(`${where}: before must be an id`);
  for (const k of ["pt", "en", "level", "why"]) if (!s[k]) problems.push(`${where}: missing ${k}`);
  for (const g of s.g || []) if (!TOPICS[g]) problems.push(`${where}: unknown topic ${g}`);
  if (t === "" ) {
    for (const k of ["cloze", "opts", "w"]) if (!s[k]) problems.push(`${where}: missing ${k}`);
    if (s.cloze && !inSentence(s.pt, s.cloze)) problems.push(`${where}: the missing word "${s.cloze}" isn't in the sentence`);
    if ((s.opts || []).length !== 3 || (s.opts || []).some((o) => low(o) === low(s.cloze) || (s.alts || []).some((a) => low(a) === low(o)))) problems.push(`${where}: opts must be 3 wrong answers`);
    if (s.w && (!s.w.root || !s.w.meaning || !s.w.pos || !s.w.form)) problems.push(`${where}: word card incomplete`);
  }
  if (t === "tf") {
    for (const k of ["ask", "from", "cloze"]) if (!s[k]) problems.push(`${where}: missing ${k}`);
    if (s.cloze && !inSentence(s.pt, s.cloze)) problems.push(`${where}: "${s.cloze}" isn't in the sentence`);
  }
  if (t === "two") {
    for (const k of ["cloze", "cloze2"]) if (!s[k]) problems.push(`${where}: missing ${k}`);
    if (s.cloze && s.cloze2) {
      const i1 = s.pt.search(new RegExp(`(^|[^\\p{L}])${s.cloze}($|[^\\p{L}])`, "u")), rest = s.pt.slice(i1 + s.cloze.length + 1);
      if (i1 < 0) problems.push(`${where}: "${s.cloze}" isn't in the sentence`);
      else if (!inSentence(rest, s.cloze2) && !inSentence(s.pt.slice(i1 + s.cloze.length), s.cloze2)) problems.push(`${where}: "${s.cloze2}" isn't after "${s.cloze}"`);
    }
  }
  if (t === "tr") {
    if (!Array.isArray(s.focus) || !s.focus.length) problems.push(`${where}: missing focus`);
    for (const f of s.focus || []) if (!inSentence(s.pt, f)) problems.push(`${where}: focus "${f}" isn't in the sentence`);
    if (s.from === "es" && !s.es) problems.push(`${where}: from es without es`);
  }
  for (const [ans, alts] of [[s.cloze, s.alts], [s.cloze2, s.alts2]]) if (ans && (alts || []).some((a) => low(a) === low(ans))) problems.push(`${where}: an alt repeats the answer`);
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
let added = 0, updated = 0;
for (const raw of NEW) {
  const s = Object.assign({}, raw);
  if (s.t === "tr") s.cloze = s.focus[0];
  if (s.t && s.g) {
    s.gx = s.g; delete s.g;
    const days = new Set([...(s.dx || []), ...s.gx.flatMap((g) => TOPICS[g].days || [])]);
    if (days.size) s.dx = [...days].sort((a, b) => a - b);
  }
  const before = s.before; delete s.before;
  const i = S.findIndex((x) => x.id === s.id);
  if (i >= 0) { S[i] = Object.assign({}, s, S[i].sp ? { sp: S[i].sp } : {}, S[i].d ? { d: S[i].d } : {}, S[i].g ? { g: S[i].g } : {}, S[i].lm !== undefined ? { lm: S[i].lm } : {}, S[i].vw ? { vw: S[i].vw } : {}); updated++; }
  else {
    const at = before ? S.findIndex((x) => x.id === before) : -1;
    if (at >= 0) S.splice(at, 0, s); else S.push(s);
    added++;
  }
}
writeFileSync(new URL("sentences.json", root), JSON.stringify(S));
console.log(`${added} added, ${updated} updated: ${S.length} sentences`);
