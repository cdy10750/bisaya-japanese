# Real Life Bisaya から流用できる部分の報告

2026-12-14 に Real Life Bisaya（`cdy10750/real-life-bisaya`、`main` の `736e017`）のコードを読んだ結果。
仕様メモ（`docs/spec.md`）の「Real Life Bisaya との関係」の表に沿って、どこまで使えるかをまとめる。
Real Life Bisaya のリポジトリには何も変更していない。

## 全体の作り

- フレームワークもビルドの手順もない、素の HTML と JavaScript。アプリごとに HTML が1枚あり、画面は JavaScript で描き替える（多くはハッシュ `#…` で画面を切り替える）。
- `package.json` も GitHub Actions もない。`tools/*.mjs` は Node でデータの JSON を作り直すためのもの。
- 共通の部品 `shared/site.js`（約3000行）が全アプリの頭で読み込まれ、上部のバー、ログインと同期、ランキング、バッジなどを入れている。
- ふりがな（ルビ）を表示する仕組みはどこにもない。

## 判定のまとめ

| 区分 | 項目 | 判定 | 使う元のコード | 今回の扱い |
| --- | --- | --- | --- | --- |
| 流用を検討する部分 | 画面の構成 | 小さく直せば使える | Listening の画面切り替え（`listening/js/app.js` の `route()`、`renderHome()`、`renderScene()`、`renderConv()`）と DOM を作る関数 `el()`・`put()` | `el()`・`put()` はそのまま写した。画面切り替えは同じ考え方（ハッシュで一覧 → 場面 → 学習）で新しく書いた |
| 流用を検討する部分 | 進み具合の記録 | 端末に保存する部分はそのまま使える | `listening/js/storage.js`（`localStorage` に1つのキーで保存し、保存できない環境ではメモリで動く） | ほぼそのまま写した。キーの名前と中身の形だけ変えた |
| 流用を検討する部分 | 音声の再生 | そのまま使える | `listening/js/player.js` の `Player`（1文1ファイル、同時に1つだけ再生、速さ 0.75×、iPhone の Safari で速さが戻る問題の対策、ファイルがないときの扱い） | ほぼそのまま写した。仮データのあいだだけ、音声ファイルがないときに端末の読み上げで代わりに鳴らす機能を足した（下の「足したもの」） |
| 流用を検討する部分 | 公開の方法 | 設定を減らせば同じ方法で公開できる | `wrangler.jsonc` と `.assetsignore`（Cloudflare Workers の静的アセット） | ログイン用の Worker、Durable Objects、定期実行、Discord の設定を外した最小の `wrangler.jsonc` を作った |
| 変える部分 | 学ぶ言語の向き | 新しく作る | — | 日本語の文を学び、説明はセブアノ語 |
| 変える部分 | 画面の言語 | 考え方だけ使う | Listening の `listening/data/i18n/*.json` と `t(key, {params})` | 画面の文言を `ui/strings.json` の1ファイルにまとめた（セブアノ語・英語・日本語の3列。アプリはセブアノ語を使う） |
| 変える部分 | ログイン | 使わない | `worker/index.js`（Discord ログイン、`ProgressStore`）、`shared/site.js` の同期 | 最初の版はログインなし。`site.js` は写さない |
| 変える部分 | 日本語の表示 | 新しく作る | なし | ふりがなとローマ字の表示、ローマ字の表示切り替えを作った |
| 変える部分 | 小問 | 新しく作る | なし（各アプリの選択問題は形式が違う） | JFT-Basic の4セクションの選択問題を作った |
| 変える部分 | データの持ち方 | 新しく作る | Listening はデータを JSON に分けている（考え方は同じ） | `units/index.json` と `units/unit-XX.json` に分けた |

## 項目ごとの詳しい内容

### 1. 画面の構成（一覧から場面を選んで学ぶ流れ）

- いちばん近いのは Listening。`#home`（レベル×場面の一覧）→ `#scene-…`（会話の一覧）→ `#conv-…`（学習）を `route()` で切り替えている。
- Course（`course/index.html`）は一覧と詳細だけのいちばん単純な形。Patterns と Speak は1枚の HTML の中で一覧と練習の表示を切り替えている。
- 見た目は、各アプリが自分の `<style>` を持っている（共通の CSS ファイルはない）。色を CSS 変数で持ち、暗い画面にも対応し、幅 560px の1列で作っている。今回もこの色と1列の形を使った。
- 写さないもの: 上部のバーや検索、報告ボタンは `shared/site.js` に入っていて、ログインやランキングと分けられないので使わない。

### 2. 進み具合の記録（終えた場面や正解数を覚える仕組み）

- 各アプリが `localStorage` に自分のキーで保存している（Listening は `cebuano-listening.v1`、Speak は `loved-ones-v1`、Patterns は `rlb-patterns-v1`、Course は `rlb-course`）。
- ログインしたときだけ、Worker がページに `__RLB_SYNC__` を入れ、`site.js` が `localStorage` への書き込みを見張ってサーバー（Durable Object の `ProgressStore`）へ送る。ログインしていなければ、端末の保存だけで動く。
- 連続日数や今日の目標（`site.js` の `rlb-activity`、`achievements()`）は `site.js` の中にあり、ほかの機能と絡んでいる。使うなら小さく書き直すほうがよい（最初の版には入れていない）。
- 今回は Listening の `storage.js` を写し、キーを `nihongo-bisaya.v1` にした。

### 3. 音声の再生（文ごとに再生するボタン）

- `listening/js/player.js` の `Player` がいちばんよくできている。文ごとに `Audio` を持ち、新しく再生すると前の再生を止める（同時に1つだけ鳴る）。続けて再生、くり返し、速さ 0.5×・0.75×・1× がある。
- iPhone の Safari では、音声を読み込むと速さが元に戻るので、`defaultPlaybackRate` も合わせて設定し、再生が始まったときにもう一度設定している。そのまま使える。
- 自動再生を止められた（`NotAllowedError`）ときは「ファイルがない」と扱わない作りになっている。これもそのまま使える。
- Real Life Bisaya は、音声ファイルがないとき読み上げで代わりに鳴らさず「音声準備中」と出す方針。今回もこの方針に従い、本番のデータでは同じ動きにした。仮データ（単元データに `"draft": true` がある単元）のあいだだけ、端末の読み上げ（日本語）で代わりに鳴らし、そのことを画面に出す。

### 4. 公開の方法

- Real Life Bisaya は Cloudflare Workers の静的アセットで公開している（`wrangler.jsonc` の `assets.directory: "."`）。ログインの確認のために Worker を先に動かしている（`run_worker_first: true`）。
- リポジトリには GitHub Actions がないので、公開は `wrangler deploy` か、Cloudflare のダッシュボードで GitHub とつないだ自動公開のどちらか（コードからは分からない）。
- 今回はログインがないので、Worker のコードは要らない。`name`、`compatibility_date`、`assets.directory` だけの `wrangler.jsonc` と、公開しないファイルを書いた `.assetsignore` を作った。同じ Cloudflare のアカウントで、同じ手順で公開できる（手順は `README.md`）。
- ホーム画面に追加できるようにする仕組み（`manifest.webmanifest`、Trainer の `sw.js`）もある。最初の版には入れていない。

## 足したもの・新しく作ったもの

- ふりがな: 単元データの `ja`（漢字まじり）と `kana`（ひらがなの読み）を突き合わせて、漢字の部分にだけふりがなを付ける。突き合わせられない文は `tools/check-units.mjs` が知らせる。
- ローマ字の表示切り替え: 画面上部の切り替えで、全画面のローマ字を出す・消す。選んだ状態は端末に残る。
- 仮データ用の読み上げ: 上の3節のとおり。
- JFT-Basic 形式の小問: 文字と語彙、会話と表現、聴解、読解を各2問。最後にまとめて結果と、間違えた問題の解説を出す。
