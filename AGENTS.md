# AGENTS.md

このリポジトリで作業するときの規約。`README.md` は全体像、こちらは変更者向け。

## 場所

```
app/        ライブラリ本体。コマンドはすべてここで実行する
app/src/    実装
app/test/   テストとフィクスチャ
app/example/ デモ (users / posts / tags)
docs/       計画とフェーズ記録。変更の理由はここに残す
```

`app/` 以外にコードは無い。`docs/` も `scripts/` もビルド対象ではない。

## コマンド

`app/` で:

```sh
pnpm test        # vitest run
pnpm typecheck   # tsc -p tsconfig.json --noEmit
pnpm lint        # biome check .
pnpm format      # biome check --write .
pnpm build       # dist/ を作り直す (rm -rf dist && tsc -p tsconfig.build.json)
pnpm example     # デモを起動 (PORT / HOST / ADMIN_PASSWORD / ADMIN_SECRET)
```

変更を終える前に **test → typecheck → lint → build の4つ**を通す。`dist/` は生成物で **git に入れない**。
配布は npm (`@kimisato-industries/auto-drizzle-admin`) と Release の tarball の両方
(`prepack` が `pnpm pack` 時にビルドする)。`v*` タグを push すると CI が pack して Release に添付し、
npm へも公開する。`lint` が整形差分だけで落ちたら `pnpm format` を流してから再実行する。

## 層と依存の向き

```
構成層     app/src/admin.ts              組み立てと検証順序
関門層     app/src/routes/middleware.ts  順序・パス判定・status の決定 (next() を呼ぶ唯一の層)
入口層     app/src/routes/*.ts           ハンドラ
変換層     app/src/forms/                入力の解釈・検証
永続層     app/src/data/                 SQL・方言差・エラー分類
表示層     app/src/views/                HTML とエスケープ
写像層     app/src/introspect/           Drizzle のメタデータ → 自前の型
文脈層     app/src/request/              cookie・署名・許可リスト・権限 (next() を呼ばない)
資源       app/src/messages.ts, app/src/static/
```

**依存は上から下への一方通行。** 逆向きの import を足したくなったら、そのファイルは層を
間違えている。`app/src/request/` に `MiddlewareHandler` を置かない (順序の知識を持つものは
`routes/middleware.ts` へ)。

## 守るべき契約

1. **状態は URL に置く。** 検索・フィルタ・ソート・ページはサーバーが覚えない。リンクを
   作るときは `views/url.ts` の `withQuery` を通し、`p` は「`p` 以外を変えたとき」だけ落とす
2. **widget は見た目だけ。** 値の解釈は列の `meta.kind` だけで決める。唯一の例外は
   password widget の「変更時、空欄 = 保持」
3. **文言は辞書から。** 画面に出る文字は `app/src/messages.ts` の en / ja に足す。ハードコードしない。
   ラベル・列名・値そのものは翻訳しない
4. **エラーは `auto-drizzle-admin: ` 接頭辞。** テストが文字列一致で検証するので、文言は仕様。
   変えるときは `src/` と `test/` を同時に直す
5. **DB エラーは分類だけ。** `app/src/data/errors.ts` の `classifyDbError` を使い、SQL・束縛値・
   DB の生メッセージを画面にもログにも出さない
6. **クライアントから来る値は信頼しない。** 主キー・`_selected`・`o`・`f_*` は必ず検証し、
   許可リストに無いものは黙って捨てる
7. **password の値はどこにも描き戻さない。** 一覧・フォーム・400 の再描画すべて

## テスト

- `app/test/fixtures/schema-sqlite.ts` / `schema-pg.ts` と `ddl-sqlite.ts` がフィクスチャ。
  `app/test/helpers/db.ts` の `setup()` が in-memory DB を作り、`app/test/helpers/app.ts` の
  `makeAdmin()` が cookie jar 付きの admin を返す
- 検証は**振る舞い**に対して書く。内部構造や private な関数を固定しない
- リクエストは `makeAdmin().fetch(path, form({...}))` で投げ、`_csrf` はページから取る
- スナップショットより、要素 (id・class・data-*) の検査を優先する

## 触る前に確認すること

- `app/src/introspect/` は **Drizzle の実行時オブジェクト**を読む。型ではなく実物。列のプロパティ名は
  バージョンで動くので、新しいプロパティに頼る前に一度ダンプして確かめる
- SQLite の `LIKE` は `ESCAPE '\'` が要る。PG の uuid / numeric / date / enum は `ilike` 不可
- `returning()` は SQLite 3.35+ / PG で使える。空の `set()` は Drizzle が拒否する

## ドキュメント

- 計画は `docs/plan.md`、フェーズの記録は `docs/phases/NN-<name>.md`
- 記録には「作ったもの / 学んだこと / 迷った点と決定 / 次に進む条件」を書く。判断を変えたら、
  変えた理由も残す
- 外部の設計文書は取り込まない。必要なことは自分の言葉で要約して記録に書く
