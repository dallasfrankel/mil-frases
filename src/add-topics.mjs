// Tag each sentence with the grammar topics (topics.json) that its missing word tests, so the app can score you per
// topic and build a round of one topic. What counts is what you have to produce in the blank, not everything in the
// sentence: a sentence that happens to contain cafezinho but asks for vou says nothing about diminutives.
//   node src/add-topics.mjs           rewrites sentences.json in place, setting  g: [topic id, ...]
//   node src/add-topics.mjs --report  prints how many sentences each topic gets, without writing
//   node src/add-topics.mjs --show <topic>   lists that topic's missing words, to check the rules by eye
// gx = topics a sentence was written for (new task types in src/new-tasks.json); they're always kept.
import { readFileSync, writeFileSync } from "node:fs";
import { FOOD, AROUND, TEXTING, OPINION, REGIONAL, SLANG, FILLERS, NIGHTS, SWEAR, WEEKDAYS, POSSESSIVE, FALSE_FRIENDS } from "./word-lists.mjs";

const root = new URL("../", import.meta.url);
const S = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const TOPICS = JSON.parse(readFileSync(new URL("topics.json", root), "utf8")).topics;
const low = (s) => String(s || "").toLowerCase();
const has = (text, phrase) => new RegExp(`(^|[^\\p{L}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(text);

const QWORDS = ["que", "quem", "qual", "quais", "quanto", "quanta", "quantos", "quantas", "onde", "cadê", "como", "quando", "por que", "o que", "aonde"];
const NEGATIVES = ["nada", "nunca", "ninguém", "nenhum", "nenhuma", "jamais", "nem", "não", "tampouco"];
const CONNECT = ["mas", "porque", "então", "enquanto", "embora", "porém", "pois", "senão", "aliás", "todavia", "ou", "e", "nem", "se", "caso", "apesar"];
const TIME = ["já", "ainda", "logo", "depois", "antes", "cedo", "sempre", "agora", "ontem", "hoje", "amanhã", "já já", "mais tarde", "tarde", "enquanto", "nunca"];
const POLITE = ["gostaria", "poderia", "por favor", "com licença", "licença", "desculpa", "desculpe", "obrigado", "obrigada", "por gentileza", "de nada", "imagina"];
const SPOKEN = ["tô", "tá", "tava", "tavam", "cê", "cês", "pra", "pro", "pras", "pros", "tamo", "né"];
const PRON = ["me", "te", "lhe", "lhes", "nos", "se", "mim", "comigo", "contigo", "ti", "consigo"];
const TIMEWORDS = ["hora", "horas", "meia", "meio-dia", "meia-noite", "minuto", "minutos", "segundo", "semana", "mês", "ano", "dia", "dias"];
const FEEL = ["achar", "curtir", "adorar", "odiar", "saudade", "saudades", "estranhar", "vergonha", "chato", "chata", "triste", "feliz", "preocupado", "preocupada", "cansado", "cansada", "irritado", "irritada", "orgulhoso", "orgulhosa", "nervoso", "nervosa", "com medo", "medo"];
const one = (list) => (w) => list.includes(w);

function topicsFor(s) {
  const g = new Set(s.gx || []);
  const cloze = low(s.cloze), w = s.w || {}, rootw = low(w.root), form = low(w.form), pos = low(w.pos), pt = low(s.pt), why = low(s.why);
  const either = (list) => list.includes(cloze) || list.includes(rootw);
  const verb = pos === "verb";
  const subj = /subjunctive/.test(form);
  // verbs: now
  if (verb && ["ser", "estar", "ficar"].includes(rootw)) g.add("ser-estar");
  if (verb && /present/.test(form) && !subj) g.add("present");
  const goingTo = /after (vou|vai|vamos|vão)\b|ir \+|going to/.test(form) || (["vou", "vai", "vamos", "vão"].includes(cloze) && /going to|gonna/.test(low(s.en) + " " + form + " " + why));
  if (goingTo) g.add("going-to");
  if (/gerund/.test(form)) g.add("ongoing");
  if (verb && /^infinitive/.test(form) && !/personal/.test(form) && !goingTo) g.add("infinitive");
  if (/imperative|command/.test(form)) g.add("commands");
  // verbs: the past
  const pret = /preterite/.test(form) && !subj, impf = /imperfect/.test(form) && !subj;
  if (pret) g.add("preterite");
  if (impf) g.add("imperfect");
  if ((pret || impf) && /(^|[^\p{L}])(quando|enquanto)([^\p{L}]|$)/u.test(pt)) g.add("past-mix");
  // verbs: future, would, if
  if (/simple future|conditional/.test(form)) g.add("future-would");
  if (/present subjunctive/.test(form)) g.add("subj-present");
  if (/imperfect subjunctive/.test(form)) g.add("subj-if");
  if (/future subjunctive/.test(form)) g.add("subj-future");
  if (/personal infinitive/.test(form)) g.add("pers-inf");
  // who's doing it: the person of the verb in the blank (from its word card), or a subject pronoun as the blank
  if (verb && !/infinitive|gerund|participle|impersonal|no subject/.test(form)) {
    const f = form.replace(/\(.*?\)/g, " "), w = (x) => new RegExp(`(^|[^\\p{L}])${x}([^\\p{L}]|$)`, "u").test(f);
    if (w("a gente") || w("nós") || w("we")) g.add("us");
    else if (w("vocês") || w("eles") || w("elas") || w("they")) g.add("group");
    else if (w("você") || w("cê") || w("tu")) g.add("you");
    else if (w("eu")) g.add("me");
    else if (w("ele") || w("ela") || w("it")) g.add("someone");
  }
  if (["a gente", "nós"].includes(cloze)) g.add("us");
  if (["você", "cê"].includes(cloze)) g.add("you");
  if (["vocês", "eles", "elas"].includes(cloze)) g.add("group");
  // Spanish grammar traps (what the blank asks for is where Spanish structure leads you wrong)
  if (rootw === "gostar" || (["de", "do", "da", "dos", "das"].includes(cloze) && /gost\p{L}*\s+(de|do|da|dos|das)\b/u.test(pt))) g.add("tr-gostar");
  if (/(^|[^\p{L}])(estou|tô|está|tá|estava|tava|estamos|estão|tão|tamo|fiquei|ficou|fica)\s+com\s+(muita\s+|muito\s+|um pouco de\s+)?(fome|sede|frio|calor|sono|medo|pressa|vontade|preguiça|raiva|ciúme|ciúmes|dor)/u.test(pt)
    && (["estar", "ficar"].includes(rootw) || ["com", "fome", "sede", "frio", "calor", "sono", "medo", "pressa", "vontade", "preguiça"].includes(cloze))) g.add("tr-estar-com");
  if (goingTo) g.add("tr-ir-inf");
  if (pret && /\b(have|has|'ve|'s) (already |ever |never |just |not |been )?\p{L}+(ed|en|wn|ne|ght|ung|ade|aid|ard|eft|ost|ound|old|ot|et|ad|een|ept|un|ome)\b|\bhave you\b|\bhas (he|she|it)\b/u.test(low(s.en))) g.add("tr-perfect");
  if (["muito", "muita", "muitos", "muitas"].includes(cloze)) g.add("tr-muito");
  if (verb && rootw === "ficar") g.add("tr-ficar");
  const FLIPPED = ["leite", "sangue", "mel", "sal", "nariz", "costume", "sinal", "legume", "ponte", "árvore", "viagem", "dor", "cor", "mensagem", "garagem", "paisagem", "linguagem", "origem", "equipe", "massagem", "bagagem", "passagem", "homenagem", "coragem", "vantagem", "imagem", "margem", "tatuagem"];
  if ((["o", "a", "um", "uma", "esse", "essa", "este", "esta", "meu", "minha", "seu", "sua", "no", "na", "do", "da"].includes(cloze) && FLIPPED.some((n) => has(pt.slice(pt.indexOf(cloze)), cloze + " " + n)))) g.add("tr-gender");
  if ((cloze === "que" && /(^|[^\p{L}])o que([^\p{L}]|$)/u.test(pt)) || cloze === "o que") g.add("tr-que");
  // word forms
  if ((pos === "adjective" || pos === "pronoun") && /masculine|feminine|plural|to match/.test(form) && !POSSESSIVE.includes(cloze)) g.add("agreement");
  if ((pos === "noun" || pos === "adjective") && /plural/.test(form) && /(ões|ães|ãos|is|ns|eses|íses)$/.test(cloze)) g.add("plurals");
  if (/diminutive|augmentative/.test(form + " " + why) && /(inh[oa]s?|zinh[oa]s?|ão|ona|aço)$/.test(cloze)) g.add("diminutives");
  // small words
  if (pos === "contraction" || / \+ /.test(rootw)) g.add("contractions");
  if (["por", "para", "pra", "pro", "pros", "pras", "pela", "pelo", "pelas", "pelos"].includes(cloze)) g.add("por-para");
  if (pos === "preposition" && !["por", "para", "pra"].includes(cloze)) g.add("prepositions");
  if (PRON.includes(cloze) && pos === "pronoun" || /object (form|pronoun)|reflexive/.test(form)) g.add("pronouns");
  if (POSSESSIVE.includes(cloze)) g.add("possessives");
  if (pos === "question word" || (QWORDS.includes(cloze) && /\?/.test(s.pt))) g.add("questions");
  if (NEGATIVES.includes(cloze)) g.add("negatives");
  if (pos === "conjunction" || (["então", "enquanto", "embora"].includes(cloze) && pos !== "verb")) g.add("connectors");
  if (TIME.includes(cloze) && pos === "adverb") g.add("time-words");
  if (["melhor", "pior", "maior", "menor"].includes(cloze) || (["mais", "menos", "tão", "quanto"].includes(cloze) && /(^|[^\p{L}])(que|quanto|do que)([^\p{L}]|$)/u.test(pt.slice(pt.indexOf(cloze) + cloze.length)))) g.add("comparing");
  // Spanish traps
  if (s.sp && s.sp.r && s.sp.r.length) g.add("sp-rules");
  if (either(FALSE_FRIENDS) || /false friend/.test(why)) g.add("false-friends");
  // how people talk
  if (/spoken/.test(form) || SPOKEN.includes(cloze)) g.add("spoken");
  const fillerish = ["interjection", "expression", "adverb", "conjunction"].includes(pos) || /filler/.test(form);
  if ((fillerish && FILLERS.some((f) => low(f).replace(/[,?!]/g, "").trim() === cloze)) || (pos === "interjection" && !either(REGIONAL) && !either(SWEAR) && !either(TEXTING))) g.add("fillers");
  if (either(SLANG.map((x) => x.replace(/[!,]/g, ""))) || /slang/.test(form + " " + pos)) g.add("slang");
  if (either(REGIONAL)) g.add("regional");
  if (either(TEXTING)) g.add("texting");
  if (either(SWEAR)) g.add("swearing");
  if (either(POLITE) || /polite|softens/.test(form)) g.add("polite");
  // everyday words
  if (either(FOOD)) g.add("food");
  if (either(AROUND)) g.add("getting-around");
  if (either(NIGHTS)) g.add("nights-out");
  if (either(OPINION) || either(FEEL)) g.add("feelings");
  if (pos === "number" || either(WEEKDAYS) || (either(TIMEWORDS) && pos === "noun")) g.add("numbers-time");
  // Everyday words: a noun, adjective or adverb in the blank that no other topic covers.
  if (!g.size && ["noun", "adjective", "adverb"].includes(pos)) g.add("everyday-words");
  return TOPICS.map((t) => t.id).filter((id) => g.has(id));        // in topics.json order
}

const count = {};
for (const s of S) { const g = topicsFor(s); delete s.g; if (g.length) s.g = g; for (const x of g) count[x] = (count[x] || 0) + 1; }
// The new task types (two blanks, translations, changes) are spread through the list so they come up once you've met their
// topic a little, and never in a clump: a topic's tasks go after its 3rd, 5th, 7th… ordinary sentence when it has enough of
// them; otherwise they're spaced evenly from its 3rd ordinary sentence (or, with fewer, its first or its level's 60th
// sentence, whichever comes first) to the end.
{
  const plain = S.filter((s) => !s.t), tasks = S.filter((s) => s.t), after = new Map(), byTopic = new Map();
  for (const t of tasks.sort((a, b) => a.id.localeCompare(b.id))) { const main = (t.gx || t.g || [])[0]; if (!byTopic.has(main)) byTopic.set(main, []); byTopic.get(main).push(t); }
  for (const [main, list] of byTopic) {
    const spots = []; plain.forEach((s, i) => { if ((s.g || []).includes(main)) spots.push(i); });
    const enough = spots.length >= 2 + 2 * list.length;
    let levelStart = 0; { let n = 0; for (let i = 0; i < plain.length; i++) if (plain[i].level === list[0].level && ++n === 60) { levelStart = i; break; } }
    const start = spots.length >= 3 ? spots[2] : Math.min(spots.length ? spots[0] : Infinity, levelStart);
    const end = plain.length - 1;
    list.forEach((t, k) => {
      const at = enough ? spots[2 + 2 * k] : Math.round(start + ((end - start) * k) / list.length);
      if (!after.has(at)) after.set(at, []);
      after.get(at).push(t);
    });
  }
  const order = [];
  plain.forEach((s, i) => { order.push(s); for (const t of after.get(i) || []) order.push(t); });
  S.splice(0, S.length, ...order);
}
const none = S.filter((s) => !s.g);
const show = process.argv.indexOf("--show");
if (show > 0) {
  const id = process.argv[show + 1];
  for (const s of S.filter((x) => (x.g || []).includes(id))) console.log(`${s.id} ${s.cloze.padEnd(14)} ${s.w ? s.w.pos + " · " + s.w.form : ""} | ${s.pt}`);
} else if (process.argv.includes("--report")) {
  for (const t of TOPICS) console.log(`${String(count[t.id] || 0).padStart(4)}  ${t.id.padEnd(15)} ${t.name}`);
  console.log(`no topic: ${none.length} of ${S.length}`);
  if (process.argv.includes("--none")) for (const s of none) console.log(`  ${s.cloze.padEnd(14)} ${s.w ? s.w.pos + " · " + s.w.form : ""}`);
} else {
  writeFileSync(new URL("sentences.json", root), JSON.stringify(S));
  console.log(`${S.length - none.length} of ${S.length} sentences tagged with topics`);
}
