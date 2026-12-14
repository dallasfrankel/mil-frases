// Unlocked words: a whole sentence to translate (t "tr") only comes up once you've unlocked every word in it. A word is
// unlocked by a question that asked you for it (any form of it: comi unlocks comer) or by the word list of a lesson
// you've finished. This works out, once, which words each question teaches and each translation needs:
//   sentences.json  lm on every question that isn't a translation: the words its blank(s) teach
//                   vw on every translation: the words it needs, one list per accepted way of saying it (any one will do)
//   course.json     vk on every day: the words its word list teaches
// The app works out the generated questions itself: a verb's word card and person drills teach the verb, a re-asked
// sentence the word it asks for (folded with WORD_FAMILIES in src/page.html). A translation teaches nothing.
// A word is its dictionary form, in lower case with its accents: verbs as the infinitive (vai → ir), nouns and adjectives
// masculine singular (chata → chato, chaves → chave), the little words by family (WORD_FAMILIES: minha → meu, na → no,
// tô → estar). A form two verbs share (foi: ser or ir) needs either one ("ir|ser"). A translation only needs its content
// words: grammar words (GRAMMAR below: articles, prepositions, pronouns, que, não…) are what it practises. Names
// (capitalised mid-sentence), TV and WhatsApp don't count either.
//   node src/add-words.mjs             check, then write sentences.json and course.json
//   node src/add-words.mjs --report    also print what each translation needs, the words no question or lesson teaches,
//                                      and which translations are open now (from ~/code/mil-frases-data; DATA_DIR to change)
//   --dry                              don't write anything
// Run it after src/add-sentences.mjs (and add-rules, add-lessons, add-topics) whenever sentences or the course change.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const REPORT = process.argv.includes("--report");
const page = readFileSync(new URL("src/page.html", root), "utf8");
const S = JSON.parse(readFileSync(new URL("sentences.json", root), "utf8"));
const COURSE = JSON.parse(readFileSync(new URL("course.json", root), "utf8"));
const DAYS = COURSE.weeks.flatMap((w) => w.days);
const low = (x) => String(x || "").toLowerCase().normalize("NFC").trim();
const words = (x) => [...String(x || "").normalize("NFC").matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: m[0], at: m.index }));

/* ---------- the little words, as the app folds them (src/page.html) ---------- */
const FAMILIES = page.match(/^const WORD_FAMILIES = "([^"]+)";$/m)[1];
const FAMILY = {};
for (const g of FAMILIES.split("|")) { const [k, ...forms] = g.split(" "); for (const f of [k, ...forms]) FAMILY[f] = k.split("+"); }

/* ---------- verbs: every form → its infinitive ---------- */
// Irregular verbs: only these forms (no regular endings). Forms two verbs share (fui, foi: ser and ir) map to both.
const IRREGULAR = {
  ser: "sou és é somos são fui foste foi fomos foram era eras éramos eram serei será seremos serão seria serias seríamos seriam seja sejas sejamos sejam fosse fosses fôssemos fossem for fores formos forem sendo sido ser seres sermos serem",
  estar: "estou estás está estamos estão estive estiveste esteve estivemos estiveram estava estavas estávamos estavam estarei estará estaremos estarão estaria estaríamos estariam esteja estejas estejamos estejam estivesse estivéssemos estivessem estiver estivermos estiverem estando estar estarmos estarem",
  ter: "tenho tens tem temos têm tive tiveste teve tivemos tiveram tinha tinhas tínhamos tinham terei terá teremos terão teria teríamos teriam tenha tenhas tenhamos tenham tivesse tivéssemos tivessem tiver tivermos tiverem tendo tido ter termos terem",
  ir: "vou vais vai vamos vão fui foste foi fomos foram ia ias íamos iam irei irá iremos irão iria iríamos iriam vá vás fosse fosses fôssemos fossem for fores formos forem indo ido ir irmos irem",
  fazer: "faço fazes faz fazemos fazem fiz fizeste fez fizemos fizeram fazia fazias fazíamos faziam farei fará faremos farão faria faríamos fariam faça faças façamos façam fizesse fizéssemos fizessem fizer fizermos fizerem fazendo feito feita feitos feitas fazer fazermos fazerem",
  dizer: "digo dizes diz dizemos dizem disse disseste dissemos disseram dizia dizíamos diziam direi dirá diremos dirão diria diríamos diriam diga digas digamos digam dissesse dissessem disser disserem dizendo dito dita dizer dizermos dizerem",
  poder: "posso podes pode podemos podem pude pudeste pôde pudemos puderam podia podíamos podiam poderei poderá poderemos poderão poderia poderíamos poderiam possa possas possamos possam pudesse pudéssemos pudessem puder pudermos puderem podendo podido poder podermos poderem",
  querer: "quero queres quer queremos querem quis quiseste quisemos quiseram queria queríamos queriam quererei quererá quereria queira queiras queiramos queiram quisesse quiséssemos quisessem quiser quisermos quiserem querendo querido querer querermos quererem",
  saber: "sei sabes sabe sabemos sabem soube soubeste soubemos souberam sabia sabíamos sabiam saberei saberá saberia saiba saibas saibamos saibam soubesse soubéssemos soubessem souber soubermos souberem sabendo sabido saber sabermos saberem",
  ver: "vejo vês vê vemos veem vi viste viu vimos viram via víamos viam verei verá veremos verão veria veja vejas vejamos vejam visse víssemos vissem vir virmos virem vendo visto vista vistos vistas ver vermos verem",
  vir: "venho vens vem vimos vêm vim vieste veio viemos vieram vinha vínhamos vinham virei virá viremos virão viria venha venhas venhamos venham viesse viéssemos viessem vier viermos vierem vindo vir virmos virem",
  dar: "dou dás dá damos dão dei deste deu demos deram dava dávamos davam darei dará daremos darão daria dê dês deem desse déssemos dessem der dermos derem dando dado dada dar darmos darem",
  pôr: "ponho pões põe pomos põem pus puseste pôs pusemos puseram punha púnhamos punham porei porá poria ponha ponhas ponhamos ponham pusesse pusessem puser puserem pondo posto posta pôr pormos porem",
  trazer: "trago trazes traz trazemos trazem trouxe trouxeste trouxemos trouxeram trazia traziam trarei trará traria traga tragas tragamos tragam trouxesse trouxessem trouxer trouxerem trazendo trazido trazer trazermos trazerem",
  haver: "hei há havemos hão houve houveram havia haviam haverá haveria haja hajam houvesse houvessem houver houverem havendo havido haver",
  sair: "saio sais sai saímos saem saí saíste saiu saíram saía saías saíamos saíam sairei sairá sairia saia saias saiamos saiam saísse saíssem sair sairmos saírem saindo saído",
  cair: "caio cai caímos caem caí caiu caíram caía caíam cairá cairia caia caiam caísse cair caírem caindo caído",
  ler: "leio lês lê lemos leem li leu leram lia líamos liam lerei lerá leria leia leiam lesse ler lerem lendo lido",
  crer: "creio crê cremos creem cri creu creia creiam cresse crer crendo",
  rir: "rio ri rimos riem riu riram ria riam riria risse rir rindo",
};
// Regular verbs with a few irregular forms: these as well as the regular ones.
const EXTRA = {
  ouvir: "ouço ouça ouças ouçamos ouçam", pedir: "peço peça peças peçamos peçam", medir: "meço meça", perder: "perco perca percas percamos percam",
  dormir: "durmo durma durmas durmamos durmam", sentir: "sinto sinta sintas sintamos sintam", mentir: "minto minta mintam", preferir: "prefiro prefira prefiram",
  seguir: "sigo siga sigas sigamos sigam", conseguir: "consigo consiga consigas consigamos consigam", vestir: "visto vista", servir: "sirvo sirva sirvam",
  repetir: "repito repita", divertir: "divirto divirta", subir: "sobe sobem", fugir: "fujo foge fogem fuja", cobrir: "cubro cubra coberto", descobrir: "descubro descubra descoberto",
  abrir: "aberto aberta", escrever: "escrito escrita", pagar: "pago paga", ganhar: "ganho", gastar: "gasto", aceitar: "aceito", morrer: "morto morta",
  construir: "constróis constrói constroem construí", destruir: "destrói destroem destruí", odiar: "odeio odeias odeia odeiam odeie odeiem",
  passear: "passeio passeia passeiam passeie", valer: "valho vale valem valha", caber: "caibo coube caiba",
};
function regular(inf) {
  const m = /^(.+)(ar|er|ir)$/.exec(inf); if (!m) return [];
  const [, st, t] = m, f = [];
  const e = (s) => (t === "ar" ? s.replace(/c$/, "qu").replace(/g$/, "gu").replace(/ç$/, "c") : s);                        // ficar → fiqu-ei, chegar → chegu-e
  const ao = (s) => (t === "ar" ? s : s.replace(/gu$/, "g").replace(/c$/, "ç").replace(/g$/, "j"));                        // conhecer → conheç-o, seguir → seg-o
  const fut = ["ei", "ás", "á", "emos", "ão", "ia", "ias", "íamos", "iam", "", "es", "mos", "em"].map((x) => inf + x);
  if (t === "ar") f.push(...["o", "as", "a", "amos", "am", "aste", "ou", "aram", "ava", "avas", "ávamos", "avam", "asse", "asses", "ássemos", "assem", "ando", "ado", "ada", "ados", "adas"].map((x) => (x === "o" ? st : st) + x),
    ...["ei", "e", "es", "emos", "em"].map((x) => e(st) + x));
  else f.push(...["o", "a", "as", "amos", "am"].map((x) => ao(st) + x),
    ...(t === "er" ? ["es", "e", "emos", "em", "i", "este", "eu", "eram", "ia", "ias", "íamos", "iam", "esse", "esses", "êssemos", "essem", "endo", "ido", "ida", "idos", "idas"]
      : ["es", "e", "imos", "em", "i", "iste", "iu", "iram", "ia", "ias", "íamos", "iam", "isse", "isses", "íssemos", "issem", "indo", "ido", "ida", "idos", "idas"]).map((x) => st + x));
  return [...f, ...fut];
}
const VERB_OF = new Map();      // form → Set(infinitive)
const addVerb = (form, inf) => { const s = VERB_OF.get(form) || new Set(); s.add(inf); VERB_OF.set(form, s); };
const VERBS = new Set();
function learnVerb(inf) {
  inf = low(inf); if (VERBS.has(inf) || !/^\p{Ll}*(ar|er|ir|ôr)$/u.test(inf)) return; VERBS.add(inf);
  if (IRREGULAR[inf]) { for (const f of IRREGULAR[inf].split(" ")) addVerb(f, inf); return; }
  for (const f of regular(inf)) addVerb(f, inf);
  for (const f of (EXTRA[inf] || "").split(" ").filter(Boolean)) addVerb(f, inf);
}
for (const v of Object.keys(IRREGULAR)) learnVerb(v);

/* ---------- the dictionary: every word some question or lesson uses, with its part of speech ---------- */
const POS = new Map();          // word → Set(pos)
const addPos = (w, p) => { w = low(w); if (!w) return; const s = POS.get(w) || new Set(); s.add(p); POS.set(w, s); };
const CORPUS = new Map();       // a blank as written → its word card's root (cloze items), for forms the rules can't work out
for (const s of S) if (s.w && s.w.root) {
  const r = low(s.w.root);
  if (s.w.pos === "verb") { const v = low(words(r)[0].w); learnVerb(v); if (VERBS.has(v)) for (const f of s.w.forms || []) if (!/\s/.test(f)) addVerb(low(f), v); }   // chamar-se: chamar
  else if (!/[\s+]/.test(r)) addPos(r, s.w.pos);
  if (!/\s/.test(s.cloze) && !/[\s+]/.test(r)) { const m = CORPUS.get(low(s.cloze)) || new Map(); m.set(r, s.w.pos); CORPUS.set(low(s.cloze), m); }
}
// Lesson word lists: "o irmão / a irmã" is a pair (the second folds into the first); verbs are infinitives.
const PAIRS = new Map();        // feminine → masculine
const vocabParts = (pt) => String(pt).replace(/\([^)]*\)/g, " ").replace(/…|\.\.\./g, " ").split("/").map((x) => x.trim()).filter(Boolean);
for (const d of DAYS) for (const v of d.vocab || []) {
  const parts = vocabParts(v.pt), heads = parts.map((p) => words(p).map((x) => low(x.w)).filter((w) => !FAMILY[w]).pop()).filter(Boolean);
  if (heads.length === 2 && heads[0] !== heads[1]) PAIRS.set(heads[1], heads[0]);
  for (const p of parts) {
    const ws = words(p).map((x) => low(x.w));
    ws.forEach((x, k) => {
      if (k > 0 && /^(o|a|os|as|um|uma)$/.test(ws[k - 1])) addPos(x, "noun");                 // o trabalho: the noun
      else if (/(ar|er|ir)$/.test(x) && x.length > 3 && !POS.has(x) && !FAMILY[x] && !VERB_OF.has(x)) learnVerb(x);   // not quiser (querer)
      else if (!FAMILY[x] && !VERB_OF.has(x)) addPos(x, "vocab");
    });
  }
}
// Verbs that only come up in the translations still need their forms recognised (they show up as words nobody teaches).
const MORE_VERBS = "cozinhar fumar explicar bater mentir construir chorar provar dançar caminhar telefonar visitar deitar irritar incomodar arrumar botar conversar escutar olhar tornar apaixonar ajudar contar preocupar seguir sentir rolar concordar quebrar atrasar entediar comemorar experimentar tomar servir apertar nadar escolher entrar assistir jogar acontecer viver amar amar esquecer acabar acordar acreditar esperar viajar pagar perder pegar pedir mandar trabalhar dormir chover andar ligar comprar beber falar morar gostar ficar chegar começar terminar parar deixar encontrar achar entender passar descansar comer sair voltar virar chamar";
for (const v of MORE_VERBS.split(" ")) learnVerb(v);

/* ---------- one word, in its sentence → its key(s) ---------- */
const DETERMINERS = new Set("o a os as um uma uns umas meu minha meus minhas seu sua seus suas teu tua teus tuas nosso nossa nossos nossas esse essa esses essas este esta estes estas aquele aquela aqueles aquelas no na nos nas do da dos das pelo pela pelos pelas ao à aos às num numa de em com para pra por sem todo toda todos todas muito muita muitos muitas pouco pouca outro outra qualquer dele dela".split(" "));
const BEFORE_VERB = new Set("eu você vocês cê ele ela eles elas nós gente não me te se lhe já ainda nunca também só".split(" "));
// Settled by hand: a form → the word it is here (everywhere), and per sentence where context decides.
const FORM = {
  vendo: "ver", vimos: "ver", vista: "ver", visto: "ver", vir: "vir", favor: "favor", gosto: "gostar", sinto: "sentir", olha: "olhar", passa: "passar", ando: "andar",
  fim: "fim", sede: "sede", falta: "falta", volta: "volta", casa: "casa", jantar: "jantar", como: "como", acho: "achar",
};
// …and forms that always fold into a word, in a sentence or as a word card's root: irregular plurals, -inho and -ão.
const BASE = {
  boa: "bom", boas: "bom", bons: "bom", pais: "pai", meses: "mês", vezes: "vez", finais: "final", fins: "fim", cães: "cachorro", tv: null, pó: "pó",
  aviões: "avião", alemães: "alemão", mãos: "mão", animais: "animal", hotéis: "hotel", difíceis: "difícil", azuis: "azul", homens: "homem", países: "país",
  limões: "limão", estações: "estação", capitães: "capitão", papéis: "papel", anéis: "anel", pastéis: "pastel", lençóis: "lençol", fáceis: "fácil", úteis: "útil",
  jovens: "jovem", nuvens: "nuvem", ingleses: "inglês", incríveis: "incrível", reais: "real", jornais: "jornal", agorinha: "agora", favorzinho: "favor", cafezinho: "café",
  pouquinho: "pouco", rapidinho: "rápido", tudinho: "tudo", amiguinho: "amigo", mãezinha: "mãe", pãozinho: "pão", mãozinha: "mão", pezinho: "pé", coraçãozinho: "coração",
  cachorrinho: "cachorro", devagarinho: "devagar", cedinho: "cedo", pertinho: "perto", baixinho: "baixo", bonitinho: "bonito", pequenininho: "pequeno", jogaço: "jogo", caríssima: "caro",
  carrão: "carro", gatão: "gato", festão: "festa", copão: "copo", cervejinha: "cerveja", empreguinho: "emprego", casinha: "casa", gatinho: "gato", filhinho: "filho",
  bolinho: "bolo", beijinho: "beijo", jeitinho: "jeito", minutinho: "minuto", presentinho: "presente", bora: "bora", né: "né", whats: null, whatsapp: null, quê: "que", junto: "junto", juntos: "junto",
};
const PER_ITEM = {
  f9191: { desse: "dar" },              // E se a gente desse uma volta?
  f9248: { acordo: "acordo" },          // Estou de acordo com você
};
// Grammar words don't count: what a translation practises is putting them together (articles, prepositions and their
// contractions, pronouns, possessives, this and that, quantity words, conjunctions, question words, não, here and there).
const GRAMMAR = new Set(`o um no do ao pelo dele nele nesse neste naquele desse deste daquele ele você meu seu teu nosso esse este aquele
  muito pouco todo outro tanto quanto algum nenhum mesmo qual para em a de com por sem sobre até entre contra desde após
  eu me te se lhe lhes nos nós mim ti si comigo contigo conosco gente isso isto aquilo disso disto nisso nisto daquilo naquilo daqui
  tudo nada algo alguém ninguém cada qualquer vários e ou mas que quê porque pois quando como enquanto então quem onde aonde
  não nem sim mais menos tão aqui aí lá ali cá tal`.split(/\s+/));
// Adjectives: their other forms fold into these (chata, chatos → chato), with the ones the word cards call adjectives.
const ADJ = new Set(`gelado barato engraçado animado lindo frio ótimo novo chato curto cansativo fechado aberto claro maravilhoso caro pesado
  pequeno delicioso gostoso bravo irritado calado quieto pronto chateado resfriado gripado cansado bonito vermelho brasileiro atrasado
  perdido famoso nervoso estranho esquisito importante público inteiro rápido raro antigo grosso pacífico sumido ocupado preocupado
  apaixonado casado molhado gelado tranquilo embaraçado`.split(/\s+/));
for (const [w, p] of POS) if (p.has("adjective") || p.has("participle")) ADJ.add(w);
const COPULA = new Set(["estar", "ficar", "ser", "parecer", "andar", "continuar", "virar"]);
const IS_VERB = (w) => VERB_OF.has(w);
function nounCands(w) {
  const out = new Set(), has = (x) => POS.has(x);
  if (has(w)) out.add(w);
  for (const [r, p] of CORPUS.get(w) || []) if (p !== "verb") out.add(r);
  const tries = [];
  if (/ões$|ães$|ãos$/.test(w)) tries.push(w.replace(/(ões|ães|ãos)$/, "ão"));
  if (/éis$/.test(w)) tries.push(w.replace(/éis$/, "el")); if (/óis$/.test(w)) tries.push(w.replace(/óis$/, "ol")); if (/ais$/.test(w)) tries.push(w.replace(/ais$/, "al"));
  if (/eis$/.test(w)) tries.push(w.replace(/eis$/, "il"), w.replace(/eis$/, "el")); if (/ns$/.test(w)) tries.push(w.replace(/ns$/, "m"));
  if (/[rzs]es$/.test(w)) tries.push(w.slice(0, -2)); if (/s$/.test(w)) tries.push(w.slice(0, -1));
  let found = false;
  for (const x of tries) if (has(x) || ADJ.has(x)) { out.add(x); found = true; break; }
  // a plain -os / -as plural of a word no dictionary has (sapatos → sapato)
  if (!found && !out.size && /[oa]s$/.test(w) && w.length >= 5 && !IS_VERB(w)) { tries.unshift(w.slice(0, -1)); out.add(w.slice(0, -1)); }
  // feminine → masculine: adjectives (chata → chato) and the nouns a lesson pairs (irmã → irmão)
  for (const x of [w, ...tries]) {
    const m = PAIRS.get(x) || (/ã$/.test(x) ? x.replace(/ã$/, "ão") : /ora$/.test(x) ? x.replace(/a$/, "") : /esa$/.test(x) ? x.replace(/esa$/, "ês") : /a$/.test(x) ? x.replace(/a$/, "o") : null);
    if (m && m !== x && (PAIRS.get(x) === m || ADJ.has(m))) { out.delete(x); out.add(m); }
  }
  for (const x of [w, ...tries]) if (ADJ.has(x)) { out.clear(); out.add(x); break; }
  return [...out].map((x) => (FAMILY[x] ? FAMILY[x].join("+") : x));
}
const UNKNOWN = new Map(), CHOICES = new Map();
function keyOf(toks, i, id) {
  const raw = toks[i].w, w = low(raw), prev = i > 0 ? low(toks[i - 1].w) : "", next = toks[i + 1] ? low(toks[i + 1].w) : "";
  if (i > 0 && /^\p{Lu}/u.test(raw) && !toks[i].start) return [];                           // a name
  const by = (PER_ITEM[id] || {})[w] ?? FORM[w] ?? BASE[w];
  if (by === null) return [];
  if (by) return [by];
  if (w === "nos" && IS_VERB(next) && !POS.has(next)) return ["nos"];                    // nos perdemos: us
  if (w === "tão" && (/ndo$/.test(next) || next === "com")) return ["estar"];             // vocês tão com fome: estão
  if (FAMILY[w]) return FAMILY[w];
  if (GRAMMAR.has(w) && !(IS_VERB(w) && BEFORE_VERB.has(prev))) return [w];            // não entre: the verb
  let nouns = nounCands(w);
  const verbs = [...(VERB_OF.get(w) || [])].sort();
  for (const [r, p] of CORPUS.get(w) || []) if (p === "verb" && VERBS.has(r) && !verbs.includes(r)) verbs.push(r);
  // a participle after estar, ficar, ser…: the adjective (tá irritada → irritado)
  const after = VERB_OF.get(prev) || (FAMILY[prev] ? new Set(FAMILY[prev]) : null);
  if (/[ai]d[oa]s?$/.test(w) && IS_VERB(w) && after && [...after].some((v) => COPULA.has(v))) return [w.replace(/s$/, "").replace(/a$/, "o")];
  // a determiner before it (not nos, nor o / a as a pronoun: eu a vi): a noun or adjective, even where a verb has the same
  // form (do jogo, da comida)
  const prev2 = i > 1 ? low(toks[i - 2].w) : "";
  const det = DETERMINERS.has(prev) && prev !== "nos" && !(/^(o|a|os|as)$/.test(prev) && BEFORE_VERB.has(prev2));
  if (!nouns.length && verbs.length && det && !/^(de|em|com|para|pra|por|sem)$/.test(prev) && !VERBS.has(w)) nouns = [w.replace(/s$/, "")];
  if (nouns.length && verbs.length) {
    const pick = det || IS_VERB(prev) ? nouns : BEFORE_VERB.has(prev) || prev === "nos" || (toks[i].start && !String(id).startsWith("day")) ? [verbs.join("|")] : null;
    CHOICES.set(`${w} (${prev || "start"} _)`, pick ? pick.join(" ") : `?? ${nouns.join("/")} or ${verbs.join("/")}`);
    return pick || nouns;
  }
  if (verbs.length) return [verbs.join("|")];
  if (nouns.length) return [nouns[0]];
  UNKNOWN.set(w, (UNKNOWN.get(w) || 0) + 1);
  return [w];
}
function keysOf(text, id) {
  const toks = words(text);
  toks.forEach((t, k) => { t.start = k === 0 || /[.!?…]\s*["“]?$/.test(String(text).slice(0, t.at)); });
  // a spoken form unfolds first (tô → estou), so its word is the full form's
  return [...new Set(toks.flatMap((t, k) => keyOf(toks, k, id)))].sort();
}
// The words a blank teaches: its word card's root when it has one (the root is the dictionary word, read in context),
// else the blank as it stands in its sentence.
function rootKeys(root, pos) {
  return words(root).flatMap(({ w }, k) => {
    const r = low(w);
    if (BASE[r] !== undefined) return BASE[r] ? [BASE[r]] : [];
    if (pos === "verb" && k === 0) return [r];
    if (r === "nos" && pos === "pronoun") return ["nos"];
    if (FAMILY[r]) return FAMILY[r];
    if (PAIRS.has(r)) return [PAIRS.get(r)];
    const m = r.replace(/a$/, "o"); if (/adjective|participle/.test(pos) && m !== r && ADJ.has(m)) return [m];
    return [r];
  });
}
function blankKeys(s, form, root) {
  if (root && !/[+]|\s/.test(root)) {
    const keys = rootKeys(root, s.w && s.w.pos);
    // a blank of two words (estava dormindo) teaches both
    return [...new Set([...keys, ...(/\s/.test(form) ? blankKeys(s, form) : [])])].sort();
  }
  const at = words(s.pt).findIndex((t) => low(t.w) === low(String(form).split(/\s+/)[0]));
  if (at < 0) return keysOf(form, s.id);
  const toks = words(s.pt); toks.forEach((t, k) => { t.start = k === 0 || /[.!?…]\s*$/.test(s.pt.slice(0, t.at)); });
  const n = words(form).length;
  return [...new Set(toks.slice(at, at + n).flatMap((t, k) => keyOf(toks, at + k, s.id)))].sort();
}

/* ---------- work it all out ---------- */
const lm = {}, vw = {}, vk = {};
for (const s of S) {
  if (s.t === "tr") {
    const sets = [...new Set([s.pt, ...(s.alts || [])].map((v) => keysOf(v, s.id).filter((k) => !GRAMMAR.has(k)).join(" ")))].map((x) => x.split(" ").filter(Boolean));
    // only the smallest: a way of saying it that needs every word another one needs, and more, never decides
    vw[s.id] = sets.filter((a) => !sets.some((b) => b !== a && b.length < a.length && b.every((k) => a.includes(k)))).map((x) => x.join(" "));
  } else if (s.t === "two") lm[s.id] = [...new Set([...blankKeys(s, s.cloze), ...blankKeys(s, s.cloze2)])].join(" ");
  else lm[s.id] = blankKeys(s, s.cloze, s.w && s.w.root).join(" ");
}
for (const d of DAYS) vk[d.day] = [...new Set((d.vocab || []).flatMap((v) => vocabParts(v.pt).flatMap((p) => keysOf(p, "day" + d.day))))].sort().join(" ");

/* ---------- what teaches what: the app's generated questions too ---------- */
const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found in page.html: " + a); return page.slice(i, j + b.length); };
const helpers = [page.match(/^const norm = .*$/m)[0], page.match(/^const bare = .*$/m)[0], between("const ALSO_PORTUGUESE", "ALSO_PORTUGUESE.has(w)));"), between("function lettersOff", "\n}")].join("\n");
const ctx = vm.createContext({ BYID: {}, console });
vm.runInContext(helpers + "\n" + between("/* @insights-start */", "/* @insights-end */") + "\n;Object.assign(globalThis, { generatedItems, wordKeys, itemTeaches });", ctx);
const SL = S.map((s) => Object.assign({}, s, s.t === "tr" ? { vw: vw[s.id] } : { lm: lm[s.id] }));
const GEN = ctx.generatedItems(SL);
const TEACH = new Map();        // key → what teaches it
const teach = (k, by) => { if (!TEACH.has(k)) TEACH.set(k, []); TEACH.get(k).push(by); };
for (const s of [...SL, ...GEN]) for (const k of ctx.itemTeaches(s)) teach(k, s.id);
for (const d of DAYS) for (const k of vk[d.day].split(" ").filter(Boolean)) teach(k, "Day " + d.day);
const taught = (k) => k.split("|").some((x) => TEACH.has(x));

/* ---------- checks ---------- */
const never = new Map();        // a word a translation needs that nothing teaches → the translations
for (const s of S) if (s.t === "tr") {
  const best = vw[s.id].map((v) => v.split(" ").filter((k) => !taught(k))).sort((a, b) => a.length - b.length)[0];
  for (const k of best) never.set(k, [...(never.get(k) || []), s.id]);
}
if (REPORT) {
  console.log("\n=== Chosen by context (noun or verb) ===\n" + [...CHOICES].map(([k, v]) => `${k} → ${v}`).join("\n"));
  console.log("\n=== Words not in any dictionary (kept as written) ===\n" + [...UNKNOWN].map(([w, n]) => `${w}:${n}`).join(" "));
  console.log("\n=== Each translation: the words it needs (one line per way of saying it; * = nothing teaches it) ===");
  for (const s of S) if (s.t === "tr") console.log(`${s.id} ${s.pt}\n   ` + vw[s.id].map((v) => v.split(" ").map((k) => (taught(k) ? k : k + "*")).join(" ")).join("\n   "));
  console.log("\n=== Words translations need that no question or lesson teaches ===\n" + [...never].sort((a, b) => b[1].length - a[1].length).map(([k, ids]) => `${k}: ${ids.join(" ")}`).join("\n"));
  const dir = process.env.DATA_DIR || join(homedir(), "code", "mil-frases-data");
  if (existsSync(join(dir, "progress.json"))) {
    const p = JSON.parse(readFileSync(join(dir, "progress.json"), "utf8")), BY = Object.fromEntries([...SL, ...GEN].map((s) => [s.id, s]));
    const U = new Set();
    for (const id of Object.keys(p.c || {})) for (const k of BY[id] ? ctx.itemTeaches(BY[id]) : []) U.add(k);
    for (const [n, v] of Object.entries(p.ld || {})) if (v[0]) for (const k of (vk[n] || "").split(" ").filter(Boolean)) U.add(k);
    const open = (s) => vw[s.id].some((v) => v.split(" ").every((k) => k.split("|").some((x) => U.has(x))));
    const trs = S.filter((s) => s.t === "tr"), o = trs.filter(open);
    console.log(`\n=== From your progress: ${U.size} words unlocked; ${o.length} of ${trs.length} translations open ===`);
    console.log(o.map((s) => `  ${s.id} ${s.pt}`).join("\n"));
    const miss = new Map();
    for (const s of trs.filter((x) => !open(x))) { const m = vw[s.id].map((v) => v.split(" ").filter((k) => !k.split("|").some((x) => U.has(x)))).sort((a, b) => a.length - b.length)[0]; if (m.length === 1) miss.set(m[0], (miss.get(m[0]) || 0) + 1); }
    console.log("One word away (that word: how many it would open): " + [...miss].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", "));
  }
}
const nNever = [...never.values()].reduce((a, b) => a + b.length, 0);
console.log(`${Object.keys(vw).length} translations, ${Object.keys(lm).length} questions, ${DAYS.length} days. ${TEACH.size} words taught. ` +
  `${never.size} words that translations need aren't taught anywhere (${new Set([...never.values()].flat()).size} translations wait on them)${REPORT ? "" : "; --report lists them"}.`);
if (!process.argv.includes("--dry")) {
  for (const s of S) { if (s.t === "tr") { s.vw = vw[s.id]; delete s.lm; } else { s.lm = lm[s.id]; delete s.vw; } }
  for (const d of DAYS) d.vk = vk[d.day];
  writeFileSync(new URL("sentences.json", root), JSON.stringify(S));
  writeFileSync(new URL("course.json", root), JSON.stringify(COURSE));
}
