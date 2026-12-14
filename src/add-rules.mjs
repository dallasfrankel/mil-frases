// Tag each sentence's missing word with the Spanish → Portuguese rules from the course (Bora Falar Português) that it
// follows: Day 2's sound rules, Day 8's past-tense endings, Day 9's -aba → -ava and Day 11's -aje → -agem.
// The app shows them small above the sentence (rule only before you answer, the Spanish word after).
//   node src/add-rules.mjs      rewrites sentences.json in place, adding  sp: { r: [rule keys], es?: "...", pt?: "..." }
// es = the Spanish word in the same form, when there is a true cognate ("" when the stem differs and only the ending
// rule applies); pt = the Portuguese word to show next to it when it isn't the missing word itself (tava → estava).
// Rule keys and their labels live in src/page.html (SPANISH_RULES); keep the two lists in step.
import { readFileSync, writeFileSync } from "node:fs";

const W = {
  // h → f
  fala: ["habla", ["h-f"]], falando: ["hablando", ["h-f"]], falava: ["hablaba", ["h-f", "aba"]],
  façam: ["hagan", ["h-f"]], faço: ["hago", ["h-f"]], farei: ["haré", ["h-f", "e-ei"]], faria: ["haría", ["h-f"]],
  faz: ["hace", ["h-f"]], fazer: ["hacer", ["h-f"]], fazia: ["hacía", ["h-f"]], fez: ["hizo", ["h-f"]], fiz: ["hice", ["h-f"]],
  fizer: ["hacer", ["h-f"], "fazer"], fizeram: ["hicieron", ["h-f", "ie-e"]], fizesse: ["hiciese", ["h-f"]],
  fome: ["hambre", ["h-f"]], fervendo: ["hirviendo", ["h-f", "ie-e"]],
  // ll → ch
  acha: ["halla", ["ll-ch"]], acho: ["hallo", ["ll-ch"]],
  chama: ["llama", ["ll-ch"]], chamada: ["llamada", ["ll-ch"]], chamar: ["llamar", ["ll-ch"]], chamava: ["llamaba", ["ll-ch", "aba"]],
  chame: ["llame", ["ll-ch"]], chamem: ["llamen", ["ll-ch"]], chamou: ["llamó", ["ll-ch", "o-ou"]], chave: ["llave", ["ll-ch"]],
  chega: ["llega", ["ll-ch"]], chegamos: ["llegamos", ["ll-ch"]], chegar: ["llegar", ["ll-ch"]], chegasse: ["llegara", ["ll-ch"]],
  chego: ["llego", ["ll-ch"]], chegou: ["llegó", ["ll-ch", "o-ou"]], cheguem: ["lleguen", ["ll-ch"]], cheio: ["lleno", ["ll-ch", "n-"]],
  chorei: ["lloré", ["ll-ch", "e-ei"]], chova: ["llueva", ["ll-ch", "ue-o"]], chovendo: ["lloviendo", ["ll-ch", "ie-e"]],
  chover: ["llover", ["ll-ch"]], choveu: ["llovió", ["ll-ch", "io-eu"]],
  // j → lh
  alho: ["ajo", ["j-lh"]], coelho: ["conejo", ["n-", "j-lh"]], melhor: ["mejor", ["j-lh"]], melhore: ["mejore", ["j-lh"]],
  trabalha: ["trabaja", ["j-lh"]], trabalhavam: ["trabajaban", ["j-lh", "aba"]], trabalho: ["trabajo", ["j-lh"]],
  // pl / bl / fl → pr / br / fr
  emprego: ["empleo", ["pl-pr"]], prato: ["plato", ["pl-pr"]], prazer: ["placer", ["pl-pr"]], branco: ["blanco", ["bl-br"]],
  fraco: ["flaco", ["fl-fr"]], frete: ["flete", ["fl-fr"]],
  // n or l dropped between vowels
  areia: ["arena", ["n-"]], boa: ["buena", ["ue-o", "n-"]],
  avô: ["abuelo", ["ue-o", "l-"]], dói: ["duele", ["ue-o", "l-"]], doendo: ["doliendo", ["l-", "ie-e"]], voo: ["vuelo", ["ue-o", "l-"]],
  saída: ["salida", ["l-"]], sai: ["sale", ["l-"]], saí: ["salí", ["l-"]], saindo: ["saliendo", ["l-"]], sair: ["salir", ["l-"]],
  sairmos: ["salir", ["l-"], "sair"], saiu: ["salió", ["l-", "io-iu"]],
  // ue → o
  bom: ["bueno", ["ue-o"]], conta: ["cuenta", ["ue-o"]], encontra: ["encuentra", ["ue-o"]], dorme: ["duerme", ["ue-o"]],
  devolvo: ["devuelvo", ["ue-o"]], joga: ["juega", ["ue-o"]], joguem: ["jueguen", ["ue-o"]], mostra: ["muestra", ["ue-o"]],
  morro: ["muero", ["ue-o"]], novo: ["nuevo", ["ue-o"]], fora: ["fuera", ["ue-o"]], ovos: ["huevos", ["ue-o"]],
  prova: ["prueba", ["ue-o"]], sono: ["sueño", ["ue-o"]], torce: ["tuerce", ["ue-o"]], volta: ["vuelta", ["ue-o"]],
  volto: ["vuelvo", ["ue-o"]], vergonha: ["vergüenza", ["ue-o"]],
  // ie → e
  aberta: ["abierta", ["ie-e"]], alguém: ["alguien", ["ie-e"]], bem: ["bien", ["ie-e"]], começa: ["comienza", ["ie-e"]],
  comece: ["comience", ["ie-e"]], dentes: ["dientes", ["ie-e"]], derretendo: ["derritiendo", ["ie-e"]], devendo: ["debiendo", ["ie-e"]],
  entenda: ["entienda", ["ie-e"]], entendo: ["entiendo", ["ie-e"]], febre: ["fiebre", ["ie-e"]], medo: ["miedo", ["ie-e"]],
  morrendo: ["muriendo", ["ie-e"]], pé: ["pie", ["ie-e"]], perca: ["pierda", ["ie-e"]], perna: ["pierna", ["ie-e"]],
  quem: ["quien", ["ie-e"]], quer: ["quiere", ["ie-e"]], querem: ["quieren", ["ie-e"]], quero: ["quiero", ["ie-e"]],
  serra: ["sierra", ["ie-e"]], também: ["también", ["ie-e"]], tem: ["tiene", ["ie-e"]], tempo: ["tiempo", ["ie-e"]],
  tenta: ["tienta", ["ie-e"]], vem: ["viene", ["ie-e"]],
  // word endings (Day 2)
  localização: ["localización", ["cion"]], promoção: ["promoción", ["cion"]], recepção: ["recepción", ["cion"]],
  faculdade: ["facultad", ["dad"]], confortável: ["confortable", ["ble"]],
  opinião: ["opinión", ["on"]], razão: ["razón", ["on"]], reunião: ["reunión", ["on"]],
  amanhã: ["mañana", ["nh", "ana"]], manhã: ["mañana", ["nh", "ana"]], irmã: ["hermana", ["ana"]], senha: ["seña", ["nh"]],
  // -aje → -agem (Day 11)
  mensagem: ["mensaje", ["aje"]], passagem: ["pasaje", ["aje"]], passagens: ["pasajes", ["aje"]], viagem: ["viaje", ["aje"]],
  vantagem: ["ventaja", ["aje"]],
  // -aba → -ava (Day 9)
  brincava: ["", ["aba"]], comemorava: ["conmemoraba", ["aba"]], contava: ["contaba", ["aba"]], estava: ["estaba", ["aba"]],
  tava: ["estaba", ["aba"], "estava"], ficava: ["", ["aba"]], funcionava: ["funcionaba", ["aba"]], levava: ["llevaba", ["aba"]],
  odiava: ["odiaba", ["aba"]],
  // past tense (Day 8): -é → -ei (the future's -é → -ei too), -ó → -ou, -ió → -eu / -iu, -aron → -aram
  acabei: ["acabé", ["e-ei"]], acordei: ["", ["e-ei"]], amei: ["amé", ["e-ei"]], baixei: ["bajé", ["e-ei"]],
  combinei: ["combiné", ["e-ei"]], comprei: ["compré", ["e-ei"]], cortei: ["corté", ["e-ei"]], dancei: ["dancé", ["e-ei"]],
  deixei: ["dejé", ["e-ei"]], derrubei: ["derribé", ["e-ei"]], encontrei: ["encontré", ["e-ei"]], entrei: ["entré", ["e-ei"]],
  entrarei: ["entraré", ["e-ei"]], esperei: ["esperé", ["e-ei"]], experimentei: ["experimenté", ["e-ei"]], fiquei: ["", ["e-ei"]],
  ganhei: ["gané", ["e-ei"]], gastei: ["gasté", ["e-ei"]], joguei: ["jugué", ["e-ei"]], lavei: ["lavé", ["e-ei"]],
  levantei: ["levanté", ["e-ei"]], levei: ["llevé", ["e-ei"]], machuquei: ["", ["e-ei"]], morei: ["", ["e-ei"]],
  passei: ["pasé", ["e-ei"]], peguei: ["pegué", ["e-ei"]], puxei: ["", ["e-ei"]], queimei: ["quemé", ["e-ei"]],
  reservei: ["reservé", ["e-ei"]], tirei: ["tiré", ["e-ei"]], tomei: ["tomé", ["e-ei"]], viajei: ["viajé", ["e-ei"]],
  acabou: ["acabó", ["o-ou"]], acordou: ["", ["o-ou"]], adicionou: ["adicionó", ["o-ou"]], alugou: ["", ["o-ou"]],
  arrumou: ["", ["o-ou"]], atrasou: ["atrasó", ["o-ou"]], avisou: ["avisó", ["o-ou"]], chutou: ["", ["o-ou"]],
  cobrou: ["cobró", ["o-ou"]], começou: ["comenzó", ["o-ou"]], comprou: ["compró", ["o-ou"]], contou: ["contó", ["o-ou"]],
  convidou: ["", ["o-ou"]], custou: ["costó", ["o-ou"]], dançou: ["danzó", ["o-ou"]], deixou: ["dejó", ["o-ou"]],
  demorou: ["demoró", ["o-ou"]], ensinou: ["enseñó", ["o-ou"]], errou: ["erró", ["o-ou"]], experimentou: ["experimentó", ["o-ou"]],
  ficou: ["", ["o-ou"]], furou: ["", ["o-ou"]], gastou: ["gastó", ["o-ou"]], hospedou: ["hospedó", ["o-ou"]],
  jogou: ["jugó", ["o-ou"]], lembrou: ["", ["o-ou"]], levou: ["llevó", ["o-ou"]], ligou: ["", ["o-ou"]],
  mandou: ["mandó", ["o-ou"]], marcou: ["marcó", ["o-ou"]], pagou: ["pagó", ["o-ou"]], parou: ["paró", ["o-ou"]],
  passou: ["pasó", ["o-ou"]], pousou: ["posó", ["o-ou"]], quebrou: ["quebró", ["o-ou"]], rachou: ["", ["o-ou"]],
  roubou: ["robó", ["o-ou"]], sacou: ["sacó", ["o-ou"]], soltou: ["soltó", ["o-ou"]], terminou: ["terminó", ["o-ou"]],
  tirou: ["tiró", ["o-ou"]], tocou: ["tocó", ["o-ou"]], virou: ["", ["o-ou"]], visualizou: ["visualizó", ["o-ou"]],
  zoou: ["", ["o-ou"]],
  aconteceu: ["aconteció", ["io-eu"]], aprendeu: ["aprendió", ["io-eu"]], atendeu: ["atendió", ["io-eu"]], comeu: ["comió", ["io-eu"]],
  conheceu: ["conoció", ["io-eu"]], deu: ["dio", ["io-eu"]], esqueceu: ["", ["io-eu"]], percebeu: ["percibió", ["io-eu"]],
  perdeu: ["perdió", ["io-eu"]], valeu: ["valió", ["io-eu"]],
  caiu: ["cayó", ["io-iu"]], conseguiu: ["consiguió", ["io-iu"]], curtiu: ["", ["io-iu"]], dormiu: ["durmió", ["io-iu"]],
  pediu: ["pidió", ["io-iu"]], reuniu: ["reunió", ["io-iu"]], subiu: ["subió", ["io-iu"]], sumiu: ["", ["io-iu"]], viu: ["vio", ["io-iu"]],
  brigaram: ["", ["aron"]], voltaram: ["", ["aron"]],
  // added with the lesson sentences (src/new-sentences.json)
  partiu: ["partió", ["io-iu"]], pariu: ["parió", ["io-iu"]],
};
const KEYS = new Set(["h-f", "ll-ch", "j-lh", "pl-pr", "bl-br", "fl-fr", "n-", "l-", "ue-o", "ie-e", "cion", "dad", "ble", "on", "ana", "nh", "e-ei", "o-ou", "io-eu", "io-iu", "aron", "aba", "aje"]);

const file = new URL("../sentences.json", import.meta.url);
const S = JSON.parse(readFileSync(file, "utf8"));
const clozes = new Set(S.map((s) => s.cloze.toLowerCase()));
for (const [w, [, r]] of Object.entries(W)) {
  if (!clozes.has(w)) throw new Error(`"${w}" isn't a missing word in any sentence`);
  for (const k of r) if (!KEYS.has(k)) throw new Error(`unknown rule ${k} for ${w}`);
}
let n = 0;
for (const s of S) {
  delete s.sp;
  const t = W[s.cloze.toLowerCase()];
  if (!t) continue;
  s.sp = Object.assign({ r: t[1] }, t[0] ? { es: t[0] } : {}, t[2] ? { pt: t[2] } : {});
  n++;
}
writeFileSync(file, JSON.stringify(S));
console.log(`${n} of ${S.length} sentences tagged (${Object.keys(W).length} words)`);
