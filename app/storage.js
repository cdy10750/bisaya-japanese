// localStorage を安全に読み書きする。保存できない環境でもメモリ上で動く。
// Real Life Bisaya の listening/js/storage.js を写し、キーと中身の形を変えたもの。
//
// 保存する中身:
//   settings.romaji  ローマ字を出すか（true / false）
//   settings.ja      日本語訳を出すか（true / false）
//   settings.rate    音声の速さ（1 または 0.75）
//   scenes           終えた場面 { "unit-01/s1": 終えた時刻(ms) }
//   speak            声に出す練習で合格したもの { "unit-01/s1": { e0: true, p1: true } }
//   intro            読んだ導入 { "unit-01": 読んだ時刻(ms) }
//   quiz             小問の結果 { "unit-01": { best, total, last: { score, total, answers, at } } }
const KEY = 'nihongo-bisaya.v1';
let memory = null;
let available = true;

function defaults() {
  return { settings: { romaji: true, rate: 1, ja: false }, scenes: {}, quiz: {}, speak: {}, intro: {} };
}

export function load() {
  if (memory) return memory;
  memory = defaults();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      memory = Object.assign(defaults(), parsed);
      memory.settings = Object.assign(defaults().settings, parsed.settings || {});
    }
  } catch (e) {
    available = false;
  }
  return memory;
}

export function save() {
  if (!memory) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
    available = true;
  } catch (e) {
    available = false;
  }
}

export function isAvailable() {
  load();
  return available;
}
