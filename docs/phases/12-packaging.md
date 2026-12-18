# Phase 12 — packaging・smoke・CI

日付: 2026-12-05 / 状態: 完了 / 計画上の「以後 (希望があれば)」のうち、OIDC 以外

> 2026-12-19 追記: 方針を変えて npm レジストリへ公開する (Phase 17)。この記録の
> 「レジストリを使わない」「公開しない」という決定は Phase 17 で置き換えた。
> 経緯は `docs/phases/17-publish.md` を見る。

## 目的

`src/` とテストが通るだけでは「配れる」ことにならない。`pnpm pack` した成果物を**別ディレクトリの
利用者**が入れて動かせること、そしてその状態を CI が毎回作れることを確かめる。

## 成果物

- `app/package.json` — `"prepare": "pnpm build"` を追加、`"files"` から README を除去
- `app/src/index.ts` — `VERSION` を公開
- `app/test/version.test.ts` — `VERSION` が `package.json` の `version` と一致することを固定
- `app/.gitignore` — `*.tgz` を追加
- `.github/workflows/ci.yml` — Node 22 / 24、typecheck → lint → test → build
- `README.md` — インストール3経路 (ワークスペース / git / tarball)

## なぜ `prepare` か

git から入れると `dist/` はリポジトリに無い (`app/.gitignore` が `dist` を除外)。pnpm は git 依存を
入れるとき devDependencies を入れて `prepare` を実行するので、そこで `pnpm build` を走らせれば
`dist/` が生成される。**`dist/` をコミットしなくて済む**のがこの形の利点。

`npm publish` する場合は `prepack` でも同じことができるが、公開しないと決めたので `prepare` だけ。

## レジストリを使わない場合の3経路

```
ワークスペース   "auto-drizzle-admin": "workspace:*"   name の一致が条件
git              github:<owner>/<repo>#path:/app       prepare が dist を作る
tarball          pnpm pack → pnpm add <tgz>            dist 同梱
```

`pnpm add @scope/name` が通るのはレジストリに公開済みのときだけ。こちらは `name` が
スコープ無し・`private: true` なので、その経路は無い。

## smoke (実測)

`pnpm pack` した tarball を、`app/` の外の空ディレクトリに入れて動かした。

```
consumer/
  package.json   {"type":"module"}
  pnpm add /ai/app/auto-drizzle-admin-0.0.0.tgz drizzle-orm@0.45.3 hono@4.13.13 better-sqlite3@13.0.3
  node smoke.mjs
```

結果:

```
VERSION: 0.0.0
login page: 200 Log in | Site administration
login POST: 303 /admin/
list: 200 | rows: bob,alice
```

**`dist/` だけで動いた。** ソースの `src/` は tarball にも入るが、`exports` は `./dist/index.js` を
指すので、利用者が読むのはビルド成果物だけ。

## 途中で見つかった不備

`VERSION` が公開 API から消えていた。Phase 1 では `src/index.ts` にあったが、Phase 4 で
再エクスポートに書き換えたときに落ちていた。smoke が `VERSION` を import して落ちて発覚。
`package.json` の `version` と二重管理になるので、一致を検査するテストを足した。

## CI

```
matrix        node 22 / 24 (engines は >=22)
working dir   app
順序          install → typecheck → lint → test → build
install       --frozen-lockfile。prepare が走るので dist もここでできる
cache         app/pnpm-lock.yaml
```

`pnpm/action-setup` は 12.26.0 を固定。`allowBuilds` は `app/pnpm-workspace.yaml` にあるので、
CI でも better-sqlite3 / esbuild のビルドが承認済みの状態で install できる。

## 決定 (2026-12-05 改訂)

当初は `prepare: pnpm build` で `dist/` を作らせたが、pnpm 12 は git 依存のビルドスクリプトを既定で
実行せず、利用者に `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED` が出る。承認 key には commit ハッシュが
入るので、push のたびに利用者側の設定が変わる。そこで **`dist/` をコミットする**方式に変えた。

```
app/package.json   "prepare" を削除
app/.gitignore     dist を除外しない
app/dist/          コミットする
CI                 build 後に `git diff --exit-code -- dist` と untracked 検査
```

これで利用者は設定ゼロで `pnpm add "github:<owner>/<repo>#path:/app"` が通る。
`dist/` が `src/` とずれる危険は CI が受け持つ。

## 決定 (2026-12-05 再改訂)

`dist/` のコミットは一般的でない (真実が2つになる / diff が読めない / ビルドし忘れが配られる)。
そこで **Release の tarball** に移した。

```
app/.gitignore     dist を再び除外
app/package.json   "prepack": "pnpm build" (pack / publish 時だけビルド。git install には影響しない)
CI                 v* タグで pnpm pack → softprops/action-gh-release が tarball を添付
使う側             pnpm add <Release の tarball URL> drizzle-orm hono
```

`dist/` は git にも npm にも入らず、tarball の中だけにある。git からの直接 install は
`prepare` が無いので dist が作られず動かない。動かすなら利用者の承認 (`allowBuilds`) が要るので、
README では Release tarball を主経路、git install を次点として書いた。

## 参照実装との差分

- 参照実装は `prepack` (公開前提) を持っていた。こちらは公開しないので `prepare` にした
- `files` は `["dist", "src"]`。README はリポジトリ直下に置いたので、パッケージには含めない
- OIDC サンプルは未移植のまま (必要になったら別フェーズ)

## 動作確認

```
pnpm test      → 24 files / 362 tests passed
pnpm typecheck → OK
pnpm lint      → 86 files, no fixes
pnpm build     → BUILD OK
pnpm pack      → 236 entries (dist + src)
smoke (外部)   → login 200 / POST 303 / list 200
```

## 次のフェーズへ進む条件

- 362 テスト / typecheck / lint / build / pack / smoke が通る
- 「レジストリ無しで、どう配るか」の3経路を説明できる

## 未解決の疑問

- なし
