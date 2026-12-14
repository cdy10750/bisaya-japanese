# セブアノ語話者向け日本語アプリ — notes for Claude

## What this is
A Japanese course for Cebuano (Bisaya) speakers who work, or want to work, in Japan. Explanations and the UI are in Cebuano.
Spec: `docs/spec.md` (the owner's memo; decisions there win). Reuse from Real Life Bisaya: `docs/rlb-reuse.md`.
Reference app (read only, never change it): GitHub `cdy10750/real-life-bisaya`.

## Working rules
- Reply to the owner in Japanese. Write docs for the owner in Japanese; anything a native speaker must check also needs English.
- Content lives in data files, not in code: `units/index.json`, `units/<id>.json`, `ui/strings.json` (format: `docs/data-format.md`).
  Adding a unit must not need a code change.
- After changing unit data, run `node tools/check-units.mjs` (must say 問題なし).
  After changing `ui/strings.json` or unit titles, run `node tools/build-native-check.mjs`.
- Plain HTML/CSS/JS, no build step, no framework. Phone portrait first (check at iPhone size, no horizontal scroll).

## Polite and short forms (owner's instruction, 2026-12-14)
The learners pay to learn Japanese for work, so the difference between polite and short forms is taught from the start, with the reason
(the form shows the relationship; people do not say or show that a wrong form bothered them, so the learner cannot notice).
- Every unit: an intro that explains the culture behind its expressions; every scene: `caution_ceb` (what people think if you get it wrong);
  every expression: `to` (who it is for); at least one quiz question that makes the learner choose the form by who they talk to.
- The learner practises saying polite forms only. Short forms (`"warn": "casual"`) are for listening and recognising.
- Work and home near each other (owner, 2026-12-14): after a work unit, a home/daily-life unit teaches the same function (e.g. unit 1 → 1B),
  and its intro first says how it differs from the work unit and why. Home units: short forms for husband/wife and children are practised
  aloud (`"warn": "home"`); polite forms for the spouse's parents and neighbors. `to` values: boss, coworker, close, customer, family, inlaw, neighbor.

## Japanese translation of the Cebuano (owner's instruction, 2026-12-14)
The owner cannot read Cebuano, and some learners will want Japanese later. The 日本語 switch shows a Japanese translation under every Cebuano text.
- Every `X_ceb` field needs `X_trja` (same shape); every `ui/strings.json` key needs `ja`. Titles use `title_ja`.
- Kanji only from the elementary-school list (`tools/kyoiku-kanji.txt`, up to grade 6); every kanji gets furigana, written `漢字(かな)`.
  Anything else in hiragana. Short, easy sentences. `tools/check-units.mjs` enforces this (format: `docs/data-format.md`).

## Cebuano
- Before writing or checking any Cebuano, read the owner's reference notes on Google Drive (folder `1-H9JMYUR_uqaoBjkWG5x0tRAz668uth9`):
  first `00_native_corrections.md` (the wife's corrections win over the books), then `00_web_usage_evidence.md`, then the indexes and the dictionary
  (open files by the IDs in `00_file_map.md`).
- All Cebuano in the app is "not yet checked by a native speaker" until the owner says it was checked. Every Cebuano sentence must be checked
  by a native speaker before it is published (spec). Points the notes cannot settle go in `docs/native-check-questions.md` (English).
- Use Cebuano words, not English ones, where a Cebuano word exists (N096). Past tense with ni- (N262). No "po".

## Japanese audio
- Made with ElevenLabs `eleven_v4`, one male and one female voice (IDs in `units/index.json` → `audio`; the owner chose these on 2026-12-14).
  Ask the owner before making audio (it costs credits).
- Tool: `node tools/make-audio.mjs <unit-id>` lists what is missing; `--run` makes it (never remakes an existing file).
  In this cloud container run it with `NODE_USE_ENV_PROXY=1` (the proxy supplies the key).
- Who speaks: each scene's `voices` maps speakers to `m`/`f`. Unit 1: Tanaka = male, Sato = female, the learner uses the other voice.
- Unit data with `"draft": true` falls back to the device's text-to-speech when a file is missing; real data does not (same policy as Real Life Bisaya).
