# Phase 5 — ルート骨格・ミドルウェア・ログイン

日付: 2026-12-05 / 状態: 完了

## 目的

リクエストが必ず通る関門(セキュリティヘッダ → Origin → セッション → 利用者 → 認証 → CSRF)を
組み立て、ログイン・ログアウト・言語切替・ダッシュボードまでを実際に動かす。

## 成果物

- `src/routes/index.ts` — ミドルウェアとルートの組み立て、静的 CSS、catchAll、onError
- `src/routes/middleware.ts` — initVars / securityHeaders / session / user / authGuard / csrfToken
- `src/routes/context.ts` — `AdminContext` の型、cookieOpts、pageChrome、errorPage、renderPage
- `src/routes/auth.ts` — 組み込みログインとログアウト（Phase 13 で `login.ts` から改名し2要素認証を追加）
- `src/routes/lang.ts` — 言語切替
- `src/routes/dashboard.ts` + `src/views/dashboard.tsx` — ダッシュボード
- `src/views/layout.tsx` / `error.tsx` / `login.tsx` / `icons.tsx`
- `src/messages.ts` — en/ja 辞書 (完成)
- `src/static/admin-css.ts` / `select-all.ts`
- `test/pages.test.ts` ほか

## ミドルウェアの順序と理由

```
initVars          すべての後続が state / repo / 辞書を読めるようにする
securityHeaders   応答後にヘッダを足す (next() の後)
static CSS        ここで終わる。以降の middleware を走らせない
originCheck       form 系 POST の Origin / Sec-Fetch-Site
sessionMiddleware cookie を読み、無ければ GET/HEAD で発行する
userMiddleware    builtin は session.u、external は getUser(req)
authGuard         匿名ならログインへ。ルーティングより前
csrfToken         POST の本文を解析し、セッションのトークンと照合
ルート             login / logout / _lang / (モデルは Phase 7〜)
catchAll          `prefix/` はダッシュボード、それ以外は 301 か 404
```

`static` をセッションより前に置くのは、CSS の取得に cookie も認証も要らなくするため。
`authGuard` をルーティングより前に置くのは、存在しない URL でも未認証ならログインへ送るため
(404 を返すと、未認証者にページの有無が漏れる)。

## 決定

1. **`next` には生のパス名を渡す。** `c.req.path` はパーセントデコード済みなので、
   `%20` を含む主キーへのリンクがログイン往復で壊れる。`new URL(c.req.url).pathname` を使う。
2. **フォーム POST の `next` はダッシュボードに倒す。** POST はリダイレクトで再生できない。
3. **セッション cookie を発行するのは GET/HEAD だけ。** 他のメソッドは一時セッションのままで、
   トークンが一致せず 403 になる。
4. **`HTTPException` は `onError` で最小ページにする。** Origin 検査はセッションより前なので、
   そこで起きた 403 には session も user も flash も無い。
5. **DB エラーは分類だけログに出す。** 生のメッセージは SQL とパラメータを含む。

## 実測で分かったこと

1. **未認証だと 404 も 301 も起きない。** `GET /admin/nope/` は 302 でログインへ行く。
   `GET /admin/users` の末尾スラッシュ 301 も、認証後でないと観測できない。
   テストを書くときに最初これを踏んだ。
2. **curl の cookie jar では署名検証が通らない。** hono は cookie 値をパーセントエンコードして
   保存し、`curl` 経由だと値の扱いが変わって 403 になる。ブラウザ相当の Node の `fetch` では
   正しくログインできる。動作確認は Node で行った。
3. **CSP のハッシュは実物と一致していた。** `SELECT_ALL_SCRIPT` の SHA-256 を再計算して
   定数と比較するテストを追加した(食い違うと select-all が動かなくなる)。

## 参照実装との差分

- `admin-css.ts` は参照実装の348行を移植せず、同じクラス名を対象にした簡易版を自作した。
  見た目は同等を狙うが、行数は約200行。
- `icons.tsx` は現時点で使うアイコン(logout / flash 3種 / plus / pencil / trash / check / x /
  search)のみ。参照実装と同じパスデータ。
- **Phase 6 (ダッシュボード + レイアウト + CSS) は Phase 5 に統合した。** レイアウトと辞書が
  無いとログイン画面すら描けず、分けても意味が無いため。計画書に反映済み。

## 動作確認 (実サーバー)

```
POST /admin/login/ -> 303 /admin/
GET  /admin/       -> 200
title: Home | Site administration
  model: authors / Authors
  model: articles / Articles
lang switch -> 303 | html lang: ja
ja home crumb: ホーム
ja labels: Authors, Articles   ← モデルのラベルは翻訳しない (仕様)
```

## 次のフェーズへ進む条件

- 232 テスト / typecheck / lint / build が通る
- ミドルウェアの順序を、なぜその順なのか説明できる

## 未解決の疑問

- なし
