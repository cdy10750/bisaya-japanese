// 日本語の音声を ElevenLabs で作る。すでにあるファイルは作り直さない（クレジットを二重に使わないため）。
// 使い方: node tools/make-audio.mjs unit-01        （作るものの一覧だけ出す）
//         node tools/make-audio.mjs unit-01 --run  （実際に作る。クレジットを使う）
// 鍵は環境変数 ELEVENLABS_API_KEY。声とモデルは units/index.json の "audio" で決める。
// 会話は場面の "voices"（話者 → "m"/"f"）、表現は学習者（A）の声、クイズの聞き取りは script の "voice" を使う。
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const [unitId, flag] = process.argv.slice(2);
if (!unitId) { console.error('単元の id を指定してください（例: unit-01）'); process.exit(1); }
const run = flag === '--run';
const cfg = JSON.parse(readFileSync('units/index.json', 'utf8')).audio;
const unit = JSON.parse(readFileSync(`units/${unitId}.json`, 'utf8'));

const jobs = new Map(); // path -> [{text, voice}]
const add = (path, parts) => { if (path && !jobs.has(path)) jobs.set(path, parts); };
for (const sc of unit.scenes) {
  const v = sc.voices || { A: 'f', B: 'm' };
  for (const l of sc.dialogue) add(l.audio, [{ text: l.ja, voice: v[l.speaker] }]);
  for (const e of sc.expressions) add(e.audio, [{ text: e.ja, voice: v.A }]);
}
for (const q of unit.quiz) if (q.audio) add(q.audio, q.script.map((s) => ({ text: s.ja, voice: s.voice })));

const todo = [...jobs].filter(([p]) => !existsSync(p));
const chars = todo.reduce((n, [, parts]) => n + parts.reduce((m, x) => m + x.text.length, 0), 0);
console.log(`作るファイル ${todo.length} 個、合計 ${chars} 文字（すでにあるもの ${jobs.size - todo.length} 個は飛ばす）`);
for (const [p, parts] of todo) console.log(`  ${p}  ${parts.map((x) => `[${x.voice}] ${x.text}`).join(' / ')}`);
if (!run) { console.log('実際に作るには --run を付ける'); process.exit(0); }

const tmp = join(tmpdir(), `make-audio-${process.pid}`);
mkdirSync(tmp, { recursive: true });
async function tts(text, voice, out) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voices[voice]}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY || 'dummy', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: cfg.model, language_code: 'ja' }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}
const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
for (const [p, parts] of todo) {
  const raws = [];
  for (let i = 0; i < parts.length; i++) {
    const raw = join(tmp, `p${i}.mp3`);
    await tts(parts[i].text, parts[i].voice, raw); // 失敗したらここで止まる（自動でやり直さない）
    raws.push(raw);
  }
  mkdirSync(dirname(p), { recursive: true });
  const enc = ['-ac', '1', '-ar', '44100', '-b:a', '56k', p];
  if (raws.length === 1) ff(['-i', raws[0], ...enc]);
  else { // 複数の声をつなぐ。あいだに 0.6 秒あける
    const ins = raws.flatMap((r) => ['-i', r]);
    const f = raws.map((_, i) => `[${i}:a]aresample=44100,apad=pad_dur=${i < raws.length - 1 ? 0.6 : 0}[a${i}]`).join(';')
      + ';' + raws.map((_, i) => `[a${i}]`).join('') + `concat=n=${raws.length}:v=0:a=1[o]`;
    ff([...ins, '-filter_complex', f, '-map', '[o]', ...enc]);
  }
  console.log(`できた: ${p}`);
}
rmSync(tmp, { recursive: true, force: true });
