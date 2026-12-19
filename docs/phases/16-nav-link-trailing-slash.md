# Phase 16 — navLink の末尾スラッシュ

## 作ったもの

- `NavLinkOptions.trailingSlash?: boolean` (既定は `true`)
  - `true` なら href は `${basePath}/${path}/`、`false` なら `${basePath}/${path}`。
  - `boolean` 以外は `auto-drizzle-admin: nav link "<path>": trailingSlash must be a boolean` で拒否する。
- サイドメニューの現在位置判定を、href ではなく正規化した `base = ${prefix}/${path}` で行う
  - 末尾スラッシュの有無に関係なく、`base` 自身と `base/` 配下を現在位置として扱う。
  - `analysis` が `analysis-other` に誤一致しないよう、配下は `base/` の接頭辞で判定する。
- `test/nav-links.test.ts` — href の生成、末尾スラッシュ無しのホストルートへの遷移、
  現在位置の判定、不正な `trailingSlash` の検証。
- README (ja/en) と `docs/plan.md` を更新。

## 学んだこと

- ホストの Hono ルートは既定で末尾スラッシュを区別する。admin の catch-all は末尾スラッシュ無しの
  パスをスラッシュ付きへ 301 するが、それは admin 側のルートに落ちた場合だけで、ホストが
  末尾スラッシュ無しで配信するページへはリンクの形を合わせる必要がある。

## 迷った点と決定

- **既定を変えるか、オプションだけ足すか。** 既存の利用者とモデルの URL は末尾スラッシュ付きなので、
  既定は `true` のままにして、必要なリンクだけ `trailingSlash: false` を明示する。
- **文字列で指定するか。** `"always" | "never"` のような値は今回の用途に対して過剰なので、
  単純な `boolean` にした。
- **現在位置の判定。** ホスト側のリダイレクトや直接入力でスラッシュの有無が揺れても
  メニューが外れないよう、設定値に関係なく両方の形を同じリンクとして扱う。

## 次に進む条件

- `app/` で `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm build` が通る。
