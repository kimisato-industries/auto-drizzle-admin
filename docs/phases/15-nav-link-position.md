# Phase 15 — navLink の表示位置

## 作ったもの

- `NavLinkOptions.position?: "start" | "end"` (既定は `"start"`)
  - サイドメニューの並びを Home・`"start"` のリンク・モデル・`"end"` のリンクにする。
  - 同じ位置の中では登録順を保つ。
  - `"start"` / `"end"` 以外の値は `auto-drizzle-admin: nav link "<path>": position must be "start" or "end"` で拒否する。
- `test/nav-links.test.ts` — 既定の並び、`"end"` の並び、不正な `position` の検証。
- README (ja/en) と `docs/plan.md` を更新。

## 迷った点と決定

- **既定を変えるか、オプションだけ足すか。** 依頼が「最後でなく最初に」だったので、
  `position` を足しつつ既定を `"start"` にした。末尾に戻したい場合は `position: "end"` を明示する。
- **位置の粒度。** 数値や任意のモデル間への挿入は、モデルの登録順や表示可否で崩れやすいので
  採らず、モデルの前後を表す 2 値にした。
- **Home の位置。** Home は常に先頭に置き、`"start"` はその直後とした。

## 次に進む条件

- `app/` で `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm build` が通る。
