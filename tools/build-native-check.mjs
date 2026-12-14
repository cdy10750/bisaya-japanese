#!/usr/bin/env node
// ネイティブに確認してもらうセブアノ語の一覧 docs/native-check.md を作る:  node tools/build-native-check.mjs
// 画面の文言（ui/strings.json）と単元・パートの名前（units/index.json）を、英語と日本語を添えて並べる。
// 単元の中身（units/unit-XX.json）は、本番のデータが確認済みで届く前提なので、ここには入れない。
// 文言や単元の名前を直したら、作り直す。

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const strings = JSON.parse(readFileSync(join(root, 'ui/strings.json'), 'utf8'));
const index = JSON.parse(readFileSync(join(root, 'units/index.json'), 'utf8'));
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');

const out = [];
out.push('# Cebuano to check (ネイティブ確認の一覧)');
out.push('');
out.push('This file is made by `node tools/build-native-check.mjs` from `ui/strings.json` and `units/index.json`. Do not edit it by hand.');
out.push('None of the Cebuano below has been checked by a native speaker yet. Words in {braces} are filled in by the app (numbers, names).');
out.push('');
out.push('このファイルは `node tools/build-native-check.mjs` で作る。手で直さない。下のセブアノ語はすべてネイティブ未確認。');
out.push('');
out.push('## 1. Words on the screens (画面の文言)');
out.push('');
out.push('| key | Cebuano | English | 日本語 |');
out.push('| --- | --- | --- | --- |');
for (const [key, v] of Object.entries(strings)) {
  if (key.startsWith('_')) continue;
  out.push(`| ${key} | ${cell(v.ceb)} | ${cell(v.en)} | ${cell(v.ja)} |`);
}
out.push('');
out.push('## 2. Names of the parts (パートの名前)');
out.push('');
out.push('| part | Cebuano | English | 日本語 |');
out.push('| --- | --- | --- | --- |');
for (const p of index.parts) out.push(`| ${p.id} | ${cell(p.title_ceb)} | ${cell(p.title_en)} | ${cell(p.title_ja)} |`);
out.push('');
out.push('## 3. Names of the lessons (単元の名前)');
out.push('');
out.push('| lesson | Cebuano | English | 日本語 |');
out.push('| --- | --- | --- | --- |');
for (const u of index.units) out.push(`| ${u.label} | ${cell(u.title_ceb)} | ${cell(u.title_en)} | ${cell(u.title_ja)} |`);
out.push('');

const extra = join(root, 'docs/native-check-questions.md');
try {
  out.push(readFileSync(extra, 'utf8').trim());
  out.push('');
} catch (e) { /* 質問のファイルがなければ省く */ }

writeFileSync(join(root, 'docs/native-check.md'), out.join('\n'));
console.log('docs/native-check.md を作った');
