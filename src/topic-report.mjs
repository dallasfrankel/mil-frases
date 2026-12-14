// What your answers say, per topic: the numbers the app shows under Your topics, plus the misses themselves, so Claude can
// write the plan (DATA_DIR/plan.json, sent to the app with every sync). Concepts are judged on first sight (right the first
// time you see a new sentence); word topics on how many of the words you know. "⚠ only N new left" = write more for it.
//   node src/topic-report.mjs            the report, from ~/code/mil-frases-data (DATA_DIR to change it)
//   node src/topic-report.mjs --json     the same as JSON
// It runs the app's own scoring: the block between @insights-start and @insights-end in src/page.html.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const DATA_DIR = process.env.DATA_DIR || join(homedir(), "code", "mil-frases-data");
const page = readFileSync(new URL("src/page.html", root), "utf8");
const SENT = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const TOPICS = JSON.parse(readFileSync(new URL("topics.json", root), "utf8"));
const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found in page.html: " + a); return page.slice(i, j + b.length); };
// The app's helpers the block uses, taken from page.html as they are.
const helpers = [
  page.match(/^const norm = .*$/m)[0], page.match(/^const bare = .*$/m)[0],
  page.match(/^const offsetMs = .*$/m)[0], page.match(/^const dayNum = .*$/m)[0], page.match(/^const dayKey = .*$/m)[0],
  between("const ALSO_PORTUGUESE", "ALSO_PORTUGUESE.has(w)));"), between("function lettersOff", "\n}"),
].join("\n");
const ctx = vm.createContext({ BYID: {}, console });
vm.runInContext(helpers + "\n" + between("/* @insights-start */", "/* @insights-end */") +
  "\n;Object.assign(globalThis, { topicStats, topicStatus, seenBases, mistakeSummary, mistakeKind, generatedItems, TOPIC_STATES, MISTAKE_KINDS, FIRST_NEEDED, FIRST_WINDOW });", ctx);
const X = ctx;
for (const s of SENT) ctx.BYID[s.id] = s;
const GEN = X.generatedItems(SENT); for (const s of GEN) ctx.BYID[s.id] = s;

const progress = JSON.parse(readFileSync(join(DATA_DIR, "progress.json"), "utf8"));
const answers = existsSync(join(DATA_DIR, "answers")) ? readdirSync(join(DATA_DIR, "answers")).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
  .flatMap((f) => JSON.parse(readFileSync(join(DATA_DIR, "answers", f), "utf8")).e || []) : [];
const stats = X.topicStats(answers);
const items = {}; for (const s of [...SENT, ...GEN]) for (const g of s.g || []) (items[g] = items[g] || []).push(s);
const bases = X.seenBases(progress.c || {});
const rows = TOPICS.topics.filter((t) => (items[t.id] || []).length).map((t) => ({ t, ...X.topicStatus(t, items[t.id], progress.c || {}, stats[t.id], bases), kinds: stats[t.id] ? stats[t.id].kinds : {}, misses: stats[t.id] ? stats[t.id].misses : [] }));
const mistakes = X.mistakeSummary(answers);
const days = [...new Set(answers.map((e) => new Date(e.t - new Date(e.t).getTimezoneOffset() * 60000).toISOString().slice(0, 10)))];
const lessons = Object.entries(progress.ld || {}).filter(([, v]) => v[0]).map(([n, v]) => ({ day: +n, score: v[2], total: v[3] }));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ days, lessons, mistakes, topics: rows.map((r) => ({ id: r.t.id, group: r.t.group, name: r.t.name, words: r.words, state: r.state, progress: +r.progress.toFixed(2),
    firstSight: r.words ? undefined : { nailed: r.nailed, of: r.tried, total: r.n1 }, answers: r.n, score: +r.score.toFixed(2), left: r.left, size: r.size, kinds: r.kinds })) }, null, 1));
} else {
  const pct = (x) => Math.round(x * 100) + "%";
  const first = answers.filter((e) => e.k === "first");
  console.log(`Answers: ${answers.length} (${first.length} first tries, ${first.filter((e) => e.ok).length} right) over ${days.length} day(s): ${days.join(", ")}`);
  console.log(`Lessons done: ${lessons.map((l) => `Day ${l.day} (${l.score}/${l.total})`).join(", ") || "none"}`);
  console.log("\nWhy you miss:");
  for (const [k, x] of Object.entries(mistakes).sort((a, b) => b[1].n - a[1].n)) { const s = ctx.BYID[x.last.id]; console.log(`  ${String(x.n).padStart(3)}  ${X.MISTAKE_KINDS[k]}   latest: ${s ? s.cloze : "?"} ← "${x.last.a}"`); }
  for (const g of TOPICS.groups) {
    const rs = rows.filter((r) => r.t.group === g.id); if (!rs.length) continue;
    console.log(`\n${g.name}`);
    for (const r of rs) {
      const kinds = Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}×${n}`).join(" ");
      // concept: right first time in the last 10 first sightings; words: share of the words mastered
      const how = r.words ? `words ${Math.floor(r.have)}/${r.size}${r.n ? `, ${pct(r.score)} lately` : ""}` : r.tried ? `first sight ${r.nailed}/${r.tried} (${r.n1} total)` : "no first sightings";
      const low = !r.words && r.state !== "strong" && r.left < 2 * X.FIRST_WINDOW ? `  ⚠ only ${r.left} new left` : "";
      console.log(`  ${X.TOPIC_STATES[r.state].padEnd(14)} ${pct(r.progress).padStart(4)}  ${how.padEnd(30)} ${r.t.id.padEnd(15)} ${kinds}${low}`);
      if (r.state === "weak" || r.state === "mid") for (const m of r.misses.slice(-4)) { const s = ctx.BYID[m.id]; if (s) console.log(`        ✗ ${s.pt}  ← "${m.a}" (${m.kind}${m.first ? ", first sight" : ""})`); }
    }
  }
}
