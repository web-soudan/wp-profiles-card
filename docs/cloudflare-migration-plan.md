# wp-profiles-card Cloudflare Workers 移行プラン

作成日: 2026-08-01
ブランチ: `feature/cloudflare-workers-migration`
前提資料: セルフホスト調査メモ（Express 版のまま VPS / Docker で動かす場合の手順・ハマりどころ）

---

## 1. ゴール

`profiles.wordpress.org` のプロフィールカード（SVG）を、**自社ドメイン上の Cloudflare Workers で配信する**。

- サーバ（VPS / systemd / pm2 / nginx）を持たない構成にする
- ディスクキャッシュ前提の設計を、Workers のストレージ（KV / Cache API）に置き換える
- 上流（`donini/wp-profiles-card`）の WP.org マークアップ追随修正を、あとから取り込める形を保つ

### スコープ外（今回はやらない）

- カードのデザイン変更、新パラメータの追加
- 上流へのコントリビュート

---

## 2. 現状コードの Cloudflare 非互換ポイント

Workers は Node.js ランタイムではなく、V8 isolate 上の Web 標準 API + 一部 Node 互換 API で動く。
`fs` によるディスク I/O と `eval` 系（EJS のランタイムコンパイル）が使えないのが二大障壁。

| # | 箇所 | 何が動かないか | 対応方針 |
|---|---|---|---|
| 1 | [routes/index.js:16-17](../routes/index.js#L16-L17), [:67-103](../routes/index.js#L67-L103) | `fs.existsSync` / `mkdirSync` / `writeFileSync` / `res.sendFile` でカードをディスクにキャッシュ | KV + Cache API に置換（→ §5） |
| 2 | [drawCard.js:629](../drawCard.js#L629) | バッジアイコン SVG を `fs.readFileSync` で読み込み（282 ファイル / 1.1MB） | ビルド時に JS モジュールへインライン化（→ §6 Phase 2） |
| 3 | [process.js:125-164](../process.js#L125-L164) | `fs.readdirSync` / `statSync` でキャッシュ済みユーザー一覧を生成（`/users`） | ルートごと削除 |
| 4 | [app.js:1-24](../app.js#L1-L24) | Express 5 + morgan + cookie-parser。Workers には `http.createServer` がない | Hono に置き換え（ルートは 6 本だけ） |
| 5 | [app.js:14-15](../app.js#L14-L15), `views/*.ejs` | EJS はテンプレートを実行時に `new Function` でコンパイルする。Workers は動的コード生成を禁止している | テンプレートリテラルの関数に書き換え（全 8 ファイル・計 75 行） |
| 6 | [routes/index.js:157](../routes/index.js#L157) 他 | `gray-matter` が `readme.md` / `create.md` / `changelog.md` をディスクから読む | ビルド時に HTML へ事前レンダリングして JS モジュール化 |
| 7 | [app.js:21-22](../app.js#L21-L22) | `express.static` による `/static` 配信 | Workers Static Assets（`assets` 設定）へ |
| 8 | `axios`（3 ファイル） | Node の http アダプタ前提。`nodejs_compat` があれば動くが不要な重さ | 標準 `fetch` に置換 |
| 9 | [bin/www](../bin/www) | `http.createServer` / `PORT` | 不要（`export default { fetch }`） |
| 10 | `cheerio` | 純 JS なので `nodejs_compat` 下で動く見込みだが**未検証**、かつ HTML パースは CPU を食う | Phase 1 でそのまま採用 → CPU 実測後に判断（→ §8） |
| 11 | `canvas` / `node-html-to-image` / `node-font2base64` | ネイティブビルド・Chromium DL。Workers では論外 | 削除（コード上どこからも require されていない） |

---

## 3. 採用するアーキテクチャ

```
                 ┌─────────────────────────────┐
   ブラウザ ───▶ │ Cloudflare CDN (Cache API)   │  ← 完成した SVG を URL 単位でキャッシュ
   GitHub 等     └──────────────┬──────────────┘
                                │ MISS
                 ┌──────────────▼──────────────┐
                 │ Worker (Hono)               │
                 │  /card /json /  /create ... │
                 └──┬────────────┬─────────────┘
                    │            │
        ┌───────────▼──┐   ┌─────▼──────────────────┐
        │ KV           │   │ 外部 fetch             │
        │ プロフィール │   │ profiles.wordpress.org │
        │ + avatar     │   │ secure.gravatar.com    │
        │ (TTL 6h)     │   └────────────────────────┘
        └──────────────┘
                 ┌─────────────────────────────┐
                 │ Static Assets (assets/)      │  ← /static/** の CSS・画像・favicon
                 └─────────────────────────────┘
```

**技術選定**

| 項目 | 採用 | 理由 |
|---|---|---|
| ルーティング | [Hono](https://hono.dev/) | Workers 標準的な選択。Express 風 API でルート 6 本の移植が最短。依存が軽い |
| 静的ファイル | Workers Static Assets | Pages ではなく Workers 側に統合。無料・別デプロイ不要 |
| データキャッシュ | Workers KV | スクレイピング結果（プロフィール JSON + avatar base64）を保存 |
| レスポンスキャッシュ | Cache API / `Cache-Control` | 完成 SVG は CDN 任せ。オリジン実行そのものを減らす |
| HTML パース | cheerio（暫定） | 上流の修正差分をそのまま当てられる。CPU 実測次第で `HTMLRewriter` へ |

**Pages ではなく Workers を選ぶ理由**: 静的ファイルとサーバロジックが 1 デプロイにまとまり、KV バインディングの扱いも素直なため。

---

## 4. 移行後のディレクトリ構成

```
wp-profiles-card/
├── src/
│   ├── index.js              # エントリ。Hono アプリを export default
│   ├── routes/
│   │   ├── card.js           # GET /card
│   │   ├── json.js           # GET /json
│   │   └── pages.js          # GET / , /create , /changelog
│   ├── lib/
│   │   ├── profile.js        # ← 現 process.js のスクレイピング部（上流追随の対象）
│   │   ├── draw-card.js      # ← 現 drawCard.js（fs 依存を除去した純関数）
│   │   ├── cache.js          # KV read/write + Cache API ヘルパー
│   │   ├── params.js         # クエリパラメータの検証・正規化
│   │   └── escape.js         # SVG / HTML エスケープ
│   ├── views/
│   │   └── layout.js         # ← 現 views/*.ejs をテンプレートリテラル化
│   └── generated/            # ビルド生成物（.gitignore 対象）
│       ├── badge-icons.js    #   dashicons 282 種のインライン SVG
│       └── pages.js          #   readme/create/changelog の HTML
├── scripts/
│   └── build-generated.mjs   # src/generated/** を生成
├── assets/
│   └── static/               # ← 現 public/ をここへ移動（URL が /static/** になる）
├── docs/
│   └── cloudflare-migration-plan.md   # このファイル
├── wrangler.toml
├── package.json
└── readme.md / create.md / changelog.md   # 原稿として維持
```

**`public/` → `assets/static/` へ移す理由**: Static Assets はディレクトリ構造がそのまま URL になる。1 階層挟むだけで既存マークアップの `/static/stylesheets/style.css` が無改修で通る。

---

## 5. キャッシュ設計（現行のディスクキャッシュからの置き換え）

現行は「完成した `card.svg` をユーザー名ディレクトリに永久保存し、`?refresh=true` が来るまで返し続ける」。
これをそのまま KV に移すと、**色パラメータの組み合わせごとに別キャッシュが必要**になって破綻する。2 層に分ける。

### 5-1. KV：スクレイピング結果をキャッシュ（重い処理の削減）

```
key   : profile:v1:<username>
value : { userName, name, avatar, memberSince, badges[], avatarDataUri, fetchedAt }
TTL   : 21600 秒（6 時間）— expirationTtl で自動失効
```

- 外部 fetch 2 本（WP.org プロフィール + Gravatar 画像）と HTML パースの結果をまとめて保存する
- **SVG そのものは保存しない**。文字列組み立ては十分に軽いのでリクエスト毎に実行する
- これにより色パラメータが何通りあっても KV エントリは 1 ユーザー 1 件
- `?refresh=true` は KV 読み飛ばし + 書き直し

### 5-2. Cache API / レスポンスヘッダ：完成 SVG のエッジキャッシュ

```
Cache-Control: public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400
```

- URL（クエリ込み）が丸ごとキーになるので、色違いも自動で別キャッシュされる
- バッジは頻繁に変わらないので実用上この TTL で十分。上流の 6 時間より短くしたければ数値だけ調整
- `?refresh=true` のときは `Cache-Control: no-store` を返してキャッシュ汚染を防ぐ
- 現行コードには `Cache-Control` が一切無い（調査メモ 3-5）。これはここで解消する

### 5-3. 廃止するもの

- `static/avatar/<user>/card.svg` の直リンク配信 → 廃止。互換性は不要（自社で新規に立てるため）
- `card.json` のディスク書き出し（[routes/index.js:138](../routes/index.js#L138)）→ 書く必要がない。KV のプロフィールキャッシュで足りる

---

## 6. 実装ステップ

各 Phase の末尾に「完了条件」を置く。Phase 単位でコミットする。

### Phase 0 — 掃除と土台（0.5 日）

1. `package.json` から `canvas` / `node-html-to-image` / `node-font2base64` を削除（未使用・調査済み）
2. `wrangler` を devDependency に追加、`package-lock.json` を生成してコミット
3. `wrangler.toml` を追加（→ §7）
4. `.gitignore` に `.wrangler/` `src/generated/` `.dev.vars` を追加
5. `npx wrangler dev` が「Hello World を返すだけの Worker」で起動することを確認

**完了条件**: `wrangler dev` が起動し、`http://localhost:8787/` が 200 を返す

### Phase 1 — スクレイピングを Workers 上で動かす（1 日）

1. `src/lib/profile.js` を作成。現 `process.js` の `processCard()` を移植し、`axios.get` → `fetch` に変更
   - **セレクタのロジックは 1 文字も変えない**（上流の修正を手で当てられるようにするため）
   - `trackEvent` は移植しない（GA 送信は廃止。→ §9）
   - `getDirectories` / `getDirectoryDateTime` は移植しない（`/users` 廃止に伴い不要）
2. `GET /json` を Hono で実装。KV キャッシュを噛ませる
3. username バリデーションを追加（→ §10-1）

**完了条件**: `wrangler dev` で `/json?username=<自分の ID>` が現行 Express 版と同じ JSON を返す。
`wrangler dev` のログで CPU 時間を確認し、§8 の判断材料にする

### Phase 2 — バッジアイコンのインライン化（0.5 日）

1. `scripts/build-generated.mjs` を作成
   - `assets/static/images/svg/*.svg` を読み、`{ "dashicons-code": "<svg ...>...</svg>" }` の形で `src/generated/badge-icons.js` に出力
   - **`<svg>` ラッパは剥がさない**。カード側の CSS が `.badge-xxx svg path { fill: ... }` という形で入れ子の `<svg>` を前提にしているため、剥がすとバッジの色が当たらなくなる
   - 同時に `readme.md` / `create.md` / `changelog.md` を markdown-it で HTML 化して `src/generated/pages.js` に出力
2. `package.json` に `"prebuild"` 相当のスクリプトを追加し、`dev` / `deploy` の前に必ず走らせる
3. `src/lib/draw-card.js` の `fs.readFileSync(iconPath)` を `BADGE_ICONS[dashClass]` に置換
   - **未知のクラス名が来たときのフォールバック**を入れる（現行は `readFileSync` が throw して 500 になる）

282 種すべてバンドルしても、Worker のスクリプトサイズ上限（Free 3 MiB / Paid 10 MiB・gzip 後）には余裕がある想定。
実測が上限に近ければ、使用実績のある dashicons だけに絞る。

**完了条件**: `npm run build` で `src/generated/*.js` が生成され、Git 管理外になっている

### Phase 3 — SVG 生成と `/card`（1 日）

1. `src/lib/draw-card.js` を完成させる（`fs` / `https` の require を除去。残りは純粋な文字列組み立て）
2. avatar 取得を `fetch` + `arrayBuffer` → base64 に置換
   - `nodejs_compat` 下なら `Buffer.from(buf).toString('base64')` が使える。使わないなら自前ヘルパー
3. `GET /card` を Hono で実装。KV → 無ければスクレイピング → SVG 組み立て → `Cache-Control` 付きで返す
4. パラメータのサニタイズを追加（→ §10-2）
5. ユーザーが見つからない場合のレスポンスを決める（→ §11 未決事項 Q2）

**完了条件**: `/card?username=<ID>` が現行 Express 版と**バイト単位で同等**（キャッシュ由来の差分を除く）の SVG を返す。
badges / header / avatar / link / 各色パラメータの全組み合わせを目視確認

### Phase 4 — 静的ページと静的ファイル（0.5 日）

1. `public/` → `assets/static/` へ `git mv`
2. `views/*.ejs` を `src/views/layout.js` のテンプレートリテラルに書き換え（計 75 行）
3. `GET /` `/create` `/changelog` を `src/generated/pages.js` から返すよう実装
4. **上流由来の残骸を除去**（→ §9）
   - `views/top.ejs` の GA タグ `G-PNYD5D2KPJ`（上流作者のプロパティ。放置すると自社訪問者のデータが上流へ流れる）
   - `cardpress.us` 固定リンク・OGP（`routes/index.js` / `views/*.ejs` / `readme.md` / `create.md`）
   - `GET /users` ルートを削除
5. `readme.md` / `create.md` の文面を自社ドメイン向けに書き換え

**完了条件**: `/` `/create` `/changelog` が崩れずに表示され、`/static/**` が 200。`cardpress.us` の grep 結果が 0 件

### Phase 5 — 本番デプロイ（0.5 日）

1. Cloudflare アカウントに KV namespace を作成（本番用 / preview 用）
2. `wrangler deploy` で `*.workers.dev` に出して疎通確認
3. カスタムドメインを割り当て（→ §11 未決事項 Q1）
4. GitHub Actions で `main` への push 時に自動デプロイ（`cloudflare/wrangler-action`、`CLOUDFLARE_API_TOKEN` は Secrets）

**完了条件**: 自社ドメインの `/card?username=...` が GitHub の README 上で画像として表示される

### Phase 6 — 後片付け（0.5 日）

1. 旧 Express 一式（`app.js` / `bin/` / `routes/` / `process.js` / `drawCard.js` / `views/`）を削除
2. `readme.md` に「Cloudflare Workers での動かし方」を追記（上流 README には記載が無い）
3. `docs/` にキャッシュ TTL・KV キー設計・上流追随手順を残す

**合計目安: 4.5 日**

---

## 7. `wrangler.toml` 案

```toml
name = "wp-profiles-card"
main = "src/index.js"
compatibility_date = "2026-08-01"
compatibility_flags = ["nodejs_compat"]

# public/ を assets/static/ に移すことで、URL が /static/** になる
[assets]
directory = "./assets"
binding = "ASSETS"

[[kv_namespaces]]
binding = "PROFILE_CACHE"
id = "<本番の namespace id>"
preview_id = "<preview の namespace id>"

[observability]
enabled = true

# カスタムドメイン割り当て後に有効化
# [[routes]]
# pattern = "cards.example.com"
# custom_domain = true
```

- `nodejs_compat` は cheerio と `Buffer` のため。Phase 1 の検証結果次第で外せる可能性がある
- `wrangler.jsonc` 形式でも可。既存のチーム慣習に合わせる

---

## 8. 制限とコスト（要注意点）

| 項目 | Free | Paid（$5/月〜） | 本アプリでの影響 |
|---|---|---|---|
| リクエスト数 | 10万/日 | 従量 | カード表示は CDN キャッシュで吸収されるのでまず届かない |
| **CPU 時間 / リクエスト** | **10ms** | 30秒（既定） | **最大のリスク。§8-1 参照** |
| サブリクエスト / リクエスト | 50 | 1000 | 本アプリは 2 本（プロフィール + avatar）。問題なし |
| スクリプトサイズ | 3 MiB (gzip) | 10 MiB (gzip) | バッジ SVG 282 種を入れても余裕の想定。Phase 2 で実測 |
| KV | 読み 10万/日・書き 1000/日 | 従量 | 書き込みは 1 ユーザー 6 時間に 1 回。1000/日 に収まるかは利用者数次第 |

※ 数値は変わりうるため、実装着手時に公式ドキュメントで再確認すること。

### 8-1. CPU 10ms 問題

Free プランは 1 リクエストあたり CPU 10ms。cheerio による HTML パースは、WP.org のプロフィールページ（数十〜数百 KB）に対してこれを超える可能性がある。

**判断フロー**:

1. Phase 1 で `wrangler dev` / 本番の Observability から実 CPU 時間を計測する
2. 10ms に収まる → Free のまま進める
3. 超える → 以下のどちらか
   - **(A) Workers Paid（$5/月）にする** — 最短。コード変更なし。**推奨**
   - **(B) cheerio を `HTMLRewriter` に置き換える** — Cloudflare ネイティブのストリーミングパーサで CPU をほぼ使わない。ただし上流の修正差分が当てられなくなる（§9 のトレードオフ）

KV キャッシュがヒットしている限りパースは走らないので、実際に 10ms を要求されるのは 6 時間に 1 回・ユーザーあたりだけ、という点も判断材料にする。

---

## 9. 上流フォーク追随の方針

このリポジトリは `donini/wp-profiles-card` のフォークで、**WP.org 側のマークアップ変更に対する修正が上流から流れてくる**（直近の `wp-p2-hero` 対応 = commit c40a988 がまさにそれ）。全面書き換えすると `git merge upstream/main` は事実上使えなくなる。

**方針**: 追随が必要なのは実質「セレクタと抽出ロジック」だけ。ここを 1 ファイルに隔離し、手作業で差分を当てられる状態を保つ。

- `src/lib/profile.js` は現 `process.js` の `processCard()` を**変数名・コメント含めてそのまま**移植する（`axios` → `fetch` の 1 行だけが差分）
- 上流に修正が入ったら `git diff` を目視して該当箇所を手で反映する
- そのため §8-1 の (B)（HTMLRewriter 化）は、CPU が本当に足りないときの最後の手段とする

**逆に、上流から切り離してよいもの**（自社ホストでは害になるため Phase 4 で除去）:

- GA タグ `G-PNYD5D2KPJ`（`views/top.ejs`）— 上流作者のプロパティ。自社訪問者のアクセスが上流へ送られる
- `Process.trackEvent` の GA4 Measurement Protocol 送信 — 同上。計測したい場合は Cloudflare の Workers Analytics / Analytics Engine で代替する
- `cardpress.us` 固定リンクと OGP（`og:site_name` が上流作者名になっている）
- `/users` ルート — キャッシュ済みユーザー一覧を無認証で全公開する。自社ホストでは公開する理由がない

---

## 10. 移行と同時に直す不具合・脆弱性

書き換えるついでに直すべきもの。移行と独立に必要な修正だが、別 PR にすると二度手間になる。

### 10-1. username の未検証（[routes/index.js:36-39](../routes/index.js#L36-L39)）

```js
if (!username) {
  res.render('user-not-found', ...);   // ← return が無い
}
username = username.trim().toLowerCase();  // ← username 未指定だとここで throw
```

- `return` 漏れで、`?username=` なしのアクセスが 500 になる（レスポンス二重送出）
- 値の検証が無いため、任意文字列がそのまま `profiles.wordpress.org/<値>` の URL とディスクパスに連結される

**対応**: `^[a-z0-9][a-z0-9._-]{0,60}$` 程度のホワイトリストで弾き、不正なら 400。`encodeURIComponent` して URL を組む。

### 10-2. 色パラメータが未サニタイズのまま SVG の `<style>` に入る

`headerColor` などが検証なしに CSS へ埋め込まれる。既定値 `'82878C;'`（末尾セミコロン付き）が示すとおり、任意の CSS プロパティを注入できる。SVG は URL 直アクセス時にスクリプトが動く形式なので、実害のある入口になりうる。

**対応**: `^[0-9a-fA-F]{3,8}$` にマッチしない値は既定色にフォールバック。

### 10-3. バッジ名・氏名が未エスケープで SVG に入る

`<text>${badgeName}</text>` が生テキスト。WP.org 由来の値なので直ちに危険ではないが、`&` を含む表示名で SVG 自体が壊れる。

**対応**: `& < > " '` をエスケープするヘルパーを通す。

### 10-4. `/card` のエラーハンドリング（[routes/index.js:105-107](../routes/index.js#L105-L107)）

SVG 生成に失敗すると `console.error` するだけでレスポンスを返さず、リクエストがハングする。

**対応**: エラー時は 502 + エラー内容を描いたフォールバック SVG を返す（`Cache-Control: no-store` 付き）。

---

## 11. 未決事項（着手前に確認したい）

| # | 内容 | 選択肢 |
|---|---|---|
| Q1 | **配信ドメイン** | `cards.web-soudan.co.jp` のようなサブドメインを新設するか、既存ドメインのパス配下にするか |
| Q2 | **HTML ページ（`/` `/create` `/changelog`）を残すか** | (a) 全部残す（Phase 4 が必要）/ (b) `/card` `/json` だけの API 専用にして Phase 4 を大幅に削る。**自社利用が主目的なら (b) で 1 日短縮できる** |
| Q3 | **プラン** | Free で始めて CPU 超過なら Paid に上げる（推奨）/ 最初から Workers Paid |
| Q4 | **上流追随を続けるか** | 続ける（§9 の制約を守る）/ 完全に独自フォークにする（HTMLRewriter 化など自由度が上がる） |
| Q5 | **アクセス計測** | 不要 / Cloudflare Web Analytics / Analytics Engine |

---

## 12. 受け入れ条件

- [ ] `/card?username=<既知の ID>` が SVG を返し、GitHub の README に画像として埋め込める
- [ ] 同じカードが現行 Express 版と視覚的に一致する（バッジ数 0 / 1 / 奇数 / 偶数 / 20 以上で確認）
- [ ] `badges` `header` `avatar` `link` `refresh` と 5 種の色パラメータがすべて現行と同じ挙動
- [ ] 存在しないユーザー名で 404 相当が返り、ハングしない
- [ ] `?username=` 省略で 400 が返る（500 にならない）
- [ ] `/json?username=<ID>` が CORS ヘッダ付きで JSON を返す
- [ ] 2 回目以降のアクセスで KV ヒットし、外部 fetch が発生しない
- [ ] レスポンスに `Cache-Control` が付き、Cloudflare の `cf-cache-status: HIT` を確認できる
- [ ] `?refresh=true` でキャッシュを無視して再取得できる
- [ ] `/static/stylesheets/style.css` などが 200
- [ ] リポジトリ全体の grep で `cardpress.us` と `G-PNYD5D2KPJ` が 0 件
- [ ] `main` への push で GitHub Actions が自動デプロイする

---

## 13. 実装結果（2026-08-01）

Phase 0〜4・6 と Phase 5 の設定ファイルまで実装済み。`wrangler dev` での確認結果は以下。

### 出力の同等性

移行前の `drawCard.js` を git から取り出して同じ入力で描画させ、Worker の `/card` と突き合わせた。
**空白と後述のセミコロン以外は完全一致。** 検証したパラメータは
`badges` / `header` / `avatar` / `link` / 5 種の色 / それらの組み合わせ。

差分は 2 種類のみ。

1. 既定色の末尾の余分なセミコロン（`fill: #82878C;;` → `fill: #82878C;`）— §10-2 の対応による意図した変更
2. バッジ SVG の前後の改行 — ビルド時に `trim()` しているため。描画には影響しない

### 計測値

| 項目 | 実測 | 上限 | 判定 |
|---|---|---|---|
| バンドルサイズ | 576 KiB / **gzip 161.8 KiB** | Free 3 MiB (gzip) | 余裕あり。バッジ 284 種すべて同梱で問題なし |
| cheerio/slim のパース CPU | **約 3.1 ms**（156 KB の HTML） | Free 10 ms | **Free プランで足りる見込み**（§8-1 の (A)/(B) は不要） |
| KV ヒット時のレスポンス | 約 3 ms | — | キャッシュミス時は約 1.8 秒（外部 fetch 2 本） |
| サブリクエスト | 2 本 | Free 50 | 問題なし |

CPU はローカル Node での計測値。本番では Observability（有効化済み）で実測を確認する。

### 実装時に変えた判断

- **HTML パーサは `cheerio/slim`**（`cheerio` 本体ではなく）。undici 依存を持たず htmlparser2 ベースで軽い。
  `nodejs_compat` 下で問題なく動作し、上流と同じセレクタがそのまま通ることを確認済み。
- **サイト URL はハードコードしない**。`SITE_URL` 未設定時はリクエストの Host から組み立てる。
  ドキュメント中の URL 例は `{{SITE_URL}}` プレースホルダーにして表示時に置換する（→ Q1 は未決のままでも動く）。
- **Q2 は「HTML ページを残す」を採用**。`/` `/create` `/changelog` は移行前と同じく提供する。
- **`dashicons-buddicons-buddypress-logo.sv`** という拡張子が欠けたファイル（上流のバグ）を `.svg` へ修正した。
  移行前はこのバッジを持つユーザーのカードが `readFileSync` で落ちていた。

### 残作業

- KV namespace の作成と `wrangler.toml` への id 記入（→ [deployment.md](deployment.md)）
- GitHub Secrets（`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`）の登録
- 独自ドメインの割り当て（Q1）
- 本番デプロイと疎通確認

---

## 14. ロールバック

- Cloudflare ダッシュボードから 1 つ前の Worker バージョンへ即時ロールバックできる（`wrangler rollback`）
- Express 版は Phase 6 で削除するまでリポジトリに残る。削除後も `main` の履歴から復元可能
- 最悪の場合の退避先として、調査メモの Dockerfile 案（VPS / Fly.io / Cloud Run）はそのまま有効
