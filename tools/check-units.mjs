#!/usr/bin/env node
// 単元データの点検。単元を足したり直したりしたら実行する:  node tools/check-units.mjs
//
// 調べること:
//   - units/index.json の形（id の重なり、パートの番号、公開している単元のファイルがあるか）
//   - 公開している単元のデータの形（必須の項目、場面の数、小問の数とセクションごとの数、答えの番号）
//   - 漢字まじりの文（ja）と読み（kana）を突き合わせて、ふりがなを付けられるか
//   - 音声ファイルがあるか（ないものを一覧にする。仮データでは警告だけ）
//   - アプリ（app/app.js）が使う画面の文言が ui/strings.json にあるか
// 問題があれば終了コード 1 で終わる（警告だけなら 0）。

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { segment } from '../app/ruby.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];
const missingAudio = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

function readJSON(rel) {
  try {
    return JSON.parse(readFileSync(join(root, rel), 'utf8'));
  } catch (e) {
    err(rel, `読めない (${e.message})`);
    return null;
  }
}

const SECTIONS = ['vocab', 'expression', 'listening', 'reading'];
const TO = ['boss', 'coworker', 'close', 'customer'];
const SPEAKERS = ['A', 'B', 'C', 'D'];

function need(obj, keys, where) {
  for (const k of keys) {
    if (obj[k] === undefined || obj[k] === null || obj[k] === '') err(where, `${k} がない`);
  }
}

function checkJa(ja, kana, where) {
  if (!ja) return;
  if (!kana) { err(where, `kana がない（${ja}）`); return; }
  if (segment(ja, kana) === null) err(where, `ふりがなを付けられない: ja「${ja}」 kana「${kana}」`);
}

function checkAudio(path, where, draft) {
  if (!path) return;
  if (!existsSync(join(root, path))) {
    missingAudio.push(path);
    if (!draft) err(where, `音声ファイルがない: ${path}`);
  }
}

// ---------- 一覧 ----------
const index = readJSON('units/index.json');
const strings = readJSON('ui/strings.json');
if (index) {
  const partIds = new Set((index.parts || []).map((p) => p.id));
  const seen = new Set();
  for (const u of index.units || []) {
    const where = `units/index.json ${u.id}`;
    need(u, ['id', 'label', 'title_ja', 'title_ceb'], where);
    if (seen.has(u.id)) err(where, 'id が重なっている');
    seen.add(u.id);
    if (!partIds.has(u.part)) err(where, `part ${u.part} が parts にない`);
    if (u.published && !existsSync(join(root, 'units', `${u.id}.json`))) err(where, `公開になっているが units/${u.id}.json がない`);
  }

  // ---------- 公開している単元 ----------
  for (const u of (index.units || []).filter((x) => x.published)) {
    const rel = `units/${u.id}.json`;
    if (!existsSync(join(root, rel))) continue;
    const unit = readJSON(rel);
    if (!unit) continue;
    const draft = !!unit.draft;
    need(unit, ['id', 'part', 'title_ceb', 'title_ja', 'scenes', 'quiz'], rel);
    if (unit.id !== u.id) err(rel, `id「${unit.id}」が一覧の「${u.id}」と違う`);
    if (unit.part !== u.part) err(rel, `part ${unit.part} が一覧の ${u.part} と違う`);

    const scenes = unit.scenes || [];
    if (scenes.length !== 4) warn(rel, `場面が ${scenes.length} 個（目安は4）`);
    const sceneIds = new Set();
    scenes.forEach((sc, si) => {
      const w = `${rel} 場面${si + 1}(${sc.id})`;
      need(sc, ['id', 'title_ceb', 'title_ja', 'situation_ceb', 'dialogue'], w);
      if (sceneIds.has(sc.id)) err(w, 'id が重なっている');
      sceneIds.add(sc.id);
      (sc.dialogue || []).forEach((d, i) => {
        const wl = `${w} 会話${i + 1}`;
        need(d, ['speaker', 'ja', 'kana', 'romaji', 'ceb'], wl);
        if (!SPEAKERS.includes(d.speaker)) err(wl, `speaker「${d.speaker}」は A〜D のどれか`);
        if (sc.speakers && !sc.speakers[d.speaker]) warn(wl, `speakers に ${d.speaker} の名前がない`);
        checkJa(d.ja, d.kana, wl);
        checkAudio(d.audio, wl, draft);
      });
      const pairs = {};
      for (const e of sc.expressions || []) if (e.pair) pairs[e.pair] = (pairs[e.pair] || 0) + 1;
      for (const [k, n] of Object.entries(pairs)) if (n < 2) err(w, `言い方の pair「${k}」が1つしかない（並べて比べるので2つ以上いる）`);
      (sc.expressions || []).forEach((e, i) => {
        const wl = `${w} 言い方${i + 1}`;
        need(e, ['ja', 'kana', 'romaji', 'ceb'], wl);
        for (const k of e.to || []) if (!TO.includes(k)) err(wl, `to「${k}」は ${TO.join('・')} のどれか`);
        checkJa(e.ja, e.kana, wl);
        checkAudio(e.audio, wl, draft);
      });
      if (!(sc.notes_ceb || []).length) warn(w, '解説（notes_ceb）がない');
      if (sc.caution_ceb && !sc.safe_ceb) err(w, '注意（caution_ceb）があるのに、安全な言い方（safe_ceb）がない');
      (sc.vocab || []).forEach((v, i) => {
        const wl = `${w} 単語${i + 1}`;
        need(v, ['ja', 'kana', 'romaji', 'ceb'], wl);
        checkJa(v.ja, v.kana, wl);
      });
      if (!(sc.speaking || []).length) warn(w, '声に出す練習（speaking）がない');
      (sc.speaking || []).forEach((sp, i) => {
        const wl = `${w} 練習${i + 1}`;
        need(sp, ['prompt_ceb', 'answer_ja', 'answer_kana'], wl);
        checkJa(sp.answer_ja, sp.answer_kana, wl);
        checkAudio(sp.audio, wl, draft);
      });
    });

    const quiz = unit.quiz || [];
    if (quiz.length !== 8) warn(rel, `小問が ${quiz.length} 問（目安は8）`);
    const perSection = Object.fromEntries(SECTIONS.map((s) => [s, 0]));
    quiz.forEach((q, i) => {
      const w = `${rel} 小問${i + 1}`;
      need(q, ['section', 'choices', 'explanation_ceb'], w);
      if (!SECTIONS.includes(q.section)) err(w, `section「${q.section}」は ${SECTIONS.join('・')} のどれか`);
      else perSection[q.section]++;
      if (!q.question_ja && !q.question_ceb) err(w, 'question_ja も question_ceb もない');
      checkJa(q.question_ja, q.question_kana, w);
      checkJa(q.passage_ja, q.passage_kana, `${w} 本文`);
      const n = (q.choices || []).length;
      if (n < 2) err(w, '選択肢が2つ未満');
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= n) err(w, `answer ${q.answer} が選択肢の番号（0〜${n - 1}）にない`);
      (q.choices || []).forEach((c, k) => {
        if (c && typeof c === 'object') checkJa(c.ja, c.kana, `${w} 選択肢${k + 1}`);
        else if (/[㐀-鿿]/.test(c)) err(`${w} 選択肢${k + 1}`, `漢字があるので { "ja", "kana" } の形にする（${c}）`);
      });
      if (q.section === 'listening') {
        if (!q.audio && !(q.script || []).length) err(w, '聴解なのに audio も script もない');
        if (!(q.script || []).length) warn(w, '聴解の script（音声の文）がない。結果の画面に文が出ない');
        (q.script || []).forEach((l, k) => checkJa(l.ja, l.kana, `${w} 音声の文${k + 1}`));
        checkAudio(q.audio, w, draft);
      }
    });
    for (const s of SECTIONS) if (perSection[s] !== 2) warn(rel, `小問の ${s} が ${perSection[s]} 問（目安は2）`);
  }
}

// ---------- 画面の文言 ----------
if (strings) {
  const app = readFileSync(join(root, 'app/app.js'), 'utf8');
  const used = new Set([...app.matchAll(/\bt\('([a-z_]+)'/g)].map((m) => m[1]));
  for (const s of SECTIONS) used.add(`qsec_${s}`);
  for (const key of used) {
    if (!strings[key]) err('ui/strings.json', `「${key}」がない（app/app.js で使っている）`);
    else if (!strings[key].ceb) err('ui/strings.json', `「${key}」の ceb がない`);
  }
  for (const [key, v] of Object.entries(strings)) {
    if (key.startsWith('_')) continue;
    if (!v.en) warn('ui/strings.json', `「${key}」の en がない（ネイティブ確認用）`);
  }
}

// ---------- 結果 ----------
for (const w of warnings) console.log(`注意  ${w}`);
for (const e of errors) console.log(`問題  ${e}`);
if (missingAudio.length) {
  const uniq = [...new Set(missingAudio)];
  console.log(`音声ファイルがないもの ${uniq.length} 個（仮データの単元では、端末の読み上げで代わりに鳴らす）:`);
  for (const p of uniq) console.log(`  ${p}`);
}
console.log(errors.length ? `問題 ${errors.length} 件` : '問題なし');
process.exit(errors.length ? 1 : 0);
