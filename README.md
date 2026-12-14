# Mil Frases (offline)

Brazilian Portuguese sentences, fill in the blank, with spaced repetition. Installable and works offline.

- **App:** `index.html` (one file), cached by `sw.js` for offline use. Built from `src/page.html` by `node src/build.mjs`.
- **Sentences:** `sentences.json`: an array of `{ id, pt, en, cloze, alts?, opts, level, why, w, tip?, sp? }`. `sp` = the course's Spanish → Portuguese rules the missing word follows (`node src/add-rules.mjs` adds them).
  `cloze` is the missing word, `alts` other accepted answers, `why` the explanation,
  `w` the word card (`root, meaning, pos, form`, and for verbs `tense` and `forms` for eu / você-ele / nós / vocês-eles).
- **Progress** stays in the browser on your device (localStorage). Use Settings → Export everything (JSON)
  to back it up or move it, and Import a backup to bring it back.
- **Icons:** `python3 src/make-icons.py`.
