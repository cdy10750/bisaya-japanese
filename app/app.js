// セブアノ語話者向け日本語アプリの本体。
// 画面: 単元の一覧 → 単元（場面の一覧と小問）→ 場面の学習（6つの部品）→ 小問 → 結果
// 単元の中身は units/*.json、画面の文言は ui/strings.json にあり、ここはそれを読んで表示するだけ。
//
// 画面の切り替えはハッシュで行う:
//   #/                  単元の一覧
//   #/u/unit-01         単元（場面の一覧）
//   #/u/unit-01/s/s1    場面の学習
//   #/u/unit-01/quiz    小問
//   #/u/unit-01/result  結果

import { Player } from './player.js';
import { load, save, isAvailable } from './storage.js';
import { segment } from './ruby.js';
import { speakCheck, resetSpeak, micMode } from './speak.js';

const RATES = [0.75, 1];
const SECTIONS = ['vocab', 'expression', 'listening', 'reading'];
const TO_KEYS = { boss: 'to_boss', coworker: 'to_coworker', close: 'to_close', customer: 'to_customer', family: 'to_family', inlaw: 'to_inlaw', neighbor: 'to_neighbor' };

const state = {
  strings: null,
  index: null,
  units: new Map(),     // id -> 単元データ（読み込み済みのもの）
  player: null,
  playerViews: [],      // 再生の状態が変わったら呼ぶ表示の更新
  quiz: null,           // 解いている途中の小問 { unitId, i, answers }
};

// ---------- 文言 ----------

function t(key, params = {}) {
  const e = state.strings && state.strings[key];
  const s = e ? (e.ceb ?? e.en ?? key) : key;
  const fill = (x) => x.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
  const out = fill(s);
  if (e && e.ja && out) uiJa.set(out, fill(e.ja));
  return out;
}

// ---------- 日本語訳（切り替えで表示） ----------
// 訳の文は「漢字(かな)」の形でふりがなを持つ。例: 上司(じょうし)には言(い)わない。
const uiJa = new Map(); // 画面の文言: 出したセブアノ語 → 日本語訳
function rubyNodes(markup) {
  const out = [];
  let last = 0;
  const re = /([\u3400-\u9FFF々]+)\(([ぁ-ゖー]+)\)/g;
  for (let m = re.exec(markup); m; m = re.exec(markup)) {
    if (m.index > last) out.push(document.createTextNode(markup.slice(last, m.index)));
    out.push(el('ruby', {}, m[1], el('rt', {}, m[2])));
    last = re.lastIndex;
  }
  if (last < markup.length) out.push(document.createTextNode(markup.slice(last)));
  return out;
}
function tj(markup) {
  return markup ? el('span', { class: 'tr-ja', lang: 'ja' }, rubyNodes(markup)) : null;
}
// セブアノ語の文と、その日本語訳を並べる（訳は切り替えが「入」のときだけ見える）
function withJa(ceb, ja) { return [el('span', { class: 'no-gloss' }, ceb), tj(ja)]; }

// 画面の文言の訳は、表示したあとで付ける。文言はあちこちで文字列として使うので、
// 表示された文字を見て、出した文言と同じなら、そのうしろに訳を足す。
function uiJaFor(text) {
  const clean = text.replace(/^[\s✓🎤‹▶■]+|[\s:：]+$/g, '');
  if (!clean) return null;
  const parts = clean.split(/ · | — /).map((x) => {
    const y = x.trim();
    if (uiJa.has(y)) return uiJa.get(y);
    const y2 = y.replace(/^[\s✓🎤]+|[\s:：]+$/g, '');
    if (uiJa.has(y2)) return uiJa.get(y2);
    let best = null;
    for (const k of uiJa.keys()) if (k.length >= 5 && y.startsWith(k) && (!best || k.length > best.length)) best = k;
    return best ? uiJa.get(best) + y.slice(best.length) : null;
  });
  return parts.every((x) => x) ? parts.join(' · ') : (parts.some((x) => x) ? parts.filter((x) => x).join(' · ') : null);
}
function glossUI() {
  for (const root of [document.getElementById('bar'), document.getElementById('app')]) {
    if (!root) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    for (const n of nodes) {
      const parent = n.parentElement;
      if (!parent || parent.closest('.tr-ja, ruby, .romaji, [lang="ja"], .no-gloss')) continue;
      const next = n.nextSibling;
      const has = next && next.nodeType === 1 && next.classList.contains('tr-ui');
      const ja = uiJaFor(n.nodeValue);
      if (!ja) { if (has) next.remove(); continue; }
      if (has && next.dataset.src === n.nodeValue) continue;
      if (has) next.remove();
      const span = tj(ja);
      span.classList.add('tr-ui');
      span.dataset.src = n.nodeValue;
      n.after(span);
    }
  }
}
let glossQueued = false;
function watchGloss() {
  const run = () => { glossQueued = false; obs.disconnect(); glossUI(); start(); };
  const obs = new MutationObserver(() => { if (!glossQueued) { glossQueued = true; queueMicrotask(run); } });
  const start = () => obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  start();
  glossUI();
}
function setJa(on) {
  document.documentElement.dataset.ja = on ? 'on' : 'off';
}

// ---------- DOM ヘルパー（Real Life Bisaya の listening/js/app.js から） ----------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

// replaceChildren は null を "null" という文字にしてしまうので取り除いてから入れる
function put(node, ...kids) {
  node.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
}

let toastTimer = null;
function toast(msg) {
  let node = document.getElementById('toast');
  if (!node) {
    node = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(node);
  }
  node.textContent = msg;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

// ---------- データの読み込み ----------

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

function unitEntry(id) {
  return state.index.units.find((u) => u.id === id) || null;
}

async function getUnit(id) {
  if (state.units.has(id)) return state.units.get(id);
  const entry = unitEntry(id);
  if (!entry || !entry.published) return null;
  const data = await getJSON(`units/${id}.json`);
  state.units.set(id, data);
  return data;
}

// ---------- 日本語の表示（ふりがなとローマ字） ----------

const JA_CHARS = /[぀-ヿ㐀-鿿]/;

function appendText(node, text) {
  text.split('\n').forEach((part, i) => {
    if (i) node.append(el('br'));
    if (part) node.append(part);
  });
}

// 漢字にふりがなを付けた日本語。突き合わせられないときは、読みを下に小さく出す。
function jpText(ja, kana, cls = 'ja') {
  const node = el('span', { class: cls, lang: 'ja' });
  const segs = segment(ja, kana);
  if (!segs) {
    appendText(node, ja);
    if (kana && kana !== ja) node.append(el('span', { class: 'kana-fallback' }, kana));
    return node;
  }
  for (const s of segs) {
    if (s.rt) node.append(el('ruby', {}, s.base, el('rp', {}, '('), el('rt', {}, s.rt), el('rp', {}, ')')));
    else appendText(node, s.base);
  }
  return node;
}

// 日本語の文、ローマ字、セブアノ語の訳をまとめた表示
function jpBlock({ ja, kana, romaji, ceb }, { big = false } = {}) {
  return el('div', { class: `jp${big ? ' big' : ''}` },
    el('p', { class: 'ja-line' }, jpText(ja, kana)),
    romaji ? el('p', { class: 'romaji', lang: 'ja-Latn' }, romaji) : null,
    ceb ? el('p', { class: 'tr' }, ceb) : null,
  );
}

// 選択肢など。日本語でなければそのまま出す（語彙の問題の選択肢はセブアノ語のことがある）
function choiceContent(c, ja) {
  if (c && typeof c === 'object') return jpText(c.ja, c.kana);
  if (JA_CHARS.test(c)) return jpText(c, c);
  return el('span', {}, ...withJa(c, ja));
}

function switchControl(label, aria, checked, onchange) {
  const input = el('input', { type: 'checkbox', role: 'switch', 'aria-label': aria, onchange: (e) => onchange(e.target.checked) });
  input.checked = !!checked;
  return el('label', { class: 'switch no-gloss' }, input, el('span', { class: 'track', 'aria-hidden': 'true' }), el('span', {}, label));
}
function setRomaji(on) {
  document.documentElement.dataset.romaji = on ? 'on' : 'off';
}

// ---------- 音声 ----------

function stopPlayer() {
  if (state.player) state.player.stop();
  state.player = null;
  state.playerViews = [];
}

function newPlayer(lines, unit) {
  stopPlayer();
  const s = load();
  state.player = new Player(lines, {
    rate: s.settings.rate,
    tts: !!unit.draft,
    onChange: () => state.playerViews.forEach((f) => f()),
  });
  return state.player;
}

function playLine(i) {
  const p = state.player;
  if (!p) return;
  if (p.playing === i && p.mode === 'line') { p.stop(); return; }
  if (p.isSilent(i)) { toast(t('audio_pending')); return; }
  p.playLine(i);
}

function playLines(indices) {
  const p = state.player;
  if (!p) return;
  if (p.mode === 'all') { p.stop(); return; }
  if (indices.every((i) => p.isSilent(i))) { toast(t('audio_pending')); return; }
  p.playLines(indices);
}

// 1文の再生ボタン
function playButton(i, { label = '', big = false } = {}) {
  const p = state.player;
  const b = el('button', {
    class: `play${big ? ' big' : ''}`, type: 'button', 'aria-label': label || t('listen'),
    onclick: () => playLine(i),
  });
  const update = () => {
    const playing = p.playing === i && p.mode === 'line';
    b.classList.toggle('playing', p.playing === i);
    b.classList.toggle('missing', p.isSilent(i));
    b.textContent = '';
    b.append(el('span', { class: 'icon', 'aria-hidden': 'true' }, playing ? '■' : '▶'));
    if (label) b.append(el('span', {}, label));
    b.title = p.isSilent(i) ? t('audio_pending') : '';
  };
  state.playerViews.push(update);
  update();
  return b;
}

// 全部聞くボタンと速さ。indices はこのボタンで続けて鳴らす行。
function playerControls(indices) {
  const p = state.player;
  const allBtn = el('button', { class: 'btn primary', type: 'button', onclick: () => playLines(indices) });
  const rateBtns = RATES.map((r) => el('button', {
    class: 'seg', type: 'button',
    onclick: () => {
      p.setRate(r);
      const s = load(); s.settings.rate = r; save();
    },
  }, `${r}×`));
  const notice = el('p', { class: 'notice', hidden: true }, t('audio_tts_note'));
  const update = () => {
    const all = p.mode === 'all';
    allBtn.textContent = all ? `■ ${t('stop')}` : `▶ ${t('play_all')}`;
    rateBtns.forEach((b, k) => b.classList.toggle('on', RATES[k] === p.rate));
    notice.hidden = !indices.some((i) => p.usesTTS(i));
  };
  state.playerViews.push(update);
  update();
  return el('div', { class: 'controls' },
    el('div', { class: 'row' }, allBtn,
      el('div', { class: 'speed' }, el('span', { class: 'muted' }, t('speed')), el('div', { class: 'segs' }, rateBtns))),
    notice,
  );
}

// ---------- 上部のバー ----------

function renderBar(back) {
  const s = load();
  const set = (key, apply) => (on) => { load().settings[key] = on; save(); apply(on); };
  put(document.getElementById('bar'),
    el('div', { class: 'bar-in' },
      back
        ? el('a', { class: 'back', href: back.href }, el('span', { 'aria-hidden': 'true' }, '‹ '), back.label)
        : el('span', { class: 'brand' }, t('app_name')),
      el('div', { class: 'switches' },
        switchControl(t('romaji'), t('romaji_toggle_label'), s.settings.romaji, set('romaji', setRomaji)),
        switchControl('日本語', t('ja_toggle_label'), s.settings.ja, set('ja', setJa))),
    ),
  );
}

// ---------- 進み具合 ----------

function sceneKey(unitId, sceneId) { return `${unitId}/${sceneId}`; }

function doneScenes(unit) {
  const s = load();
  return unit.scenes.filter((sc) => s.scenes[sceneKey(unit.id, sc.id)]).length;
}

function quizRecord(unitId) {
  return load().quiz[unitId] || null;
}

// ---------- 画面: 単元の一覧 ----------

function progressLine(unit) {
  const q = quizRecord(unit.id);
  return [
    t('scenes_done', { done: doneScenes(unit), total: unit.scenes.length }),
    q ? t('best_score', { score: q.best, total: q.total }) : null,
  ].filter(Boolean).join(' · ');
}

function renderHome() {
  renderBar(null);
  document.title = t('app_name');
  const app = document.getElementById('app');
  const parts = state.index.parts.map((part) => {
    const units = state.index.units.filter((u) => u.part === part.id);
    return el('section', { class: 'part' },
      el('h2', { class: 'no-gloss' }, `${t('part_label', { n: part.id })} · ${part.title_ceb}`,
        tj(`${uiJa.get(t('part_label', { n: part.id })) || ''} · ${part.title_ja || ''}`)),
      el('ul', { class: 'units' }, units.map((u) => {
        const label = el('span', { class: 'label' }, u.label);
        const prog = u.published ? el('span', { class: 'prog' }) : null;
        const titles = el('span', { class: 'titles' },
          el('span', { class: 'title' }, u.title_ceb),
          el('span', { class: 'sub', lang: 'ja' }, rubyNodes(u.title_ja || '')),
          prog);
        if (!u.published) {
          return el('li', {}, el('div', { class: 'unit disabled', 'aria-disabled': 'true' },
            label, titles, el('span', { class: 'soon' }, t('coming_soon'))));
        }
        getUnit(u.id).then((unit) => { if (unit) prog.textContent = progressLine(unit); }).catch(() => {});
        return el('li', {}, el('a', { class: 'unit', href: `#/u/${u.id}` }, label, titles));
      })),
    );
  });
  put(app,
    el('div', { class: 'hero' },
      el('h1', {}, t('app_name')),
      el('p', { class: 'muted' }, t('app_tagline'))),
    isAvailable() ? null : el('p', { class: 'notice' }, t('storage_off')),
    el('p', { class: 'lead' }, t('home_lead')),
    parts,
  );
}

// ---------- 画面: 単元 ----------

async function renderUnit(id) {
  const unit = await loadUnitOrFail(id);
  if (!unit) return;
  renderBar({ href: '#/', label: t('back_to_list') });
  document.title = `${unit.title_ceb} · ${t('app_name')}`;
  const s = load();
  const entry = unitEntry(id);
  const firstOpen = unit.scenes.find((sc) => !s.scenes[sceneKey(id, sc.id)]);
  const q = quizRecord(id);
  const introRead = !unit.intro || !!(s.intro && s.intro[id]);
  const startHref = !introRead ? `#/u/${id}/intro` : (firstOpen ? `#/u/${id}/s/${firstOpen.id}` : `#/u/${id}/quiz`);
  const anyDone = doneScenes(unit) > 0;
  // ボタンの行き先（次に開くもの）を、ボタンの中に書く
  const nextTitle = !introRead ? { ceb: unit.intro.title_ceb, ja: unit.intro.title_ja }
    : firstOpen ? { ceb: firstOpen.title_ceb, ja: firstOpen.title_ja }
    : null;

  put(document.getElementById('app'),
    el('div', { class: 'hero' },
      el('p', { class: 'kicker' }, `${t('part_label', { n: unit.part })} · ${t('unit_label', { label: entry ? entry.label : '' })}`),
      el('h1', {}, unit.title_ceb),
      el('p', { class: 'sub', lang: 'ja' }, rubyNodes(unit.title_ja || '')),
      unit.draft ? el('p', { class: 'pill draft' }, t('draft_note')) : null),
    el('a', { class: 'btn primary block', href: startHref }, anyDone || introRead && unit.intro ? t('continue') : t('start'),
      el('span', { class: 'btn-dest' }, ...(nextTitle ? [el('span', { class: 'no-gloss' }, nextTitle.ceb), tj(nextTitle.ja)] : [t('quiz')]))),
    el('ol', { class: 'scenes' },
      unit.intro ? el('li', {}, el('a', { class: `scene-link${introRead ? ' done' : ''}`, href: `#/u/${id}/intro` },
        el('span', { class: 'num' }, introRead ? '✓' : '!'),
        el('span', { class: 'titles' },
          el('span', { class: 'kicker' }, t('intro_label')),
          el('span', { class: 'title' }, unit.intro.title_ceb),
          unit.intro.title_ja ? el('span', { class: 'sub', lang: 'ja' }, rubyNodes(unit.intro.title_ja)) : null))) : null,
      unit.scenes.map((sc, i) => {
        const done = !!s.scenes[sceneKey(id, sc.id)];
        return el('li', {}, el('a', { class: `scene-link${done ? ' done' : ''}`, href: `#/u/${id}/s/${sc.id}` },
          el('span', { class: 'num' }, done ? '✓' : String(i + 1)),
          el('span', { class: 'titles' },
            el('span', { class: 'kicker' }, t('scene_n', { n: i + 1 })),
            el('span', { class: 'title' }, sc.title_ceb),
            el('span', { class: 'sub', lang: 'ja' }, rubyNodes(sc.title_ja || ''))),
          done ? el('span', { class: 'pill ok' }, t('done_badge')) : null));
      }),
      el('li', {}, el('a', { class: 'scene-link quiz-link', href: `#/u/${id}/quiz` },
        el('span', { class: 'num' }, '?'),
        el('span', { class: 'titles' },
          el('span', { class: 'title' }, t('quiz')),
          el('span', { class: 'sub' }, [
            t('quiz_count', { n: unit.quiz.length }),
            q ? t('best_score', { score: q.best, total: q.total }) : null,
          ].filter(Boolean).join(' · '))))),
    ),
    q ? el('a', { class: 'btn block', href: `#/u/${id}/result` }, t('result_title')) : null,
  );
}

// ---------- 画面: 単元の導入（場面に入る前に読む説明） ----------

async function renderIntro(id) {
  const unit = await loadUnitOrFail(id);
  if (!unit) return;
  if (!unit.intro) { location.hash = `#/u/${id}`; return; }
  renderBar({ href: `#/u/${id}`, label: t('back_to_unit') });
  document.title = `${unit.intro.title_ceb} · ${t('app_name')}`;
  const first = unit.scenes[0];
  // 読んだあとの確認の問題。全部に正しく答えるまで、先へ進むボタンは押せない。
  const checks = unit.intro.check || [];
  const right = checks.map(() => false);
  const go = el('button', {
    class: 'btn primary block', type: 'button',
    onclick: () => {
      const st = load();
      st.intro = Object.assign({}, st.intro, { [id]: Date.now() });
      save();
      location.hash = first ? `#/u/${id}/s/${first.id}` : `#/u/${id}`;
    },
  }, t('intro_done'));
  const sync = () => { go.disabled = right.some((x) => !x); };
  const checkCards = checks.map((q, n) => {
    const note = el('p', { class: 'small', 'aria-live': 'polite' });
    const btns = q.choices_ceb.map((c, k) => el('button', {
      class: 'choice', type: 'button',
      onclick: () => {
        btns.forEach((b, x) => { b.classList.toggle('on', x === k); b.classList.remove('ok', 'ng'); });
        right[n] = k === q.answer;
        btns[k].classList.add(right[n] ? 'ok' : 'ng');
        note.className = `small ${right[n] ? 'speak-ok' : 'warn'}`;
        put(note, ...(right[n] ? [`✓ ${t('speak_ok')}`, ' ', ...withJa(q.explanation_ceb || '', q.explanation_trja)] : [t('check_wrong')]));
        sync();
      },
    }, el('span', {}, ...withJa(c, (q.choices_trja || [])[k]))));
    return el('li', { class: 'card' }, el('p', { class: 'prompt' }, ...withJa(q.question_ceb, q.question_trja)), el('div', { class: 'choices' }, btns), note);
  });
  sync();
  put(document.getElementById('app'),
    el('div', { class: 'hero' },
      el('p', { class: 'kicker' }, t('intro_label')),
      el('h1', {}, unit.intro.title_ceb),
      unit.intro.title_ja ? el('p', { class: 'sub', lang: 'ja' }, rubyNodes(unit.intro.title_ja)) : null),
    el('div', { class: 'intro' }, (unit.intro.blocks || []).map((b) => el('section', { class: 'card intro-block' },
      b.head_ceb ? el('h2', {}, ...withJa(b.head_ceb, b.head_trja)) : null,
      (b.text_ceb || []).map((x, k) => el('p', {}, ...withJa(x, (b.text_trja || [])[k])))))),
    checkCards.length ? el('h2', { class: 'check-title' }, t('check_title')) : null,
    checkCards.length ? el('ul', { class: 'cards' }, checkCards) : null,
    go);
}

// ---------- 画面: 場面の学習（6つの部品） ----------

function section(n, title, ...body) {
  return el('section', { class: 'part-block' },
    el('h2', {}, el('span', { class: 'step' }, String(n)), title),
    ...body);
}

function toChips(to) {
  if (!to || !to.length) return null;
  return el('p', { class: 'to' },
    el('span', { class: 'muted' }, `${t('to_prefix')}: `),
    to.map((k) => el('span', { class: 'chip' }, TO_KEYS[k] ? t(TO_KEYS[k]) : k)));
}

// 3. 言い方: 同じ "pair" の言い方を横に並べて、相手による違いを見せる。
// pair のない言い方（会話に出たままの文）はここには出さない。pair が1つもない場面では全部を1つずつ出す。
function expressionCards(list, exp) {
  const groups = new Map();
  list.forEach((e, k) => { if (e.pair) groups.set(e.pair, [...(groups.get(e.pair) || []), k]); });
  if (!groups.size) {
    return list.map((e, k) => el('li', { class: 'card' },
      el('div', { class: 'row top' }, playButton(exp[k]), jpBlock(e, { big: true })), toChips(e.to)));
  }
  return [...groups.values()].map((ks) => el('li', { class: 'card' },
    el('p', { class: 'tr pair-meaning' }, list[ks[0]].ceb),
    el('div', { class: 'pair' }, ks.map((k) => {
      const e = list[k];
      return el('div', { class: 'pair-col' },
        toChips(e.to),
        jpBlock({ ja: e.ja, kana: e.kana, romaji: e.romaji }, { big: true }),
        playButton(exp[k]),
        e.warn ? el('p', { class: 'warn small' }, t(`warn_${e.warn}`)) : null);
    }))));
}

async function renderScene(unitId, sceneId) {
  const unit = await loadUnitOrFail(unitId);
  if (!unit) return;
  const idx = unit.scenes.findIndex((sc) => sc.id === sceneId);
  if (idx < 0) { renderMessage(t('not_found'), `#/u/${unitId}`); return; }
  const scene = unit.scenes[idx];
  renderBar({ href: `#/u/${unitId}`, label: t('back_to_unit') });
  document.title = `${scene.title_ceb} · ${t('app_name')}`;

  // 再生する行を1つのプレーヤーにまとめる（同時に1つだけ鳴る）
  const lines = [];
  const add = (audio, text) => { lines.push({ audio: audio || null, text }); return lines.length - 1; };
  const dlg = scene.dialogue.map((d) => add(d.audio, d.ja));
  const exp = (scene.expressions || []).map((e) => add(e.audio, e.ja));
  const spk = (scene.speaking || []).map((sp) => add(sp.audio, sp.answer_ja));
  newPlayer(lines, unit);

  const speakers = scene.speakers || {};
  const s = load();
  const done = !!s.scenes[sceneKey(unitId, scene.id)];
  const next = unit.scenes[idx + 1];

  // 6. 声に出す練習。言えたかどうかはアプリが判定する（音声認識。使えないときは、かなの並べ替え）。
  const sKey = sceneKey(unitId, scene.id);
  const passed = (s.speak && s.speak[sKey]) || {};
  // 学習者が自分で言うのは丁寧な形だけ。短い形（warn: "casual"）は、聞いてわかる練習にする。
  const sayIdx = (scene.expressions || []).map((e, k) => k).filter((k) => scene.expressions[k].warn !== 'casual');
  const pairGroups = new Map();
  (scene.expressions || []).forEach((e, k) => { if (e.pair) pairGroups.set(e.pair, [...(pairGroups.get(e.pair) || []), k]); });
  const recogPairs = [...pairGroups].filter(([, ks]) => ks.length === 2);
  const total = sayIdx.length + recogPairs.length + (scene.speaking || []).length;
  const score = el('p', { class: 'speak-score' });
  const drawScore = () => {
    score.textContent = t('result_score', { score: Object.keys((load().speak || {})[sKey] || {}).length, total });
  };
  const markPassed = (id) => {
    const st = load();
    st.speak = st.speak || {};
    st.speak[sKey] = Object.assign({}, st.speak[sKey], { [id]: true });
    save();
    drawScore();
  };
  const notice = el('p', { class: 'muted small' }, t('tiles_notice'));
  const syncNotice = () => { notice.hidden = micMode(); };
  const stopAudio = () => { if (state.player) state.player.stop(); };
  drawScore();

  // 聞き分ける練習: 組の2つの音声を順不同で聞き、だれに言う形かを選ぶ。2つとも合えば合格。
  const toLabel = (e) => (e.to || []).map((x) => (TO_KEYS[x] ? t(TO_KEYS[x]) : x)).join(' · ');
  const recog = recogPairs.map(([pid, ks]) => {
    const id = `r${pid}`;
    const body = el('div', { class: 'speak' });
    const card = el('li', { class: 'card' }, body);
    const showDone = () => {
      body.replaceChildren(
        ...ks.map((k) => el('div', { class: 'row top' }, playButton(exp[k]),
          el('div', {}, jpBlock({ ja: scene.expressions[k].ja, kana: scene.expressions[k].kana, romaji: scene.expressions[k].romaji }),
            el('p', { class: 'to' }, el('span', { class: 'chip' }, toLabel(scene.expressions[k])))))),
        el('p', { class: 'speak-ok' }, `✓ ${t('speak_ok')}`));
    };
    const start = (msg) => {
      const order = Math.random() < 0.5 ? ks.slice() : ks.slice().reverse();
      let step = 0;
      const status = el('p', { class: 'speak-status muted small', 'aria-live': 'polite' }, msg || '');
      const count = el('span', { class: 'muted small' });
      const play = el('button', { class: 'play', type: 'button', 'aria-label': t('listen') }, el('span', { class: 'icon', 'aria-hidden': 'true' }, '▶'));
      play.onclick = () => { const pl = state.player; if (pl) { pl.stop(); pl.playLine(exp[order[step]]); } };
      const paint = () => { count.textContent = `${step + 1} / ${order.length}`; };
      const pick = (k) => {
        if (state.player) state.player.stop();
        if (k !== order[step]) { start(t('recog_wrong')); return; }
        step += 1;
        if (step >= order.length) { markPassed(id); showDone(); return; }
        status.textContent = `✓ ${t('recog_next')}`;
        paint();
      };
      paint();
      body.replaceChildren(
        el('div', { class: 'row' }, play, count),
        el('div', { class: 'choices' }, ks.map((k) => el('button', { class: 'choice', type: 'button', onclick: () => pick(k) }, toLabel(scene.expressions[k])))),
        status);
    };
    if (passed[id]) showDone(); else start();
    return card;
  });

  const mimic = sayIdx.map((k) => {
    const e = scene.expressions[k];
    const text = jpBlock({ ja: e.ja, kana: e.kana, romaji: e.romaji });
    // 並べ替えのときは、文を見せると写すだけになるので、できるまで隠して音声だけで答える
    const check = speakCheck(e, {
      el, t, passed: passed[`e${k}`], beforeListen: stopAudio,
      onMode: (mode) => { text.hidden = mode === 'tiles'; syncNotice(); },
      onPass: () => markPassed(`e${k}`),
    });
    return el('li', { class: 'card' }, el('div', { class: 'row top' }, playButton(exp[k]), text), check);
  });
  const yourTurn = (scene.speaking || []).map((sp, k) => {
    const answer = el('div', { class: 'answer', hidden: true },
      el('div', { class: 'row top' }, playButton(spk[k]),
        jpBlock({ ja: sp.answer_ja, kana: sp.answer_kana, romaji: sp.answer_romaji })));
    const reveal = (play) => {
      answer.hidden = false;
      btn.hidden = true;
      const p = state.player;
      if (play && p && !p.isSilent(spk[k])) p.playLine(spk[k]);
    };
    const btn = el('button', { class: 'btn ghost', type: 'button', onclick: () => reveal(true) }, t('show_answer'));
    const check = speakCheck({ ja: sp.answer_ja, kana: sp.answer_kana, asr: sp.asr }, {
      el, t, passed: passed[`p${k}`], beforeListen: stopAudio, onMode: syncNotice,
      onPass: () => { markPassed(`p${k}`); reveal(false); },
    });
    if (passed[`p${k}`]) reveal(false);
    return el('li', { class: 'card' }, el('p', { class: 'prompt' }, ...withJa(sp.prompt_ceb, sp.prompt_trja)), check, btn, answer);
  });

  const finish = el('button', {
    class: 'btn primary block', type: 'button',
    onclick: () => {
      const st = load();
      st.scenes[sceneKey(unitId, scene.id)] = Date.now();
      save();
      location.hash = next ? `#/u/${unitId}/s/${next.id}` : `#/u/${unitId}/quiz`;
    },
  }, done ? (next ? t('next_scene') : t('to_quiz')) : t('mark_done'));

  put(document.getElementById('app'),
    el('div', { class: 'hero' },
      el('p', { class: 'kicker' }, `${t('scene_n', { n: idx + 1 })} / ${unit.scenes.length}`),
      el('h1', {}, scene.title_ceb),
      el('p', { class: 'sub', lang: 'ja' }, rubyNodes(scene.title_ja || '')),
      unit.draft ? el('p', { class: 'pill draft' }, t('draft_badge')) : null,
      done ? el('p', { class: 'pill ok' }, t('done_badge')) : null),

    section(1, t('sec_situation'), el('p', { class: 'situation' }, ...withJa(scene.situation_ceb, scene.situation_trja)),
      scene.caution_ceb ? el('p', { class: 'caution' }, el('strong', {}, `${t('caution_label')}: `), ...withJa(scene.caution_ceb, scene.caution_trja)) : null,
      scene.safe_ceb ? el('p', { class: 'safe' }, el('strong', {}, `${t('safe_label')}: `), ...withJa(scene.safe_ceb, scene.safe_trja)) : null),

    section(2, t('sec_dialogue'),
      playerControls(dlg),
      el('ol', { class: 'dialogue' }, scene.dialogue.map((d, k) => el('li', { class: `line sp-${d.speaker}` },
        el('p', { class: 'speaker' }, ...withJa(speakers[d.speaker] || d.speaker, (scene.speakers_trja || {})[d.speaker])),
        el('div', { class: 'row top' }, playButton(dlg[k]), jpBlock(d)),
        d.form === 'casual' ? el('p', { class: 'form-note small' }, t('line_casual')) : null)))),

    section(3, t('sec_expressions'),
      el('ul', { class: 'cards' }, expressionCards(scene.expressions || [], exp))),

    section(4, t('sec_notes'),
      el('ul', { class: 'notes' }, (scene.notes_ceb || []).map((n, k) => el('li', {}, ...withJa(n, (scene.notes_trja || [])[k]))))),

    section(5, t('sec_vocab'),
      el('ul', { class: 'vocab' }, (scene.vocab || []).map((v) => el('li', {},
        // 読みは横に出すので、大きな漢字にはふりがなを付けない
        el('span', { class: 'v-ja', lang: 'ja' }, v.ja),
        el('span', { class: 'v-meta' },
          el('span', { class: 'v-kana', lang: 'ja' }, v.kana !== v.ja ? v.kana : ''),
          v.romaji ? el('span', { class: 'romaji', lang: 'ja-Latn' }, v.romaji) : null),
        el('span', { class: 'v-ceb' }, v.ceb))))),

    section(6, t('sec_speaking'),
      score,
      notice,
      recog.length ? el('h3', {}, t('recog_title')) : null,
      recog.length ? el('p', { class: 'muted small' }, t('recog_hint')) : null,
      recog.length ? el('ul', { class: 'cards' }, recog) : null,
      mimic.length ? el('h3', {}, t('mimic_title')) : null,
      mimic.length ? el('p', { class: 'muted small' }, t('mimic_hint')) : null,
      mimic.length ? el('ul', { class: 'cards' }, mimic) : null,
      yourTurn.length ? el('h3', {}, t('yourturn_title')) : null,
      yourTurn.length ? el('p', { class: 'muted small' }, t('yourturn_hint')) : null,
      yourTurn.length ? el('ul', { class: 'cards' }, yourTurn) : null),

    finish,
  );
}

// ---------- 画面: 小問 ----------

function questionBody(q, audioIndex, { withScript = false } = {}) {
  return [
    q.question_ceb ? el('p', { class: 'q-ceb' }, ...withJa(q.question_ceb, q.question_trja)) : null,
    q.passage_ja ? el('div', { class: 'passage' }, jpText(q.passage_ja, q.passage_kana)) : null,
    audioIndex !== null ? el('div', { class: 'row' }, playButton(audioIndex, { label: t('listen'), big: true })) : null,
    withScript && q.script ? el('div', { class: 'script' },
      el('p', { class: 'muted small' }, t('script_label')),
      q.script.map((line) => el('p', {}, jpText(line.ja, line.kana)))) : null,
    q.question_ja ? el('p', { class: 'q-ja' }, jpText(q.question_ja, q.question_kana)) : null,
  ];
}

function quizPlayer(unit) {
  const map = [];
  const lines = [];
  unit.quiz.forEach((q, i) => {
    if (q.audio || q.script) {
      map[i] = lines.length;
      lines.push({ audio: q.audio || null, text: (q.script || []).map((l) => ({ text: l.ja, voice: l.voice })) });
    } else {
      map[i] = null;
    }
  });
  newPlayer(lines, unit);
  return map;
}

async function renderQuiz(unitId) {
  const unit = await loadUnitOrFail(unitId);
  if (!unit) return;
  renderBar({ href: `#/u/${unitId}`, label: t('back_to_unit') });
  document.title = `${t('quiz')} · ${unit.title_ceb}`;
  if (!state.quiz || state.quiz.unitId !== unitId) {
    state.quiz = { unitId, i: 0, answers: unit.quiz.map(() => null) };
  }
  const audioMap = quizPlayer(unit);
  drawQuestion(unit, audioMap);
}

function drawQuestion(unit, audioMap) {
  const qs = state.quiz;
  const q = unit.quiz[qs.i];
  const total = unit.quiz.length;
  state.player.stop();
  state.playerViews = [];

  const choiceBtns = q.choices.map((c, k) => el('button', {
    type: 'button', class: `choice${qs.answers[qs.i] === k ? ' on' : ''}`, role: 'radio',
    'aria-checked': qs.answers[qs.i] === k ? 'true' : 'false',
    onclick: () => {
      qs.answers[qs.i] = k;
      choiceBtns.forEach((b, j) => {
        b.classList.toggle('on', j === k);
        b.setAttribute('aria-checked', j === k ? 'true' : 'false');
      });
      nextBtn.disabled = false;
    },
  }, el('span', { class: 'mark' }, String(k + 1)), choiceContent(c, (q.choices_trja || [])[k])));

  const last = qs.i === total - 1;
  const nextBtn = el('button', {
    class: 'btn primary', type: 'button', disabled: qs.answers[qs.i] === null,
    onclick: () => {
      if (last) { finishQuiz(unit); return; }
      qs.i += 1;
      drawQuestion(unit, audioMap);
      window.scrollTo(0, 0);
    },
  }, last ? t('finish') : t('next'));
  const backBtn = qs.i > 0 ? el('button', {
    class: 'btn', type: 'button',
    onclick: () => { qs.i -= 1; drawQuestion(unit, audioMap); window.scrollTo(0, 0); },
  }, t('back')) : null;

  put(document.getElementById('app'),
    el('div', { class: 'hero' },
      el('p', { class: 'kicker' }, t('quiz_progress', { n: qs.i + 1, total })),
      el('div', { class: 'meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(qs.i + 1) },
        el('span', { style: `width:${((qs.i + 1) / total) * 100}%` })),
      el('p', { class: 'pill' }, t(`qsec_${q.section}`))),
    el('div', { class: 'card question' }, questionBody(q, audioMap[qs.i])),
    el('p', { class: 'muted small' }, t('quiz_choose')),
    el('div', { class: 'choices', role: 'radiogroup' }, choiceBtns),
    el('div', { class: 'row nav' }, backBtn, nextBtn),
  );
}

function finishQuiz(unit) {
  const qs = state.quiz;
  const score = unit.quiz.reduce((n, q, i) => n + (qs.answers[i] === q.answer ? 1 : 0), 0);
  const total = unit.quiz.length;
  const s = load();
  const prev = s.quiz[unit.id] || {};
  s.quiz[unit.id] = {
    best: Math.max(prev.best || 0, score),
    total,
    last: { score, total, answers: qs.answers.slice(), at: Date.now() },
  };
  save();
  state.quiz = null;
  location.hash = `#/u/${unit.id}/result`;
}

// ---------- 画面: 結果 ----------

async function renderResult(unitId) {
  const unit = await loadUnitOrFail(unitId);
  if (!unit) return;
  renderBar({ href: `#/u/${unitId}`, label: t('back_to_unit') });
  document.title = `${t('result_title')} · ${unit.title_ceb}`;
  const rec = quizRecord(unitId);
  const app = document.getElementById('app');
  if (!rec || !rec.last) {
    put(app, el('p', {}, t('result_none')), el('a', { class: 'btn primary block', href: `#/u/${unitId}/quiz` }, t('start')));
    return;
  }
  const { score, total, answers } = rec.last;
  const audioMap = quizPlayer(unit);
  const wrong = unit.quiz.map((q, i) => ({ q, i })).filter(({ q, i }) => answers[i] !== q.answer);

  put(app,
    el('div', { class: 'hero center' },
      el('p', { class: 'kicker' }, t('result_title')),
      el('p', { class: 'score' }, `${score}/${total}`),
      el('p', {}, t('result_score', { score, total })),
      score === total ? el('p', { class: 'pill ok' }, t('result_all')) : null),
    wrong.length ? el('h2', {}, t('result_wrong')) : null,
    wrong.map(({ q, i }) => el('div', { class: 'card review' },
      el('p', { class: 'kicker' }, `${t('quiz_progress', { n: i + 1, total })} · ${t(`qsec_${q.section}`)}`),
      questionBody(q, audioMap[i], { withScript: true }),
      el('div', { class: 'ans ng' }, el('span', { class: 'muted small' }, t('your_answer')),
        answers[i] === null || answers[i] === undefined ? el('span', {}, '—') : choiceContent(q.choices[answers[i]], (q.choices_trja || [])[answers[i]])),
      el('div', { class: 'ans ok' }, el('span', { class: 'muted small' }, t('correct_answer')), choiceContent(q.choices[q.answer], (q.choices_trja || [])[q.answer])),
      q.explanation_ceb ? el('p', { class: 'explain' }, ...withJa(q.explanation_ceb, q.explanation_trja)) : null)),
    el('div', { class: 'row nav' },
      el('a', { class: 'btn', href: `#/u/${unitId}` }, t('back_to_unit')),
      el('button', {
        class: 'btn primary', type: 'button',
        onclick: () => { state.quiz = null; location.hash = `#/u/${unitId}/quiz`; },
      }, t('retry'))),
  );
}

// ---------- 共通 ----------

function renderMessage(msg, backHref = '#/') {
  renderBar({ href: backHref, label: t('back') });
  put(document.getElementById('app'), el('p', { class: 'notice' }, msg));
}

async function loadUnitOrFail(id) {
  try {
    const unit = await getUnit(id);
    if (!unit) { renderMessage(t('not_found')); return null; }
    return unit;
  } catch (e) {
    console.error(e);
    renderMessage(t('load_error'));
    return null;
  }
}

async function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  stopPlayer();
  // 小問の途中で別の画面へ移ったら、次に開いたときは1問目から
  resetSpeak();
  if (!(parts[0] === 'u' && parts[2] === 'quiz')) state.quiz = null;
  window.scrollTo(0, 0);
  if (parts[0] === 'u' && parts[1]) {
    const id = parts[1];
    if (!parts[2]) return renderUnit(id);
    if (parts[2] === 'intro') return renderIntro(id);
    if (parts[2] === 's' && parts[3]) return renderScene(id, parts[3]);
    if (parts[2] === 'quiz') return renderQuiz(id);
    if (parts[2] === 'result') return renderResult(id);
  }
  return renderHome();
}

async function start() {
  try {
    [state.strings, state.index] = await Promise.all([getJSON('ui/strings.json'), getJSON('units/index.json')]);
  } catch (e) {
    console.error(e);
    put(document.getElementById('app'), el('p', { class: 'notice' }, 'Dili ma-abli karon. / Could not load.'));
    return;
  }
  setRomaji(load().settings.romaji);
  setJa(load().settings.ja);
  watchGloss();
  window.addEventListener('hashchange', route);
  route();
}

start();
