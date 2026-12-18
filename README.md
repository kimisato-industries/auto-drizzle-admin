# auto-drizzle-admin

[日本語](README.md) | [English](README.en.md)

Django Admin 風の、サーバー描画 CRUD 管理画面を Drizzle ORM のテーブルに与えるライブラリ。
Hono + Hono JSX で動き、クライアント側の JS は「すべて選択」の1スクリプトだけ。

このリポジトリは、そのライブラリ本体 (`app/`) と、設計の記録 (`docs/`) をまとめたもの。
開発は Docker コンテナの中で行う。

## レイアウト

```
app/        ライブラリ本体 (npm パッケージ @kimisato-industries/auto-drizzle-admin)
  src/      実装
  test/     テストとフィクスチャ
  example/  users / posts / tags のデモ
docs/       計画とフェーズ記録
  plan.md       全体計画、なぜその順で作ったか
  phases/       フェーズごとの「作ったもの / 学んだこと / 決定」
scripts/    コンテナ用スクリプト (hermes.sh)
Dockerfile / compose.yaml / Makefile / changelog.config.js
AGENTS.md   このリポジトリで作業する際の規約
```

## 何ができるか

- 一覧: 検索・フィルタ・並び替え・ページ送り。状態は全部 URL に載る
- フォーム: 追加・変更。widget は見た目だけを決め、値の解釈は列の型だけで決まる
- 削除: 単体・一括。確認ページを挟む
- 認証: 組み込みログイン(自前の `verifyCredentials`、任意で TOTP の2要素認証)か、ホスト側の `getUser`
- 権限: `view` / `add` / `change` / `delete` をモデルごと・利用者ごとに
- i18n: en / ja。文言はすべて辞書から取り、HTML は自動エスケープ

## 必要環境

```
Node.js >= 22
drizzle-orm ^0.45.3
hono ^4.13.13
```

## インストール

npm に公開している (`@kimisato-industries/auto-drizzle-admin`)。

```sh
pnpm add @kimisato-industries/auto-drizzle-admin drizzle-orm hono
```

`drizzle-orm` と `hono` は peerDependencies なので、一緒に入れる。

レジストリを使わずに、**Release の tarball** で入れることもできる。

```sh
pnpm add "https://github.com/kimisato-industries/auto-drizzle-admin/releases/download/v0.5.0/kimisato-industries-auto-drizzle-admin-0.5.0.tgz" \
  drizzle-orm hono
```

`v*` タグを push すると CI が `pnpm pack` して tarball を Release に添付し、同時に npm へ公開する。
`prepack` が `dist/` をビルドしてから詰めるので、リポジトリにもコミットにもビルド成果物は要らない。

git から直接入れることもできるが、pnpm 12 は依存のビルドを既定で実行しない。

```sh
pnpm add "github:kimisato-industries/auto-drizzle-admin#path:/app" drizzle-orm hono
# → ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED。利用者側の pnpm-workspace.yaml に
#    allowBuilds の key (commit ハッシュ込み) を足すか、`pnpm approve-builds` が要る
```

## 使い方

```ts
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { Hono } from "hono";
import { createAdmin } from "@kimisato-industries/auto-drizzle-admin";
import { authors, posts } from "./schema.js";

const db = drizzle(new Database("app.sqlite"));

const admin = createAdmin({
  db,
  dialect: "sqlite",                 // "sqlite" | "postgres"
  basePath: "/admin",
  secret: process.env.ADMIN_SECRET!, // 32文字以上。セッションと flash の署名鍵
  auth: {
    verifyCredentials: async (username, password) => {
      const user = await findUser(username, password); // 自分の実装
      return user ? { id: user.id, name: user.name } : null;
    },
  },
});

admin.register(authors, {
  listDisplay: ["id", "name", "email"],
  searchFields: ["name", "email"],
  ordering: ["-id"],
  toString: (row) => row.name,
});

admin.register(posts, {
  listDisplay: ["id", "title", "authorId"],
  listFilter: ["authorId"],
  listPerPage: 20,
});

const app = new Hono();
app.route("/admin", admin.app);   // 初回アクセスで登録内容が確定する
export default app;
```

`admin.register` は `admin.app` / `admin.fetch` を最初に読む前に呼ぶこと。読んだ後に呼ぶと
`auto-drizzle-admin: register() must be called before admin.app / admin.fetch is used` で落ちる。

### 2要素認証 (組み込みログイン)

`auth.secondFactor` を足すと、パスワード成功後に `/login/2fa/` でコードを確認します。
secret の生成・保管・登録画面・リカバリコード・コードの再利用防止とレート制限はホスト側の責務です。

```ts
import { generateTotpSecret, totpUri, verifyTotp } from "@kimisato-industries/auto-drizzle-admin";

// 登録時: secret をホストのユーザーへ保存し、QR で一度だけ渡す
const totpSecret = generateTotpSecret();
const uri = totpUri({ secret: totpSecret, accountName: user.email, issuer: "My Admin" });

const admin = createAdmin({
  db,
  dialect: "sqlite",
  basePath: "/admin",
  secret,
  auth: {
    verifyCredentials: async (username, password) => findUser(username, password),
    secondFactor: {
      required: async (user) => user.twoFactorEnabled, // 省略時は全員必須
      verify: async (user, code) => {
        const counter = await verifyTotp(storedSecretOf(user), code);
        if (counter === null || counter <= storedLastCounterOf(user)) return false;
        saveLastCounter(user, counter); // 同じカウンターの再利用を拒否
        return true;
      },
    },
  },
});
```

`secondFactor` は `getUser`(external) と併用できません。external の認証はホスト側のログインで行います。

## 設定 (`createAdmin`)

| キー | 既定 | 説明 |
| --- | --- | --- |
| `db` | — | Drizzle の DB インスタンス。フックやアクションにそのまま渡る |
| `dialect` | — | `"sqlite"` か `"postgres"` |
| `basePath` | — | `/` で始まる。`"/"` は `""` に正規化される |
| `secret` | — | 32文字以上。cookie ごと・`basePath` ごとに鍵を導出する |
| `auth` | — | `verifyCredentials`(組み込み、任意で `secondFactor`) か `getUser`(external) のどちらか |
| `siteTitle` | `Site administration` | ヘッダーと `<title>` |
| `timeZone` | 実行環境 | IANA 名。日時の表示・解釈と日付フィルタの「今日」に使う |
| `sessionMaxAgeSec` | `28800` | 上限 `34560000` (400日) |
| `publicOrigin` | `null` | プロキシ配下でブラウザから見える origin。`Secure` の判定にも使う |

## モデルの登録 (`admin.register`)

| キー | 説明 |
| --- | --- |
| `slug` / `label` | URL と画面の名前。既定はテーブル名 |
| `listDisplay` | 一覧に出す列 (登録順) |
| `listDisplayLinks` | 一覧で変更ページへのリンクにする列 |
| `searchFields` | 検索対象。空なら検索欄を出さない |
| `listFilter` | 一覧の絞り込み。boolean / enum / date / FK の列だけ |
| `ordering` | 既定の並び順。`"-key"` で降順、複数指定は配列 |
| `listPerPage` | 1ページの行数。1〜500、既定 `50` |
| `fields` / `exclude` / `fieldsets` | フォームに出す列と、そのまとめ方 (`fields` と `fieldsets` は併用不可) |
| `readonlyFields` | 表示専用にする列 |
| `widgets` | 列ごとの widget 上書き。許可された widget だけ |
| `formatters` / `toString` | 一覧セルの整形 / 行のラベル |
| `validate` | `(data, ctx) => errors`。編集可能なキーはフィールド、それ以外はフォームのエラーへ |
| `hooks` | `beforeSave` / `afterSave` / `beforeDelete` |
| `permissions` | `view` / `add` / `change` / `delete` |
| `actions` | 一括操作用の `{ name, label, confirm?, run }` |

## サイドメニューのリンク (`admin.navLink`)

`basePath` の下の画面はホスト側で配信し、サイドメニューにリンクだけ足します。
ルートは登録されません。リンク先は `admin.app` をマウントする前にホストの Hono アプリへ
登録します (`admin.app` の catch-all より先に一致させるため)。

```ts
admin.navLink("analysis", { label: "Analysis", permissions: (user) => user.id === "1" });

const app = new Hono();
app.get("/admin/analysis/", (c) => c.text("analysis"));
app.route("/admin", admin.app);
```

| 引数 | 説明 |
| --- | --- |
| `path` | `basePath` からの相対。`"analysis"` / `"reports/daily"` のように `/` 区切りで、先頭・末尾の `/` は付けない。先頭セグメントは予約語 (`login` / `logout` / `static` / `_lang`) に使えない |
| `label` | サイドメニューに出る名前 (翻訳しない) |
| `permissions` | `boolean` か `(user) => boolean`。既定は全員。false ならメニューに出さない |
| `position` | `"start"` か `"end"`。既定は `"start"` (Home の直後・モデルの前)。`"end"` はモデルの後。同じ位置の中では登録順 |
| `trailingSlash` | `boolean`。既定は `true`。href の末尾に `/` を付ける。`false` なら `${basePath}/${path}` |

href は `${basePath}/${path}/` になります (`trailingSlash: false` なら `${basePath}/${path}`)。
登録は `admin.register` と同じく
`admin.app` / `admin.fetch` を最初に読む前に呼びます。

`admin.app` の前に置いたルートは admin のミドルウェア (認証・CSRF など) を通らないので、
必要ならホスト側で認証・認可を確認してください。

サイドメニューには Home・閲覧できるリンク (既定はモデルの前)・閲覧できるモデルが並びます。
リンクは `position` で末尾にも置けます。
ログイン画面と最小限のエラー画面には出ません。

## ルート

```
GET  ${basePath}/                     ダッシュボード
GET  ${basePath}/:model/              一覧 (?q= &f_<key>= &o= &p=)
POST ${basePath}/:model/              一括操作 (action / _selected / _confirm)
GET  ${basePath}/:model/add/          追加フォーム
POST ${basePath}/:model/add/          追加
GET  ${basePath}/:model/:pk/change/   変更フォーム
POST ${basePath}/:model/:pk/change/   変更
GET  ${basePath}/:model/:pk/delete/   削除確認
POST ${basePath}/:model/:pk/delete/   削除
GET|POST ${basePath}/login/           ログイン (組み込みのみ)
GET|POST ${basePath}/login/2fa/       2要素認証 (組み込み + secondFactor 設定時)
POST ${basePath}/logout/              ログアウト (組み込みのみ)
POST ${basePath}/_lang/               言語切替
GET  ${basePath}/static/admin.css     スタイル
```

## セキュリティ

- フォーム POST は Origin / `Sec-Fetch-Site` と、セッションごとの CSRF トークンを検査する
- 2要素認証の pending 状態はログイン済みにせず、5分・5回で失効し、コードを HTML に描き戻さない
- cookie は `HttpOnly` + `SameSite=Lax`。`publicOrigin` が https のときだけ `Secure`
- 編集不可の列とリクエスト本文の未知のキーは読まない (mass assignment 対策)
- password widget の値は一覧・フォーム・エラー再描画のどこにも出さない
- DB エラーは分類 (unique / foreignKey / notNull / other) だけを表示し、SQL と束縛値は出さない
- 応答には `Content-Security-Policy` / `X-Frame-Options: DENY` / `Referrer-Policy: same-origin` /
  `X-Content-Type-Options: nosniff` / `Cache-Control: no-store` を付ける

## クイックスタート

```sh
cd app
pnpm install
pnpm example      # http://127.0.0.1:3000/admin/  admin / admin
```

`pnpm example` は users / posts / tags を in-memory SQLite に seed したデモ。
`HOST` / `PORT` / `ADMIN_PASSWORD` / `ADMIN_SECRET` で設定できる。`ADMIN_TOTP_SECRET` に
Base32 の secret を渡すと2要素認証が有効になり、登録用の `otpauth://` URI がログに表示される。

2要素認証を試すには、ローカル確認用の固定 secret を渡して起動する:

```sh
ADMIN_TOTP_SECRET=JBSWY3DPEHPK3PXP pnpm example
```

起動ログの `otpauth://totp/...` を認証アプリに登録し（QR にする場合は URI をローカルで
QR エンコードして読み取る）、`http://127.0.0.1:3000/admin/` から `admin` / `admin` で
ログインする。認証アプリを使わず現在のコードを CLI で出す場合:

```sh
pnpm exec tsx -e 'import { generateTotpCode } from "./src/index.ts"; generateTotpCode("JBSWY3DPEHPK3PXP").then(console.log)'
```

デモのコード再利用防止カウンターはメモリ上だけなので、同じ30秒枠で再ログインするときは
次のコードを待つ。

## 開発コマンド

`app/` で実行する。

```sh
pnpm test        # vitest
pnpm typecheck   # tsc --noEmit
pnpm lint        # biome
pnpm build       # dist/ を作り直す
pnpm format      # biome check --write
```

## コンテナ

```sh
make up      # docker compose up
make b       # コンテナで bash
make oc      # コンテナで opencode
make ha      # コンテナで Hermes Agent (初回はネットワークと数分かかる)
make stop / make down / make build
```

## ドキュメント

- `docs/plan.md` — 全体計画と、なぜその順で作ったか
- `docs/phases/NN-*.md` — フェーズごとの記録
- `AGENTS.md` — 変更者向けの規約 (層・契約・テスト)