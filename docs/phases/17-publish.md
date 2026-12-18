# Phase 17 — npm 公開

日付: 2026-12-19 / 状態: 完了

## 目的

Phase 12 ではレジストリを使わず GitHub Release の tarball で配ると決めた。
利用者に `pnpm add @kimisato-industries/auto-drizzle-admin` で入ってもらえるよう、npm に公開する。

## 作ったもの

- `app/package.json`
  - `name`: `@kimisato-industries/auto-drizzle-admin` (npm の新規パッケージ名は小文字のみ)。
    当初は `@yorunor/...` だったが、2026-12-19 にリポジトリとスコープを `kimisato-industries` へ移行した
  - `private` を削除、`license: "MIT"`、`author` / `repository` (directory: `app`) /
    `homepage` / `bugs` / `keywords` を追加
  - `publishConfig: { "access": "public" }` (スコープ付きは既定だと private 扱い)
  - `files` に `LICENSE` を追加、`main` を追加
  - `description` から "(learning rebuild)" を外した
- `app/LICENSE` とリポジトリ直下の `LICENSE` (MIT、2026 Yoshioka)
- `app/README.md` — npm に表示されるパッケージ向け README (インストール・使い方・設定・ルート)
- `.github/workflows/ci.yml`
  - `push.tags: ["v*"]` を追加 (これが無いとタグ push で workflow が起動しない)
  - `publish` ジョブ: `test` 通過後に `npm publish --access public --provenance`。
    `NPM_TOKEN` secret を使い、`id-token: write` で provenance を付ける
  - `release` ジョブの tarball glob を `app/kimisato-industries-auto-drizzle-admin-*.tgz` に修正
- README (ja/en): npm インストールを主経路にし、import 名と tarball URL を更新
- `docs/phases/12-packaging.md` に方針変更の追記

## 学んだこと

- スコープ名も含めて npm の新しいパッケージ名に大文字は使えない (`@YorunoR/...` のような大文字は不可 → 小文字にする)。
- スコープ付きパッケージは `publishConfig.access: "public"` か `--access public` が無いと
  既定で private 扱いになり公開できない。
- `pnpm pack` のファイル名はスコープを除いた形 (`kimisato-industries-auto-drizzle-admin-0.2.0.tgz`)。
- `on.push.branches` だけの指定ではタグ push で workflow が起動しない。`tags` の追加が必要。
- npm はパッケージ直下の `README.md` と `LICENSE` を自動で同梱する。リポジトリ直下の
  README は `app/` から pack すると入らない。

## 迷った点と決定

- **unscoped か scoped か。** 所有権を守るためスコープ付きにした。名前は小文字制約で
  `@kimisato-industries/auto-drizzle-admin`。
- **ライセンス。** MIT。`LICENSE` を `app/` とリポジトリ直下の両方に置く。
- **CI の認証。** 最初の公開はパッケージがまだ存在せず Trusted Publishing を設定できないので、
  `NPM_TOKEN` (Granular access token、publish 権限) を secret に置く形にした。`--provenance` は
  `id-token: write` で付く。将来 Trusted Publishing に移行できる。
- **バージョン。** 未公開なので 0.5.0 のまま最初の公開にする (`VERSION` と一致テストあり)。
- **GitHub Release tarball。** npm と併用して残す。レジストリを使わない利用者向け。

## 次に進む条件

- GitHub の `NPM_TOKEN` secret を設定し、`v0.5.0` タグを push すると npm と Release に載る。
- 公開前に `pnpm pack` の中身と、別ディレクトリでの install smoke を確認する。