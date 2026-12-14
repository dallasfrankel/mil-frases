// Link each sentence to the course lessons (Bora Falar Português, course.json) it practises, so that after a lesson
// the app can bring that lesson's sentences up next.
//   node src/add-lessons.mjs          rewrites sentences.json in place, setting  d: [day, ...]  (lesson days 1–28)
//   node src/add-lessons.mjs --report prints how many sentences each day gets, without writing
// A sentence belongs to a day when:
//   - the missing word is in that grammar (preterite → Day 8, imperfect → 9, present subjunctive → 16, …), from its word card;
//   - the missing word, or its root, is one of the day's words (course vocab), or a multi-word item appears in the sentence;
//   - the missing word follows a Day 2 Spanish → Portuguese rule (sp, from src/add-rules.mjs);
//   - the sentence uses the day's topic words (food, getting around, slang, fillers, nights out, swearing…).
// Checkpoint days (6, 13, 20, 27) aren't stored: the app uses the days of their week.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const S = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const C = JSON.parse(readFileSync(new URL("course.json", root), "utf8"));
const DAYS = C.weeks.flatMap((w) => w.days);
const low = (s) => String(s || "").toLowerCase();
const has = (text, phrase) => new RegExp(`(^|[^\\p{L}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(text);
const anyOf = (text, list) => list.some((p) => has(text, p));

// Day 2's rule keys (src/add-rules.mjs); the endings from Day 8/9/11 are matched by grammar or topic below.
const DAY2_RULES = new Set(["h-f", "ll-ch", "j-lh", "pl-pr", "bl-br", "fl-fr", "n-", "l-", "ue-o", "ie-e", "cion", "dad", "ble", "on", "ana", "nh"]);

// The day's vocabulary: single words match the missing word or its root; longer items match anywhere in the sentence.
const VOCAB = {};
for (const d of DAYS) {
  const items = [];
  for (const v of d.vocab || []) {
    for (let alt of String(v.pt).split(" / ")) {
      alt = low(alt).replace(/[…?!.]/g, "").replace(/\(.*?\)/g, "").replace(/^(o|a|os|as)\s+/, "").trim();
      if (alt && !/^(vou \+ verbo|me dá|eu vi ele)$/.test(alt)) items.push(alt);
    }
  }
  VOCAB[d.day] = items;
}
// Words too common to mean "this lesson" on their own.
const TOO_COMMON = new Set(["ir", "ter", "ver", "vir", "já", "aí", "então", "quando", "depois", "sempre", "agora", "também", "logo", "ainda", "pronto", "enquanto", "e aí", "beleza", "o fim de semana", "fim de semana", "amanhã"]);

const FOOD = ["café", "cafezinho", "almoço", "almoçar", "jantar", "janta", "padaria", "lanchonete", "prato", "salgado", "feijão", "frango", "suco", "gorjeta", "garçom", "leite", "cerveja", "pão", "queijo", "ovo", "ovos", "manteiga", "açúcar", "bolo", "sorvete", "sobremesa", "cardápio", "petisco", "melancia", "alho", "molho", "carne", "arroz", "salada", "coxinha", "açaí", "comida", "restaurante", "delícia", "gostoso", "gostosa", "pastel", "chope", "malpassada", "fruta", "mercado", "supermercado", "feira"];
const AROUND = ["perto", "longe", "direita", "esquerda", "reto", "esquina", "ônibus", "metrô", "rodoviária", "uber", "táxi", "trem", "avião", "voo", "estação", "aeroporto", "passagem", "motorista", "trânsito", "carro", "bicicleta", "ponto de ônibus", "puxe", "empurre", "assistir", "brincar", "chato", "chata", "parada", "embarque"];
const TEXTING = ["kkk", "kkkk", "rs", "vc", "tb", "tbm", "pq", "blz", "vlw", "tmj", "sdds", "mds", "zap", "áudio", "sumido", "sumida", "mensagem", "visualizou", "printar", "story"];
const OPINION = ["acho que", "acho", "acha", "achei", "sei lá", "a fim de", "que pena", "que saco", "saudade", "saudades", "falta de", "por gentileza", "gostaria", "poderia", "estranhar", "estranho", "vergonha", "curtir", "curti", "curtiu", "adoro", "odeio", "odiava", "depende"];
const REGIONAL = ["uai", "bah", "oxe", "oxente", "vixe", "mermão", "caraca", "maneiro", "maneira", "partiu", "arretado", "piá", "mainha", "painho", "topar", "topa", "guri", "guria", "tchê", "sotaque", "gíria"];
const SLANG = ["cara", "mano", "véi", "de boa", "fechou", "massa", "da hora", "valeu", "falou!", "falou,", "grana", "trampo", "trampando", "rolê", "treta", "bagulho", "zoar", "zoando", "zoou", "foi mal", "mó", "sacou", "galera", "mina", "bombando", "furada", "vazar", "bora", "tá ligado", "firmeza", "parça", "trouxa", "vaquinha", "rolando"];
const FILLERS = ["né", "tipo", ", sabe", "sabe?", "enfim", "pois é", "putz", "eita", "vixe", "sério", "jura", "mentira", "que isso", "imagina", "fala sério", "peraí", "será que", "nossa!", "nossa,"];
const NIGHTS = ["ficar com", "ficante", "namorar", "namorando", "namorado", "namorada", "noivo", "noiva", "dar em cima", "paquerar", "paquerando", "levar um fora", "levou um fora", "levei um fora", "balada", "boteco", "chope", "saideira", "ressaca", "crush", "encontro", "festa", "bar", "beber", "drinque", "solteiro", "solteira"];
const SWEAR = ["putz", "pô", "droga", "merda", "porra", "caralho", "pqp", "foda", "puto", "puta", "caramba", "encher o saco", "saco", "ferrar", "babaca", "otário", "bunda", "trouxa", "vacilão", "vacilou"];
const ROLEPLAY = ["moço", "moça", "cardápio", "engano", "trocar", "rachar", "racharam", "rachamos", "pix", "trabalha com", "emprego", "entrevista", "currículo", "chefe", "alô", "celular", "perdi", "roubaram", "farmácia", "médico", "médica", "remédio", "consulta", "aluguel", "fiador", "contrato", "você já foi", "faz quanto tempo", "como se diz", "mais devagar", "reserva", "hotel", "recepção", "check-in"];
const GREETINGS = ["oi", "olá", "e aí", "tudo bem", "tudo bom", "bom dia", "boa tarde", "boa noite", "tchau", "até logo", "até amanhã", "obrigado", "obrigada", "de nada", "por favor", "prazer", "desculpa", "com licença"];
const WEEKDAYS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira"];
const POSSESSIVE = ["dele", "dela", "deles", "delas", "meu", "minha", "meus", "minhas", "seu", "sua", "seus", "suas", "nosso", "nossa", "nossos", "nossas"];
const OBJECT_PRON = ["me", "te", "se", "lhe", "nos", "mim", "comigo", "contigo"];
const FALSE_FRIENDS = ["esquisito", "esquisita", "polvo", "borracha", "borrachas", "apelido", "sobrenome", "oficina", "escritório", "embaraçado", "embaraçada", "grávida", "propina", "gorjeta", "sobremesa"];

function daysFor(s) {
  const d = new Set(s.dx || []);              // the days a sentence was written for
  const pt = low(s.pt), cloze = low(s.cloze), w = s.w || {}, rootw = low(w.root), form = low(w.form), pos = low(w.pos);
  const word = (list) => list.includes(cloze) || list.includes(rootw);
  // vocabulary
  for (const [day, items] of Object.entries(VOCAB)) for (const it of items) {
    if (TOO_COMMON.has(it) || (day === "24" && it === "pegar")) continue;   // pegar (alguém) on Day 24; pegar o ônibus is Day 12
    if (it.includes(" ") ? has(pt, it) : cloze === it || rootw === it) d.add(+day);
  }
  // Day 1: greetings
  if (anyOf(pt, GREETINGS) && s.level === "A1") d.add(1);
  // Day 2: the Spanish → Portuguese rules
  if (s.sp && s.sp.r.some((k) => DAY2_RULES.has(k))) d.add(2);
  // Day 3: ser, estar, ficar; você / a gente; numbers and days
  if (["ser", "estar", "ficar"].includes(rootw) && !/spoken short form/.test(form)) d.add(3);
  if (/number/.test(pos) || word(WEEKDAYS) || ["você", "a gente", "vocês"].includes(cloze)) d.add(3);
  // Day 4: everyday verbs in the present, tem = hay, vou + verb, gostar de
  if (/^present,/.test(form) && ["falar", "comer", "beber", "morar", "trabalhar", "ter", "ir", "poder", "querer", "saber", "gostar", "vir", "ver"].includes(rootw)) d.add(4);
  if (cloze === "tem" && /\bhá|there (is|are)|\bhay\b/i.test(s.en + " " + (s.why || ""))) d.add(4);
  if (rootw === "gostar" || /after (vou|vai|vamos|vão)\b/.test(form)) d.add(4);
  // Day 5: contractions, à / pra, possessives, false friends
  if (/ \+ /.test(rootw) || ["à", "às", "pra", "pro"].includes(cloze) || word(POSSESSIVE) || word(FALSE_FRIENDS)) d.add(5);
  // Day 7: spoken short forms
  if (/spoken short form|spoken para|spoken form/.test(form) || ["tá", "tô", "cê", "tava", "né"].includes(cloze)) d.add(7);
  // Day 8 / 9: the two pasts
  if (/preterite/.test(form) && !/subjunctive/.test(form)) d.add(8);
  if (/imperfect/.test(form) && !/subjunctive/.test(form)) d.add(9);
  // Day 10: object pronouns and reflexives
  if (word(OBJECT_PRON) || /with se\b|reflexive|object (form|pronoun)/.test(form)) d.add(10);
  // Day 11: food, gender switches, -agem, -inho
  if (word(FOOD) || anyOf(pt, ["restaurante", "garçom", "cardápio", "a conta"]) || (s.sp && s.sp.r.includes("aje")) || /-?inho|-?zinho|diminutive/.test(form) || /(inho|inha|zinho|zinha)$/.test(cloze)) d.add(11);
  // Day 12: getting around; still / later / soon; false friends #2
  if (word(AROUND) || anyOf(pt, ["ônibus", "metrô", "uber", "táxi", "rodoviária", "aeroporto"]) || (rootw === "pegar" && !anyOf(pt, ["ficar", "alguém"]))) d.add(12);
  if (["ainda", "logo", "já já", "pronto"].includes(cloze)) d.add(12);
  // Day 14: texting
  if (anyOf(pt, TEXTING) || word(TEXTING)) d.add(14);
  // Day 15: future and 'would'
  if (/simple future|conditional|imperfect subjunctive/.test(form) || /after (vou|vai|vamos|vão)\b|ir \+/.test(form)) d.add(15);
  // Day 16 / 17 / 18
  if (/present subjunctive/.test(form)) d.add(16);
  if (/future subjunctive/.test(form)) d.add(17);
  if (/personal infinitive/.test(form)) d.add(18);
  // Day 19: opinions, feelings, polite
  if (anyOf(pt, OPINION) || ["achar", "curtir", "adorar", "odiar", "saudade", "estranhar", "vergonha"].includes(rootw)) d.add(19);
  // Day 21–26: regional slang, everyday slang, fillers, nights out, swearing, real-life situations
  if (anyOf(pt, REGIONAL) || (has(pt, "trem") && /minas/i.test(form + " " + (s.why || "") + " " + (s.tip || "")))) d.add(21);
  if (anyOf(pt, SLANG) || /slang/.test(form + " " + pos)) d.add(22);
  if (anyOf(pt, FILLERS) || /^nossa[,!]/.test(pt)) d.add(23);
  if (anyOf(pt, NIGHTS)) d.add(24);
  if (anyOf(pt, SWEAR)) d.add(25);
  if (anyOf(pt, ROLEPLAY)) d.add(26);
  return [...d].sort((a, b) => a - b);
}

const count = {};
for (const s of S) { const d = daysFor(s); delete s.d; if (d.length) s.d = d; for (const x of d) count[x] = (count[x] || 0) + 1; }
const none = S.filter((s) => !s.d).length;
if (process.argv.includes("--report")) {
  for (const d of DAYS) if (d.kind !== "checkpoint") console.log(`Day ${String(d.day).padStart(2)} ${String(count[d.day] || 0).padStart(4)}  ${d.title}`);
  console.log(`no lesson: ${none} of ${S.length}`);
} else {
  writeFileSync(new URL("sentences.json", root), JSON.stringify(S));
  console.log(`${S.length - none} of ${S.length} sentences linked to lessons`);
}
