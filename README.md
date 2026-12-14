# セブアノ語話者向け日本語アプリ（Nihongo para sa Bisaya）

セブアノ語で解説する日本語学習アプリ。目標は JFT-Basic の A2（200点以上）と、職場と生活で言いたいことを日本語で言える力。
仕様は `docs/spec.md`。Real Life Bisaya から流用した部分は `docs/rlb-reuse.md`。

いまは最初の版で、「単元1 あいさつ・お礼・謝る」だけが仮のデータで動く。

## 中身

| 場所 | 中身 |
| --- | --- |
| `index.html` | アプリの入口（1枚） |
| `app/` | アプリ本体。`app.js`（画面）、`player.js`（音声）、`storage.js`（進み具合の保存）、`ruby.js`（ふりがな）、`style.css` |
| `units/` | 単元のデータ。`index.json`（一覧）と `unit-XX.json`（単元ごと） |
| `audio/` | 音声（まだない） |
| `ui/strings.json` | 画面の文言（セブアノ語・英語・日本語） |
| `tools/` | データの点検 `check-units.mjs`、ネイティブ確認の一覧を作る `build-native-check.mjs` |
| `docs/` | 仕様メモ、流用の報告、データの形式、ネイティブ確認の一覧 |

フレームワークもビルドの手順もない。ファイルをそのまま公開する。

## 手元で動かす

```bash
python3 -m http.server 8000
```

ブラウザで http://localhost:8000/ を開く（`file://` では JSON を読めないので、上のようにサーバーを立てる）。

## 単元を足す・直す

データのファイルだけを直す。手順と形式は `docs/data-format.md`。直したら点検する。

```bash
node tools/check-units.mjs
```

画面の文言や単元の名前を直したら、ネイティブ確認の一覧を作り直す。

```bash
node tools/build-native-check.mjs
```

## 公開（Cloudflare Workers）

Real Life Bisaya と同じく、Cloudflare Workers の静的アセットで公開する。ログインがないので Worker のコードはなく、`wrangler.jsonc` は名前と公開するフォルダだけ。公開しないファイルは `.assetsignore` に書いてある。

どちらかの方法で公開する。

- **GitHub とつなぐ（おすすめ）**: Cloudflare のダッシュボードで Workers & Pages → Create → Import a repository から、このリポジトリを選ぶ。ビルドのコマンドは空のまま、公開のコマンドは `npx wrangler deploy`。以後は `main` に入るたびに公開される。
- **手元から公開する**: `npx wrangler deploy`（初回は `npx wrangler login`）。

公開先は `https://bisaya-japanese.<アカウントのサブドメイン>.workers.dev/`（Real Life Bisaya と同じアカウントなら `bisayacebuano.workers.dev`）。名前は `wrangler.jsonc` の `name` で変えられる。

## 進み具合の保存

ログインなし。終えた場面、小問の結果、ローマ字の表示、音声の速さを、端末の `localStorage`（キー `nihongo-bisaya.v1`）に保存する。別の端末とは共有しない。
