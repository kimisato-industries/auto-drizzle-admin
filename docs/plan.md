# 管理画面ライブラリ 再実装プロジェクト — 全体計画

## 1. 目的と制約

- 参照実装 (v0.1.0, 約4,660行 / テスト約12,200行) と**同等の機能**を持つ Django Admin 風
  CRUD 管理画面ライブラリを、自分の手で作り直す。
- 参照ツリーは**読み取り専用**として扱い、編集・インストール・整形を一切しなかった。
  実行して挙動を確かめるときは scratch にコピーして使った。ツリーは 2026-12-05 に削除済み。
- 目的は「動くもの」ではなく「完全に理解した状態」。**理解できないまま次の修正へ進まない**。
  1ステップごとに「説明 → 納得 → 実装 → 実行して確認 → 記録」を回す。

## 2. 参照実装の全体像 (読んで分かったこと)

技術スタック: TypeScript (ESM) + Hono + Drizzle ORM + Hono JSX (サーバーサイドレンダリング)。
フロントエンドビルドなし。CSSは文字列定数として配信。

```
createAdmin(config)
  ├─ resolveConfig()        設定の検証・正規化 (secret 32文字, basePath, dialect, TZ, publicOrigin)
  ├─ register(table, opts)  モデル登録 = introspectTable() + オプション解決 + 検証
  └─ app / fetch            ← 初回アクセス時に finalize()
       ├─ resolveForeignKeys()   全モデルが揃って初めてできるFK解決・クロスモデル検証
       └─ buildApp(state)
            ├─ middleware 群: securityHeaders → static → originCheck → session → user
            │                 → authGuard → csrfToken
            ├─ ルート: /login/ /logout/ /_lang/ /:model/ /:model/add/
            │          /:model/:pk/change/ /:model/:pk/delete/
            └─ catchAll: trailing slash 301 / ダッシュボード / 404
```

依存の向き (下ほど土台):

```
views/ (JSX)          routes/ (Hono handlers)        static/ (CSS, JS)
      ↑                        ↑
   forms/ (fields, coerce, validate, widgets, schema)
      ↑
  data/ (repository, query, errors, db)   request/ (session, csrf, flash, permissions, ...)
      ↑                                            ↑
            introspect/ (drizzle テーブル → FieldMeta メタデータ)
                          ↑
                   admin.ts / types.ts / time.ts / messages.ts
```

**キモは `introspect`**。Drizzle のテーブル定義から列の種類・PK・FK・enum・デフォルト値を
実行時に読み取り、`FieldMeta` に正規化する。フォーム生成・一覧表示・フィルタ・ソート・
バリデーションは全部このメタデータだけを見て動く。テーブルごとのコード生成はしない。

規模の内訳 (src, 行数):

| 領域 | 行数 | 主なファイル |
|---|---|---|
| 設定・登録 | 524 | admin.ts 356, types.ts 168 |
| introspection | 218 | introspect/index.ts 173, pg 22, sqlite 22 |
| データアクセス | 371 | repository 140, query 139, errors 75, db 17 |
| 認証・セキュリティ | 350 | session 119, middleware 132, csrf 21, flash 53, redirect 60 |
| フォーム | 527 | fields 176, widgets 130, coerce 114, validate 51, schema 56 |
| ルート | 1,002 | list 259, form 283, context 156, actions 114, login 60, delete 72 |
| ビュー (JSX) | 800 | list 191, layout 122, form 103, format 94, icons 70 |
| その他 | 542 | messages 166, time 173, admin-css 348 |

## 3. フェーズ計画

各フェーズは「単体で動いて確認できる」最小の縦切りにしてある。
目安は実装行数ではなく**理解すべき概念の数**。

### Phase 0 — 足場
- やること: package.json / tsconfig / biome / vitest、`src/index.ts` の空エクスポート、
  動作する最小テスト1本。
- 完了条件: `pnpm test` `pnpm typecheck` `pnpm lint` が通る。
- 理解ポイント: ESM + `"module": "nodenext"` の解決規則、peer dependency の意味。

### Phase 1 — introspection (`src/introspect/`)
- やること: Drizzle の `Table` から `ModelMeta` / `FieldMeta` (列名, kind, nullable,
  primaryKey, autoIncrement, enumValues, foreignKey, isDateOnly) を抽出。sqlite / postgres 両対応。
- 完了条件: 手書きの users/posts テーブルに対して、期待するメタデータが取れるテストが通る。
- 理解ポイント: Drizzle の内部シンボル (`getTableColumns`, `getTableConfig`, `.config`,
  `.dataType`, `.columnType`) をどこまで公開APIで辿れるか。**ここが一番クセがあるので、
  最初に小さな実験スクリプトで実物をダンプしてから設計する。**

### Phase 2 — 設定と登録 (`src/admin.ts`, `src/types.ts`)
- やること: `resolveConfig`、`register`、slug 検証、デフォルト解決 (listDisplay 等)、
  `resolveForeignKeys`、finalize の遅延評価。
- 完了条件: 正常系 + 異常系 (二重登録, 予約slug, 不正列名) のテスト。
- 理解ポイント: なぜ finalize を遅延させるのか (FK の解決に全モデルが必要)。
  TS のジェネリクスで列名の打ち間違いをコンパイルエラーにする仕組み。

### Phase 3 — データアクセス (`src/data/`)
- やること: `repository` (CRUD と FK 選択肢取得)、`query` (検索/フィルタ/ソート/ページング
  の SQL 組み立て)、`errors` (DB エラーの分類: unique / FK violation / not null / other)。
- 完了条件: SQLite (better-sqlite3) で CRUD + 検索 + フィルタ + ソート + ページングのテスト。
- 理解ポイント: dialect ごとの SQL 差 (ILIKE vs LIKE, RETURNING の有無)、
  Drizzle の `sql` テンプレートで安全に条件を組む方法、値を文字列で受けて型に戻す場所。

### Phase 4 — リクエスト文脈とセキュリティ (`src/request/`)
- やること: 署名付きセッションcookie (HMAC-SHA256, Web Crypto)、CSRF (Origin検査 +
  per-session token)、flash cookie、`safeNext` 検証、permissions 評価、locale cookie。
- 完了条件: 改ざんcookieの拒否、CSRF 不一致 403、オープンリダイレクト拒否のテスト。
- 理解ポイント: なぜ cookie ごとに鍵を導出するのか (secret 使い回しの分離)、
  `SameSite=Lax` + Origin 検査 + token の多層防御、constant-time 比較。

### Phase 5 — ルート骨格とミドルウェア (`src/routes/index.ts`, `middleware.ts`, `context.ts`)
- やること: ミドルウェア順序、エラーページ、404、301、静的CSS、CSP/セキュリティヘッダ、
  `AdminContext` の型付け。
- 完了条件: 未認証→ログインへ302、ヘッダ検査、404/403 のテスト。
- 理解ポイント: ミドルウェアの順序がなぜこの順なのか (static が先、session が後 等)、
  Hono の `Variables` と型の伝播。

### Phase 6 — (Phase 5 に統合)
- レイアウト・辞書・CSS が無いとログイン画面を描けないため、Phase 5 でまとめて実装した。
  ダッシュボード、`layout.tsx`、`error.tsx`、`login.tsx`、`icons.tsx`、`admin-css.ts`、`messages.ts`
  はすべて完了済み。

### Phase 7 — 一覧ページ (`routes/list.ts`, `views/list.tsx`, `views/format.ts`) — 完了
- やること: 検索・フィルタ・ソート・ページング・一括選択・アクション UI・FK ラベル表示。
- 完了条件: クエリパラメータの組み合わせテスト (ページリセット規則含む)。
- 理解ポイント: 状態をURLに持つ設計、`o`/`f_*` の解釈、`listDisplay` と formatter の優先順位。

### Phase 8 — 追加/変更フォーム (`forms/*`, `routes/form.ts`, `views/form.tsx`) — 完了
- やること: fields/fieldsets の組み立て、widget 決定、入力値の coerce と検証、
  validate/hooks の呼び出し順、save&continue / save&add another。
- 完了条件: 型ごとの coerce 表 (空文字, boolean, number, date, json, enum) のテスト、
  バリデーション失敗時の再描画テスト。
- 理解ポイント: 「widget は見た目だけ、解釈は列の型だけで決まる」という分離。
  なぜ password widget が特殊なのか。

### Phase 9 — 削除 + カスタムアクション (`routes/delete.ts`, `routes/actions.ts`) — 完了
- やること: 削除確認ページ、一括削除、確認付きカスタムアクション、`_selected` の扱い。
- 完了条件: 権限別の 403、FK 違反時のエラー表示、500件上限のテスト。
- 理解ポイント: クライアントから来る ID を信頼しない設計。

### Phase 10 — i18n・整形 (`messages.ts`, `request/locale.ts`) — 完了
- `time.ts` は Phase 3 で完成済み (日付フィルタが依存するため前倒し)。
- やること: en/ja 辞書、`t` の型、タイムゾーン変換、日付/数値整形。
- 完了条件: 言語切替のテスト、TZ 境界 (日付フィルタ) のテスト。
- 理解ポイント: 翻訳しない文字列 (ラベル等) の線引き、`Intl` の使い方。
- 実際: `messages.ts` と `request/locale.ts` は Phase 4/5 で完成、整形は Phase 7 の
  `views/format.ts`。 `test/locale|format.test.ts` が切替と TZ 境界を固定している。

### Phase 11 — サンプルアプリ + 総合検証 — 完了
- やること: `example/` (users/posts/tags, seed)、README のクイックスタートが実際に動くこと、
  参照実装との画面比較。
- 完了条件: ブラウザで一連の CRUD ができる。参照実装と並べて差分を確認。
- 以後 (希望があれば): OIDC サンプル。packaging/smoke テストと CI は Phase 12 で完了

### Phase 13 — 2要素認証 (TOTP) — 完了
- やること: 組み込みログインに `auth.secondFactor` を追加。パスワード成功後に未認証の
  pending セッションを発行し、`/login/2fa/` でコードを確認してから新しいセッションを作る。
  TOTP の生成・検証・`otpauth://` URI の補助関数も同梱する。
- 完了条件: 2要素認証を迂回できない、pending の期限切れ・試行上限・CSRF 再発行・
  コード非再描画、RFC 6238 のテストベクタ、external モードでの設定拒否をテストで固定する。
- 理解ポイント: TOTP は乱数ではなく「共有 secret + 時刻」から双方が計算する。secret の保管と
  登録、コードの再利用防止・レート制限はホストの責務に残す。

### Phase 14 — サイドメニューとカスタムリンク — 完了
- やること: `admin.navLink(path, { label, permissions })` でサイドメニューにリンクだけの項目を
  置けるようにする。Home・閲覧できるモデル・閲覧できるリンクをサイドメニューに並べる。
- 完了条件: 権限 (メニュー非表示)・パス検証・重複・登録順・CSS 被覆のテスト。navLink は
  ルートを登録せず、ホストが `admin.app` の前に置いたルートへリンクできる。サイドメニューは
  ログイン画面と最小限のエラー画面では出さない。
- 理解ポイント: メニューの現在位置は Home だけ完全一致で判定する (Home の href は全パスの
  接頭辞になるため)。リンクはルートを持たないので、モデル slug との衝突チェックは不要。

### Phase 15 — navLink の表示位置 — 完了
- やること: `admin.navLink` に `position?: "start" | "end"` を追加し、既定を `"start"` にする。
  Home の直後・モデルの前に並べ、`"end"` で従来どおりモデルの後ろに置けるようにする。
- 完了条件: 既定でリンクがモデルより前に出ること、`"end"` でモデルの後ろに出ること、
  同じ位置の中では登録順が保たれること、不正な `position` を拒否することのテスト。
- 理解ポイント: 位置は 2 値だけにして、モデルの登録順やパスの衝突検証とは分離する。

### Phase 16 — navLink の末尾スラッシュ — 完了
- やること: `admin.navLink` に `trailingSlash?: boolean` (既定 `true`) を追加し、
  `false` なら href を `${basePath}/${path}` にする。現在位置の判定はスラッシュの有無を
  問わず同じリンクとして扱う。
- 完了条件: `trailingSlash: false` で href から末尾スラッシュが消えること、末尾スラッシュ無しの
  ホスト配信ルートへ遷移できること、現在位置の判定と不正な値の拒否のテスト。
- 理解ポイント: href の形はホストのルート定義に合わせる。判定はパスのセグメント境界で行う。

### Phase 17 — npm 公開 — 完了
- やること: `@kimisato-industries/auto-drizzle-admin` として npm に公開する。スコープ付き・MIT。
  `private` を外し、メタデータ (`license` / `repository` / `homepage` / `bugs` / `keywords` /
  `author` / `publishConfig.access`) と `app/README.md` / `LICENSE` を追加する。
- 完了条件: `pnpm pack` に `dist` / `src` / `README.md` / `LICENSE` が入る。CI の `v*` タグで
  Release tarball と npm publish の両方が走る。テスト・typecheck・lint・build が通る。
- 理解ポイント: npm の新しいパッケージ名は小文字だけ (スコープも `@kimisato-industries`)。スコープ付きは
  `publishConfig.access: "public"` が無いと既定で private 扱いになる。スコープ付きの pack
  ファイル名は `kimisato-industries-auto-drizzle-admin-<version>.tgz`。

## 4. 進め方のルール

1. フェーズ開始時に **「何を作るか・なぜか・どこが難しいか」** を説明する。
2. ユーザーが納得したら実装する。実装は小さなコミット単位。
3. **必ず実行して結果を見せる** (テスト output、実際のレスポンス、スクリーンショット)。
4. フェーズ終わりに `docs/phases/NN-<name>.md` へ記録する:
   - 作ったもの / 学んだこと / 迷った点と決定 / 参照実装との違い / 次に進む条件
5. 分からない点が残ったら**次へ進まない**。質問リストに積んで解消してから進む。

## 5. 参考資料

外部の設計資料はリポジトリに取り込まない。必要なときに自分の言葉で要約し、
`docs/phases/NN-*.md` に「なぜそう決めたか」として残す。外部の文書をそのまま複製しないのは、
後から読む人が「どこまでが自分の理解か」を見失うため。

## 6. 決定事項 (2026-12-04)

- プロジェクトのディレクトリ: **`/ai/app`** (参照ツリーは別ディレクトリに置き、削除済み)
- テスト方針: **自作テストを基本**。仕様は docs の記録と自分の言葉の説明に置き、外部のテストは複製しない
- 到達範囲: まず `src/` を完成させ、次に `example/` まで。OIDC・packaging・CI はその後
- Phase 0 (足場) は完了済み