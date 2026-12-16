# Phase 13 — 2要素認証 (TOTP)

日付: 2026-12-17 / 状態: 完了

## 目的

組み込みログインに第2因子を追加する。パスワードだけでセッションを発行せず、TOTP のコードを
確認してからログイン済みにする。ユーザー情報はホストのテーブルにあるため、secret の保管・
登録・リカバリはライブラリに持ち込まない。

## 成果物

- `src/types.ts` / `src/admin.ts` — `AuthConfig.secondFactor` の型と設定検証
- `src/request/session.ts` — 署名付き pending ログイン (`newPendingSession`, TTL 300 秒、上限 5 回)
- `src/routes/auth.ts` — `/login/2fa/` の GET/POST、試行回数・期限切れ・CSRF 再発行
  （ログイン・ログアウトも扱うようになったため `routes/login.ts` から改名）
- `src/routes/middleware.ts` / `src/routes/index.ts` — 匿名で開けるパスとルート登録
- `src/views/two-factor.tsx` — 認証コード入力画面 (`autocomplete="one-time-code"`)
- `src/messages.ts` — en / ja の文言
- `src/totp.ts` — `generateTotpSecret` / `generateTotpCode` / `verifyTotp` / `totpUri`
- `test/two-factor.test.ts` / `test/totp.test.ts` — 振る舞いと RFC 6238 のテストベクタ
- `example/` — `ADMIN_TOTP_SECRET` で有効になるデモ

## ログインの流れ

```
POST /login/  パスワード成功
  → secondFactor なし / required(user) が false → ログイン済みセッションで next へ
  → 必要 → u=null の pending (新しい CSRF、next、exp、attempts) を発行
           303 /login/2fa/
GET  /login/2fa/  pending が有効ならコード入力画面 (未認証なので保護ページには入れない)
POST /login/2fa/  CSRF と pending とコードを検証
  → 成功: 新しいログイン済みセッションを発行し next へ
  → 失敗: attempts を増やして 400。上限で pending を破棄してログインへ
  → 期限切れ: セッションを匿名で作り直してログインへ
```

## 決定

1. **対象は builtin だけ。** external (`getUser`) に `secondFactor` を付けると設定エラー。
   ホスト側のログインで2要素認証を行うべきで、ライブラリが関与すると誤解を生むため。
2. **第2因子はコールバックで検証する。** ライブラリは手順・未完了状態・入力画面・CSRF を担当し、
   ユーザーごとの secret の保管、登録 UI、リカバリコード、コードの再利用防止、レート制限は
   ホストの `verify(user, code)` に任せる。`required(user)` を省略すると全員必須。
3. **pending は `u: null` の署名付きセッションに載せる。** 新しい署名 cookie を増やさず、
   `authGuard` は従来どおり `u` だけを見るので pending では保護ページに入れない。`next` は
   hidden ではなく署名済み pending に閉じ込める。有効期限は 300 秒、試行は 5 回まで。
4. **パスワード成功時と2要素成功時の両方で CSRF とセッションを作り直す。** 未認証時の
   トークンを使い回さない。失敗時は attempts だけを更新して同じ pending を維持する。
5. **コードは描き戻さない。** 空・128 文字超は callback を呼ばず失敗扱い。エラーは汎用文言で、
   コードやパスワードを HTML に出さない。
6. **TOTP 補助関数は Web Crypto だけで実装する。** SHA-1 の HMAC と動的切り詰めで RFC 6238 に
   従う。`verifyTotp` は一致したカウンターを返すので、ホストはユーザーごとに最後のカウンターを
   保存し、同じ以下の値を拒否することでコードの再利用を防げる。依存は増やさない。
7. **言語切替は2要素画面にも効く。** 2要素画面の `currentUrl` は現在の URL なので、`_lang/` の
   `next` が `/login/2fa/` のまま pending を保つ。`authGuard` は `POST /_lang/` を元から許可している。

## 学んだこと・迷った点

- TOTP は「毎回ランダムな6桁」ではなく、登録時に共有した secret と時刻から決まる6桁。
  サーバーは保存した secret で同じ計算をやり直して照合する。時計ずれの許容は既定で前後1ステップ。
- 署名付き cookie の試行回数は改ざんできないが、クライアントが古い pending cookie を保持して
  送り直せば回数を戻せる。厳密なレート制限はサーバー側の状態が要るため、ライブラリでは
  attempts を補助に留め、ホストの `verify` で制限する前提にした。
- pending の有効期限切れは GET/POST の両方で処理する。GET のときも新しい匿名セッションと
  flash を発行して、古い pending を残さない。
- `secret` を `otpauth://` に載せて一度だけ渡すため、QR や URI はパスワード相当の機密として扱う。
  端末紛失時は古い secret を無効化し、新しい secret を再発行する。

## デモでの確認

```sh
cd app
ADMIN_TOTP_SECRET=JBSWY3DPEHPK3PXP pnpm example
```

起動ログに表示される `otpauth://totp/...` を認証アプリへ登録し（QR が必要なら URI を
ローカルで QR エンコードする）、`http://127.0.0.1:3000/admin/` で `admin` / `admin` と
ログインして2要素認証画面を確認する。認証アプリを使わない場合は CLI で現在のコードを出せる:

```sh
pnpm exec tsx -e 'import { generateTotpCode } from "./src/index.ts"; generateTotpCode("JBSWY3DPEHPK3PXP").then(console.log)'
```

デモの再利用防止カウンターはメモリ上だけで、同じ30秒枠では次のコードを待つ必要がある。

## 検証

- `app/` で `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm build`
- テスト: 2要素認証の迂回不可、CSRF 不一致、CSRF 再発行、試行上限、期限切れ、
  言語切替、`required` によるスキップ、external モード非対応、RFC 6238 の SHA-1 ベクタ

## 次に進む条件

- 全テスト・型検査・lint・ビルドが通る
- サーバー側のレート制限やパスキー (WebAuthn) は今回の範囲外。必要になったら別フェーズで扱う
