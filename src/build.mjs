// Build the installable offline copy of Mil Frases at the repo root (served as a static site by GitHub Pages).
// src/page.html is the page exactly as published in Claude (https://claude.ai/artifact/F4RyzV8arhMYTGwUzeCHJ7),
// sentences.json the sentence list, course.json the 28-day course shown under Lessons. Run from the repo root: node src/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const page = readFileSync("src/page.html", "utf8");
const data = readFileSync("sentences.json", "utf8");
const course = readFileSync("course.json", "utf8");
const topics = readFileSync("topics.json", "utf8");
const version = createHash("sha1").update(page).update(data).update(course).update(topics).digest("hex").slice(0, 10);
const head = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0B7A57">
<meta name="mil-offline" content="1">
<meta name="mil-version" content="${version}">
<meta name="description" content="Brazilian Portuguese sentences, fill in the blank, with spaced repetition. Works offline.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-192.png">
<style>:root{color-scheme:light;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style>
</head><body>
`;
const tail = `
<script>if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));</script>
</body></html>
`;
writeFileSync("index.html", head + page + tail);
writeFileSync("manifest.webmanifest", JSON.stringify({
  name: "Mil Frases", short_name: "Mil Frases", description: "Brazilian Portuguese sentences with spaced repetition. Works offline.",
  start_url: "./", scope: "./", display: "standalone", orientation: "portrait",
  background_color: "#F3F7F5", theme_color: "#0B7A57", lang: "pt-BR",
  icons: [
    { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2));
writeFileSync("sw.js", `// Mil Frases offline cache, version ${version}
const CACHE = "mil-frases-${version}";
const CORE = ["./", "./index.html", "./sentences.json", "./course.json", "./topics.json", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("mil-frases-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // The app and its sentences: ask the server (revalidating, so a new version arrives on the next open), fall back to the cache when offline or slow.
    e.respondWith(Promise.race([fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" }), timeout(4000)])
      .then((r) => { if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html"))));
  } else if (/(^|\\.)fonts\\.(googleapis|gstatic)\\.com$/.test(url.hostname)) {
    // Fonts: cache on first use; offline falls back to the system font if they were never cached.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })));
  }
});
`);
writeFileSync("README.md", `# Mil Frases (offline)

Brazilian Portuguese sentences, fill in the blank, with spaced repetition. Installable and works offline.

- **App:** \`index.html\` (one file), cached by \`sw.js\` for offline use. Built from \`src/page.html\` by \`node src/build.mjs\`.
- **Lessons:** \`course.json\`: the 28-day course (Bora Falar Português), weeks → days → blocks, vocab, exercises, speak, chat. \`d\` on a sentence links it to lesson days (\`node src/add-lessons.mjs\`); new sentences for thin lessons are in \`src/new-sentences.json\` (\`node src/add-sentences.mjs\`).
- **Topics:** \`topics.json\`: families of topics (words, who's doing it, verbs and tenses, word forms, small words, Spanish traps, how people talk). They come into your rounds one at a time: \`start\` = the topics of the course's first four days, \`ladder\` = the order the rest come in (the next one once you've done 5 questions of the newest; a finished lesson brings in its topics, and the plan's focus is always in). Questions from topics you haven't reached wait, reviews too. \`g\` on a sentence = the topics its blank tests (\`node src/add-topics.mjs\`). The app also makes a word card per verb and person drills from the sentences' word cards. \`node src/topic-report.mjs\` prints the per-topic scores from the answers on Claude's computer, for the plan (\`plan.json\` there).
- **New task types:** \`src/new-tasks.json\`: \`t\` = \`tf\` (make a change), \`two\` (two blanks), \`tr\` (translate the whole sentence, from English or Spanish). Added with \`node src/add-sentences.mjs\`, then add-rules, add-lessons, add-topics, add-words.
- **Unlocked words:** a whole sentence to translate only comes up once you've unlocked every word in it: a question asked you for it (any form: comi unlocks comer), or it's on the word list of a lesson you've finished. Grammar words (articles, prepositions, pronouns, que, não…) don't count. \`node src/add-words.mjs\` writes \`lm\` (the words a question teaches) and \`vw\` (the words a translation needs, per accepted answer) into \`sentences.json\`, and \`vk\` (a lesson's words) into \`course.json\`; \`--report\` shows them all and any word nothing teaches. \`src/new-words.json\` teaches the words only translations used, each placed (\`before\`) ahead of the translations that need it.
- **Sentences:** \`sentences.json\`: an array of \`{ id, pt, en, cloze, alts?, opts, level, why, w, tip?, sp? }\`. \`sp\` = the course's Spanish → Portuguese rules the missing word follows (\`node src/add-rules.mjs\` adds them).
  \`cloze\` is the missing word, \`alts\` other accepted answers, \`why\` the explanation,
  \`w\` the word card (\`root, meaning, pos, form\`, and for verbs \`tense\` and \`forms\` for eu / você-ele / nós / vocês-eles).
- **Progress** stays in the browser on your device (localStorage). Use Settings → Export everything (JSON)
  to back it up or move it, and Import a backup to bring it back.
- **Icons:** \`python3 src/make-icons.py\`.
`);
console.log("offline build", version, "written");
