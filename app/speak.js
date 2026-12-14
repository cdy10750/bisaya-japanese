// 声に出す練習の判定。
// マイクと音声認識（Web Speech API、ja-JP）が使えるときは、言った文を聞き取って合っているかを判定する。
// 使えないとき（対応していないブラウザ、マイクが許可されない画面）は、かなの並べ替えで判定する。
import { toHiragana } from './ruby.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
let blocked = false;          // マイクが使えないとわかったら true。以後は並べ替えにする
const mounted = new Set();    // 画面に出ている判定部品（マイクが使えないとわかったら描き直す）
let active = null;            // いま聞き取り中の認識


// Claude の確認用ページ（artifact）の中では、ブラウザのマイクが止められている。
// そこではページに用意された「dictation」（話した言葉を文字にする機能）があれば、それを使う。
let dict = null;
let dictTarget = null;        // いま dictation の結果を待っている部品 { onText, onIdle }
if (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') {
  window.claude.use('dictation').then((d) => {
    if (!d) return;
    dict = d;
    blocked = false;
    d.onFinal(({ text }) => { if (dictTarget) dictTarget.onText(text); });
    d.onState(({ state }) => { if (state === 'idle' && dictTarget) { const x = dictTarget; dictTarget = null; x.onIdle(); } });
    for (const m of mounted) m.draw();
  }).catch(() => { /* 使えなければ何もしない */ });
}

export const micMode = () => (!!SR || !!dict) && !blocked;
export function resetSpeak() { mounted.clear(); if (active) { try { active.abort(); } catch (e) { /* 何もしない */ } active = null; } }

// 比べるために、記号と空白を取り、カタカナをひらがなにそろえる
export function normalize(s) {
  return toHiragana(String(s || '').normalize('NFKC')).replace(/[^\p{L}\p{N}ー]/gu, '').toLowerCase();
}

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

// 聞き取った候補のどれかが、正しい書き方のどれかとほぼ同じなら合格。
// 音声認識は漢字とかなの書き分けがゆれるので、少しの違い（4分の1まで）は認める。
export function judge(heard, targets) {
  const ts = targets.map(normalize).filter(Boolean);
  return heard.map(normalize).some((h) => h && ts.some((x) => 1 - distance(h, x) / Math.max(h.length, x.length) >= 0.75));
}

// かなを2文字ずつに切る（小さい「っ・ゃ・ゅ・ょ」と「ー」は前の文字に付ける）
export function chunks(kana) {
  const units = [];
  for (const ch of normalize(kana)) {
    if (/[っゃゅょぁぃぅぇぉー]/.test(ch) && units.length) units[units.length - 1] += ch; else units.push(ch);
  }
  if (units.length <= 3) return units;
  const out = [];
  for (let i = 0; i < units.length; i += 2) out.push(units.slice(i, i + 2).join(''));
  if (out.length > 1 && [...out[out.length - 1]].length === 1) out.splice(-2, 2, out[out.length - 2] + out[out.length - 1]);
  return out;
}

function shuffled(list) {
  for (let n = 0; n < 12; n++) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.join('|') !== list.join('|')) return a;
  }
  return list.slice().reverse();
}

// 判定の部品を作る。
//   item:   { ja, kana, asr }  asr は音声認識が出しそうな別の書き方（なくてもよい）
//   opts:   { el, t, passed, onPass, onMode, beforeListen }
export function speakCheck(item, opts) {
  const { el, t } = opts;
  const box = el('div', { class: 'speak' });
  const self = { passed: !!opts.passed };
  const targets = [item.ja, item.kana, ...(item.asr || [])];

  const pass = () => { self.passed = true; draw(); if (opts.onPass) opts.onPass(); };
  const okBadge = () => el('p', { class: 'speak-ok' }, `✓ ${t('speak_ok')}`);

  function drawMic() {
    const status = el('p', { class: 'speak-status muted small', 'aria-live': 'polite' });
    const btn = el('button', { class: 'btn mic', type: 'button' }, `🎤 ${t('speak_btn')}`);
    btn.onclick = () => {
      if (dict) {
        // dictation は、押したその場で start() を呼ぶ（その前に何も待たない）
        let got = false;
        const starting = dict.start();
        if (opts.beforeListen) opts.beforeListen();
        btn.disabled = true; btn.classList.add('on'); status.textContent = t('speak_listening');
        dictTarget = {
          onText: (text) => {
            got = true;
            if (judge([text], targets)) { dict.stop().catch(() => {}); pass(); }
            else { status.textContent = `${t('speak_heard', { text })} — ${t('retry')}`; dict.stop().catch(() => {}); }
          },
          onIdle: () => { btn.disabled = false; btn.classList.remove('on'); if (!got) status.textContent = t('speak_nothing'); },
        };
        Promise.resolve(starting).catch((e) => {
          dictTarget = null;
          btn.disabled = false; btn.classList.remove('on');
          if (String((e && (e.code || e.message)) || e).includes('not_granted')) { blocked = true; for (const m of mounted) m.draw(); }
          else status.textContent = t('speak_nothing');
        });
        return;
      }
      if (active) { try { active.abort(); } catch (e) { /* 何もしない */ } }
      if (opts.beforeListen) opts.beforeListen();
      const rec = new SR();
      active = rec;
      rec.lang = 'ja-JP'; rec.maxAlternatives = 5; rec.interimResults = false;
      let got = false;
      btn.disabled = true; btn.classList.add('on'); status.textContent = t('speak_listening');
      rec.onresult = (ev) => {
        got = true;
        const heard = Array.from(ev.results[0]).map((a) => a.transcript);
        if (judge(heard, targets)) pass();
        else status.textContent = `${t('speak_heard', { text: heard[0] })} — ${t('retry')}`;
      };
      rec.onerror = (ev) => {
        got = true;
        if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(ev.error)) {
          blocked = true;
          for (const m of mounted) m.draw();
        } else status.textContent = t('speak_nothing');
      };
      rec.onend = () => {
        if (active === rec) active = null;
        btn.disabled = false; btn.classList.remove('on');
        if (!got) status.textContent = t('speak_nothing');
      };
      try { rec.start(); } catch (e) { rec.onerror({ error: 'not-allowed' }); }
    };
    box.append(btn, status);
  }

  function drawTiles() {
    const want = chunks(item.kana);
    let pool = shuffled(want).map((text, id) => ({ text, id }));
    let picked = [];
    const line = el('div', { class: 'tiles answer-line', lang: 'ja' });
    const bank = el('div', { class: 'tiles', lang: 'ja' });
    const status = el('p', { class: 'speak-status muted small', 'aria-live': 'polite' });
    const tile = (x, onclick) => el('button', { class: 'tile', type: 'button', onclick }, x.text);
    const paint = () => {
      line.replaceChildren(...picked.map((x) => tile(x, () => { picked = picked.filter((y) => y !== x); pool.push(x); status.textContent = ''; paint(); })));
      bank.replaceChildren(...pool.map((x) => tile(x, () => { pool = pool.filter((y) => y !== x); picked.push(x); paint(); })));
      if (!pool.length) {
        if (picked.map((x) => x.text).join('') === want.join('')) pass();
        else status.textContent = t('tiles_wrong');
      }
    };
    paint();
    box.append(el('p', { class: 'muted small' }, t('tiles_hint')), line, bank, status);
  }

  function draw() {
    box.replaceChildren();
    if (opts.onMode) opts.onMode(self.passed ? 'passed' : (micMode() ? 'mic' : 'tiles'));
    if (self.passed) box.append(okBadge());
    else if (micMode()) drawMic();
    else drawTiles();
  }
  self.draw = draw;
  mounted.add(self);
  draw();
  return box;
}
