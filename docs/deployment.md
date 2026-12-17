# デプロイと開発手順

Cloudflare Workers で動かすための手順。設計の背景は [cloudflare-migration-plan.md](cloudflare-migration-plan.md) を参照。

---

## ローカル開発

```bash
npm install
npm run dev          # scripts/build-generated.mjs を実行してから wrangler dev
```

`http://localhost:8787` で以下が確認できる。

| URL | 内容 |
|---|---|
| `/` | readme.md をレンダリングしたトップページ |
| `/create` | カード作成ウィザード |
| `/changelog` | changelog.md |
| `/card?username=<ID>` | カード（SVG） |
| `/json?username=<ID>` | プロフィール情報（JSON） |
| `/static/**` | CSS・画像・favicon |

### `src/generated/` について

以下は `npm run build` が生成する。Git 管理外なので、clone 直後は必ず一度実行すること
（`npm run dev` / `npm run deploy` は内部で実行するので通常は意識しなくてよい）。

- `src/generated/badge-icons.js` — `assets/static/images/svg/*.svg` をインライン化したもの
- `src/generated/pages.js` — `readme.md` / `create.md` / `changelog.md` を HTML 化したもの

**md やバッジ SVG を編集したら `npm run build` を実行し直す。**

---

## 初回セットアップ（Cloudflare 側）

### 1. KV namespace を作る

```bash
npx wrangler kv namespace create PROFILE_CACHE
npx wrangler kv namespace create PROFILE_CACHE --preview
```

出力された id / preview_id を `wrangler.toml` の `[[kv_namespaces]]` に書く。

KV が未設定でも Worker は動作する（キャッシュされないだけ）。ただし毎回
WordPress.org へスクレイピングしに行くことになるので、本番では必ず設定する。

### 2. デプロイ

```bash
npm run deploy
```

まず `*.workers.dev` で疎通を確認する。

### 3. 独自ドメインを割り当てる

Cloudflare ダッシュボードで Custom Domain を追加するか、`wrangler.toml` の
`[[routes]]` を有効化して再デプロイする。

ドメインを固定したら `[vars]` の `SITE_URL` に設定する。未設定の場合はリクエストの
Host からサイト URL を組み立てるので、設定しなくても動く。

---

## 自動デプロイ

`main` への push で `.github/workflows/deploy.yml` が `wrangler deploy` を実行する。

事前にリポジトリの Secrets へ以下を登録しておく。

| Secret | 取得元 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare ダッシュボード → My Profile → API Tokens（`Edit Cloudflare Workers` テンプレート） |
| `CLOUDFLARE_ACCOUNT_ID` | Workers & Pages の概要ページ右側に表示される ID |

---

## 運用メモ

### キャッシュ

2 層になっている。

1. **KV**（`profile:v1:<username>`, TTL 6 時間）
   スクレイピング結果とアバターの data URI。色パラメータに依存しないので 1 ユーザー 1 件。
2. **CDN**（`Cache-Control: public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400`）
   完成した SVG。URL 単位なので色違いも自動で分かれる。

`?refresh=true` を付けると両方を迂回して取得し直す（レスポンスには `no-store` が付く）。

バッジを取ったばかりで反映されない場合は `?refresh=true` を一度叩けばよい。

### CPU 時間

Free プランは 1 リクエストあたり CPU 10ms。cheerio による HTML パースがこれを超える
可能性がある。Observability（`wrangler.toml` で有効化済み）でダッシュボードから
CPU 時間を確認し、超過が続くようなら Workers Paid に上げる。

KV がヒットしている間はパースが走らないため、実際に効くのはキャッシュミス時だけ。

### 上流の取り込み

このリポジトリは [donini/wp-profiles-card](https://github.com/donini/wp-profiles-card) の
フォークで、WordPress.org のマークアップ変更に対する修正が上流から流れてくる。

追随が必要なのは実質 `src/lib/profile.js` の `parseProfile()` だけ。上流
`process.js` の `processCard()` と同じ構造・同じ変数名・同じコメントを保ってあるので、
上流の差分を目視で当てられる。**この関数を整理・リファクタしないこと。**

バッジが増えたときは、上流の `public/images/svg/` に追加された SVG を
`assets/static/images/svg/` にコピーして `npm run build` を実行する。
