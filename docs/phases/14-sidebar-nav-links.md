# Phase 14 — サイドメニューとカスタムリンク

## 作ったもの

- サイドメニュー (`#sidebar`)
  - Home、閲覧できるモデル (`view`)、閲覧できる `navLink` を登録順に並べる。
  - 現在位置は `li.current` と `aria-current="page"` で示す。
  - ログイン画面と最小限のエラー画面 (`nav` が空) では描かない。
- `admin.navLink(path, { label, permissions? })`
  - サイドメニューにリンクだけを置く。ルートは登録しない (リンク先はホストが配信する)。
  - `path` は `basePath` からの相対。`"analysis"` や `"reports/daily"` のように `/` 区切りで、
    先頭・末尾の `/` は付けない。href は `${basePath}/${path}/`。
  - `permissions` は `boolean` か `(user) => boolean`。既定は全員。false ならメニューに出さない。
  - ホストは `admin.app` をマウントする前に自分の Hono アプリへルートを登録する
    (admin の catch-all より先に一致させるため)。
- ビュー `views/layout.tsx` のサイドバー、CSS (`.admin-layout` / `#sidebar`)、辞書 `navigation`。
- example に `/admin/analysis/` のホスト配信ルートと `navLink` を追加。
- README (ja/en) と `docs/plan.md` を更新。

## 学んだこと

- ホストが admin の prefix 配下に自分のルートを置くときは、`route(prefix, admin.app)` より前に
  親アプリへ登録する。admin 側の catch-all `/*` が先に登録されていると届かない。
- サイドメニューの現在位置判定で、Home の href (`${prefix}/`) は全パスの接頭辞になるので、
  Home だけは完全一致で判定する必要がある。モデルとリンクは `href` またはその配下で判定する。
- `fail(...)` で型を絞り込むには `return fail(...)` と書く (呼び出しだけでは TS が絞り込まない)。

## 迷った点と決定

- **ライブラリがページを描くか、リンクだけか。** 当初は `admin.page(path, { render })` で
  ライブラリが外枠ごと描く形も作ったが、画面はホストが持つ前提で十分なので削除し、
  `navLink` だけにした。ルートを登録するかどうかが API の有無で明確になる。
- **先頭セグメントの衝突。** リンクはルートを持たないので、モデル slug との衝突チェックは
  掛けない (モデルの下のホスト配信ページへリンクできるように)。予約語 (`login` / `logout` /
  `static` / `_lang`) と重複パスだけ拒否する。
- **メニューにモデルも出すか。** 出す。ダッシュボードは残しつつ、どの画面からでも移動できる。
- **権限の名前。** 独自の権限名は増やさず、リンクには単一の `permissions` (表示可否) だけ。

## 次に進む条件

- ライブラリ側でページ本体も描きたくなったら、CSRF と入力検証の契約を決めてから別 API を足す。
