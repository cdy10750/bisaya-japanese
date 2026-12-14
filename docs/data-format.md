# 単元データの形式

アプリは、ここに書いたデータのファイルを読んで表示するだけ。内容を直す、単元を足すときは、アプリのコードを触らずにデータのファイルだけを直す。
仕様メモ（`docs/spec.md`）の「データの形式」をもとに、実装で足した項目を含めて書いた。

## ファイルの置き場所

| ファイル | 中身 |
| --- | --- |
| `units/index.json` | 単元の一覧。パート、並びの順、公開しているかどうか |
| `units/<id>.json` | 単元1つ分のデータ（例: `units/unit-01.json`） |
| `audio/<id>/…` | 音声。場面と文ごとに1ファイル（例: `audio/unit-01/s1-l1.mp3`） |
| `ui/strings.json` | 画面の文言（ボタン名など）。セブアノ語・英語・日本語 |

## 単元を足す手順（例: 単元2）

1. `units/unit-02.json` を置く（形は下の「単元のデータ」）。
2. `units/index.json` の `unit-02` の `"published"` を `true` にする。
3. 音声を `audio/unit-02/` に置く。
4. `node tools/check-units.mjs` を実行し、「問題なし」になることを確かめる。

アプリのコードは直さなくてよい。一覧は `units/index.json` の並びの順に出る。

## 単元の一覧 `units/index.json`

```json
{
  "parts": [ { "id": 1, "title_ceb": "A1", "title_en": "A1", "title_ja": "A1" } ],
  "units": [
    { "id": "unit-01", "label": "1", "part": 1, "published": true,
      "title_ja": "あいさつ・お礼・謝る", "title_ceb": "…", "title_en": "…" }
  ]
}
```

- `id` はファイル名と同じ。`label` は画面に出す番号（`0-1`、`1`、`T1`、`A1` など）。
- `published` が `false` の単元は「準備中」（Sa dili madugay）と出て、開けない。

## 単元のデータ `units/<id>.json`

```json
{
  "id": "unit-01",
  "part": 1,
  "draft": true,
  "title_ceb": "…",
  "title_ja": "あいさつ・お礼・謝る",
  "scenes": [ … 4つ … ],
  "quiz": [ … 8問 … ]
}
```

- `draft`: 仮のデータなら `true`。画面に「Sulay pa」と出し、音声ファイルがないときは端末の読み上げで代わりに鳴らす。本番のデータでは消すか `false` にする（音声ファイルがないと `check-units.mjs` が問題として知らせ、画面では「音声準備中」になる）。

### 場面（`scenes` の1つ）

| 項目 | 必須 | 中身 |
| --- | --- | --- |
| `id` | ○ | `s1` など。単元の中で重ならない |
| `title_ceb`, `title_ja` | ○ | 場面の名前（一覧に出す） |
| `speakers` |  | 話し手の名前 `{ "A": "Ikaw", "B": "Tanaka-san (amo)" }` |
| `situation_ceb` | ○ | 1. 場面の説明 |
| `dialogue` | ○ | 2. 会話。1文ずつ `{ speaker, ja, kana, romaji, ceb, audio }` |
| `expressions` |  | 3. 言い方。`{ ja, kana, romaji, ceb, to, audio, pair }`。同じ `pair` の言い方は横に並べて見せる（相手による違い）。`pair` のないものは3には出さず、6のまねる練習にだけ出す |
| `notes_ceb` |  | 4. 解説（文の配列） |
| `vocab` |  | 5. 単語と漢字。`{ ja, kana, romaji, ceb }` |
| `speaking` |  | 6. 声に出す練習。`{ prompt_ceb, answer_ja, answer_kana, answer_romaji, audio }` |

- `to`（相手）は次の記号の配列: `boss`（上司）、`coworker`（同僚）、`close`（親しい同僚・友だち）、`customer`（お客さん）。画面ではセブアノ語で出る（`ui/strings.json` の `to_…`）。新しい相手を足すときは、`ui/strings.json` と `app/app.js` の `TO_KEYS`、`tools/check-units.mjs` の `TO` に足す。
- 6の練習は、言えたかどうかをアプリが判定する。マイクと音声認識が使える端末では、言った文を聞き取って比べる。使えない端末では、かなの並べ替えで答える。合格したものは端末に保存する。
- `expressions` と `speaking` には `"asr": ["お疲れ様でした"]` のように、音声認識が出しそうな別の書き方（漢字とかなの違い）を足せる。なくてもよい。
- 6の「音声をまねる練習」は `expressions` を使う。「場面だけを見て自分で言う練習」は `speaking` を使う。

### 小問（`quiz` の1問）

| 項目 | 必須 | 中身 |
| --- | --- | --- |
| `section` | ○ | `vocab`（文字と語彙）、`expression`（会話と表現）、`listening`（聴解）、`reading`（読解） |
| `question_ceb` |  | 問いの指示（セブアノ語） |
| `question_ja`, `question_kana` |  | 問題文（日本語）と読み |
| `passage_ja`, `passage_kana` |  | 読解の本文（メッセージや掲示）。改行は `\n` |
| `audio` |  | 聴解の音声 |
| `script` | 聴解 | 聴解の音声の文 `[{ voice: "m" or "f", ja, kana }]`。結果の画面に出す |
| `choices` | ○ | 選択肢。漢字のない文字列か、漢字があれば `{ "ja": "申し訳ありません", "kana": "もうしわけありません" }` |
| `answer` | ○ | 正しい選択肢の番号（0から数える） |
| `explanation_ceb` | ○ | 解説（結果の画面で、間違えた問題に出す） |

## 日本語の書き方（ふりがな）

- `ja` に漢字まじりの文、`kana` にひらがなの読みを入れる。アプリが2つを突き合わせて、漢字の部分にだけふりがなを付ける。
- 漢字以外の部分（ひらがな、カタカナ、記号、空白）は、`ja` と `kana` で同じにする。カタカナは `kana` の側でカタカナのままでもよい。
- 読みを問う問題などでふりがなを付けたくない漢字は、`kana` の側にもその漢字をそのまま書く（例: `"question_kana": "「朝」は どう よみますか。"`）。
- 突き合わせられない文は `node tools/check-units.mjs` が「ふりがなを付けられない」と知らせる。画面では、読みを文の下に小さく出す。
- ローマ字は `romaji` に書く（長音は `ou`、助詞の「は」は `wa`）。画面上部の切り替えで、出す・消すを選べる。

## 音声

- 1文1ファイルの mp3。会話は `s1-l1.mp3`（場面1の会話1文目）、言い方は `s1-e1.mp3`、聴解は `q5.mp3` のように名付けている。名前は自由で、データの `audio` に書いたパスを読む。
- 同じ文の音声は、`speaking` から同じファイルを指してよい。

## 音声の作り方

- 声とモデルは `units/index.json` の `"audio"` にあります（`m` = 男性の声、`f` = 女性の声）。
- 場面ごとの `"voices": { "A": "f", "B": "m" }` で、会話のだれがどちらの声かを決めます。表現（expressions）は学習者（A）の声で作ります。
- クイズの聞き取りは、`script` の各行の `"voice"` の声で作り、1つのファイルにつなぎます。
- `node tools/make-audio.mjs unit-01` で、足りないファイルの一覧と文字数が出ます。`--run` を付けると実際に作ります（ElevenLabs のクレジットを使います）。
- すでにあるファイルは作り直しません。作り直したいときは、そのファイルを消してから実行します。

## 導入・注意・言い方の注意書き

- 単元の `"intro": { title_ceb, title_en, title_ja, blocks: [{ head_ceb, text_ceb: [...] }] }` は、場面に入る前に読む説明です。あると、場面の一覧の先頭に出て、「始める」はまずここへ進みます。なくてもかまいません。
- 場面の `"caution_ceb"` は、「1. 場面の説明」の下に出る注意（しないとどう思われるか）です。
- 言い方（expressions）の `"warn"` は、組の中でその形の下に出す注意書きです。`"casual"`（上司や客には言わない）か `"light"`（大きな間違いや客には足りない）。文言は `ui/strings.json` の `warn_casual`・`warn_light` にあります。

## 丁寧な形と短い形の扱い（全単元の決まり）

- 学習者が自分で言う練習をするのは、丁寧な形だけです。短い形（`"warn": "casual"`）は「聞いて選ぶ」練習にだけ出ます。組（`pair`）の2つの音声を順不同で聞き、だれに言う形かを選びます。
- 言い方には必ず `to`（だれに言う形か）を付けます。場面には `caution_ceb`（しないとどう思われるか）を付けます。
- 小問には、相手を見て形を選ぶ問題を1問以上入れます（例：相手が上司のとき、丁寧な形と短い形のどちらを言うか）。
- 場面の `"safe_ceb"` は、注意のすぐ下に出す「こう言えば大丈夫」です。`caution_ceb` があるのに `safe_ceb` がないと、チェックでエラーになります。
- 導入の `"check": [{ question_ceb, choices_ceb, answer, explanation_ceb }]` は、読んだあとの確認の問題です。全部に正しく答えるまで、場面へ進むボタンは押せません。
- 会話の行に `"form": "casual"` を付けると、「短い形。聞くだけ。上司には言わない」という印が出ます。
