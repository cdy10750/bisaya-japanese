// 漢字まじりの文（ja）とひらがなの読み（kana）を突き合わせて、ふりがなを付ける区切りを作る。
// 画面（app.js）とデータの点検（tools/check-units.mjs）の両方で使うので、DOM は使わない。
//
// segment('お先に失礼します。', 'おさきにしつれいします。')
//   → [{ base: 'お' }, { base: '先', rt: 'さき' }, { base: 'に' }, { base: '失礼', rt: 'しつれい' }, { base: 'します。' }]
//
// 漢字以外の部分（ひらがな・カタカナ・記号）は ja と kana で同じでなければならない。
// カタカナは、kana の側でひらがなで書いても、カタカナのまま書いてもよい。
// kana の側に漢字をそのまま残すと、その漢字にはふりがなを付けない（「朝」の読みを問う問題など）。
// 突き合わせられないときは null を返す。

const KANJI = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/;

export function toHiragana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 漢字の続く部分と、それ以外の部分に分ける
function runs(text) {
  const out = [];
  for (const ch of text) {
    const kanji = KANJI.test(ch);
    const last = out[out.length - 1];
    if (last && last.kanji === kanji) last.text += ch;
    else out.push({ text: ch, kanji });
  }
  return out;
}

export function segment(ja, kana) {
  if (!ja) return [];
  const parts = runs(ja);
  if (!parts.some((p) => p.kanji)) return [{ base: ja }];
  if (!kana) return null;
  const pattern = parts.map((p) => (p.kanji ? '(.+?)' : escapeRe(toHiragana(p.text)))).join('');
  const m = new RegExp(`^${pattern}$`, 'u').exec(toHiragana(kana));
  if (!m) return null;
  let g = 1;
  return parts.map((p) => {
    if (!p.kanji) return { base: p.text };
    const rt = m[g++];
    return rt === p.text ? { base: p.text } : { base: p.text, rt };
  });
}
