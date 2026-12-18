// 管理画面のスタイルシート。ビルド無しで配信するので、ここが唯一の CSS。
// クラス名は views/ の JSX と対応している。足したら test/css.test.ts が未定義を拾う。

export const ADMIN_CSS = `:root {
  color-scheme: light dark;
  --fg: #1c1c1c;
  --fg-soft: #4a4a4a;
  --muted: #6b6b6b;
  --line: #dcdcdc;
  --line-soft: #ececec;
  --bg: #fff;
  --bg-soft: #f6f6f6;
  --bg-head: #26374a;
  --accent: #2b5f9e;
  --accent-soft: #eaf1f9;
  --ok: #1d6b32;
  --warn: #8a5a00;
  --err: #a1201c;
  --radius: 6px;
  --shadow: 0 1px 2px rgb(0 0 0 / 6%), 0 4px 12px rgb(0 0 0 / 4%);
}

* { box-sizing: border-box; }

body {
  margin: 0;
  color: var(--fg);
  background: var(--bg-soft);
  font: 14px/1.6 system-ui, -apple-system, "Segoe UI", "Noto Sans JP", sans-serif;
  -webkit-text-size-adjust: 100%;
}

a { color: var(--accent); text-underline-offset: 2px; }
a:hover { text-decoration: none; }

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 3px;
}

/* ---------------------------------------------------------------- header */

#header {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 12px 24px;
  background: var(--bg-head);
  color: #fff;
  box-shadow: 0 1px 0 rgb(0 0 0 / 20%);
}
#header a { color: #fff; text-decoration: none; }
.site-title {
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.header-tools {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-left: auto;
  font-size: 13px;
}

.lang-switch { display: flex; align-items: center; gap: 2px; margin: 0; }
.lang-switch button {
  background: none;
  border: 0;
  color: #b9c6d6;
  font: inherit;
  padding: 3px 6px;
  border-radius: 3px;
  cursor: pointer;
}
.lang-switch button:hover { color: #fff; background: rgb(255 255 255 / 10%); }
.lang-switch button[aria-current="true"] { color: #fff; font-weight: 600; }

.user-tools { display: flex; align-items: center; gap: 10px; }
.user-tools form { margin: 0; }
.user-tools button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: none;
  border: 0;
  color: #b9c6d6;
  font: inherit;
  cursor: pointer;
}
.user-tools button:hover { color: #fff; }
.user-name { color: #e6ecf4; font-weight: 500; }

/* ----------------------------------------------------------- breadcrumbs */

.breadcrumbs {
  padding: 10px 24px;
  color: var(--muted);
  font-size: 13px;
  background: var(--bg);
  border-bottom: 1px solid var(--line-soft);
}
.breadcrumbs a { color: var(--fg-soft); }

/* -------------------------------------------------------------- messages */

.messagelist {
  list-style: none;
  margin: 16px 24px 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.messagelist li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-left-width: 4px;
  border-radius: var(--radius);
  background: var(--bg);
  box-shadow: var(--shadow);
}
.messagelist li.success { border-left-color: var(--ok); color: var(--ok); }
.messagelist li.warning { border-left-color: var(--warn); color: var(--warn); }
.messagelist li.error { border-left-color: var(--err); color: var(--err); }

/* --------------------------------------------------------------- layout */

.admin-layout {
  display: flex;
  align-items: flex-start;
}
#sidebar {
  flex: 0 0 200px;
  padding: 20px 0 20px 24px;
}
#sidebar ul {
  position: sticky;
  top: 16px;
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}
#sidebar a {
  display: block;
  padding: 6px 10px;
  border-radius: var(--radius);
  color: var(--fg-soft);
  font-size: 13px;
  text-decoration: none;
}
#sidebar a:hover { background: var(--bg); color: var(--accent); }
#sidebar li.current a {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

#content {
  flex: 1 1 auto;
  min-width: 0;
  padding: 20px 24px 64px;
  max-width: 1100px;
  margin: 0 auto;
}
#content.wide { max-width: none; }
#content h1 {
  font-size: 24px;
  font-weight: 600;
  margin: 8px 0 20px;
  letter-spacing: -0.01em;
}

.module {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 18px 20px;
  margin: 0 0 24px;
}
fieldset { margin: 0 0 24px; padding: 16px 20px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg); }
fieldset legend { padding: 0 6px; font-weight: 600; }
fieldset h2, .module h2 { margin: 0 0 14px; font-size: 15px; font-weight: 600; }

/* --------------------------------------------------------------- errors */

.error-message { font-size: 15px; }
.errornote {
  margin: 0 0 16px;
  padding: 10px 14px;
  border: 1px solid var(--err);
  border-left-width: 4px;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--err) 6%, var(--bg));
  color: var(--err);
  font-weight: 500;
}
.errorlist {
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
  color: var(--err);
  font-size: 13px;
}
.errorlist.nonfield { margin-bottom: 14px; }
.errorlist li::before { content: "⚠ "; }

/* --------------------------------------------------------------- icons */

.icon { flex: none; width: 1em; height: 1em; vertical-align: -0.15em; }
.boolean-mark { display: inline-flex; align-items: center; }
.boolean-mark[data-bool="true"] .icon { color: var(--ok); }
.boolean-mark[data-bool="false"] .icon { color: var(--err); opacity: 0.65; }
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* -------------------------------------------------------------- objects */

.object-tools {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}
/* 追加と一覧へのリンクは同じボタン。役割が違うだけで、見た目は揃える。 */
.addlink, .changelink {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: var(--radius);
  background: var(--accent);
  color: #fff;
  font-weight: 600;
  text-decoration: none;
  box-shadow: var(--shadow);
}
.addlink:hover, .changelink:hover { background: color-mix(in srgb, var(--accent) 88%, #000); color: #fff; }

/* ------------------------------------------------------------ dashboard */

#dashboard { width: 100%; border-collapse: collapse; }
#dashboard th {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
  text-align: left;
  font-size: 14px;
}
#dashboard td { padding: 10px 12px; white-space: nowrap; vertical-align: middle; }
#dashboard tr:hover th, #dashboard tr:hover td { background: var(--bg-soft); }
#dashboard td:last-child, #dashboard td:nth-last-child(2) { text-align: right; }

/* ----------------------------------------------------------- changelist */

#changelist { display: flex; gap: 24px; align-items: flex-start; }
#changelist .main { flex: 1 1 auto; min-width: 0; }
.changelist-form-container {
  flex: 1 1 auto;
  min-width: 0;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 16px;
}

#searchbar, #changelist-search {
  display: flex;
  gap: 8px;
  margin: 0 0 12px;
}
#searchbar input[type="search"],
#changelist-search input[type="text"] {
  flex: 1 1 auto;
  max-width: 360px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--fg);
  font: inherit;
}
#changelist-search button,
#searchbar button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg-soft);
  color: var(--fg);
  font: inherit;
  cursor: pointer;
}
#changelist-search button:hover,
#searchbar button:hover { border-color: var(--accent); color: var(--accent); }

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  padding: 10px 12px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius);
  background: var(--bg-soft);
  font-size: 13px;
}
.actions select {
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--fg);
  font: inherit;
  max-width: 320px;
}
.actions button {
  padding: 7px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: var(--accent);
  color: #fff;
  font: inherit;
  cursor: pointer;
}

/* ---------------------------------------------------------------- table */

.results { width: 100%; border-collapse: collapse; font-size: 13px; }
.results th,
.results td {
  padding: 9px 12px;
  border-bottom: 1px solid var(--line-soft);
  text-align: left;
  vertical-align: middle;
}
.results thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-soft);
  border-bottom: 1px solid var(--line);
  font-weight: 600;
  white-space: nowrap;
}
.results tbody tr:nth-child(even) { background: color-mix(in srgb, var(--bg-soft) 55%, var(--bg)); }
.results tbody tr:hover { background: var(--accent-soft); }
.results th a, .results th a.sort { color: inherit; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; }
.results th a.sort:hover { color: var(--accent); }
.results th .sort::after {
  content: "↕";
  font-size: 11px;
  opacity: 0.3;
}
.results th[data-sort="asc"] .sort::after { content: "▲"; opacity: 0.85; }
.results th[data-sort="desc"] .sort::after { content: "▼"; opacity: 0.85; }
.results td.null { color: var(--muted); }

.action-checkbox-column { width: 36px; }
.action-checkbox { width: 36px; text-align: center; }
.action-checkbox input,
.action-checkbox-column input { width: 15px; height: 15px; accent-color: var(--accent); }

.paginator {
  display: flex;
  gap: 4px;
  align-items: center;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}
.paginator a,
.paginator .this-page {
  min-width: 30px;
  padding: 5px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
  text-align: center;
  text-decoration: none;
  color: var(--fg);
}
.paginator a:hover { border-color: var(--accent); color: var(--accent); }
.paginator .this-page { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.paginator .result-count { margin-left: auto; color: var(--muted); }

/* --------------------------------------------------------------- filter */

#changelist-filter {
  flex: 0 0 220px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 14px 16px;
}
#changelist-filter h2 {
  margin: 0 0 10px;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
}
#changelist-filter h3 { margin: 14px 0 6px; font-size: 13px; font-weight: 600; }
#changelist-filter ul { margin: 0; padding: 0; list-style: none; }
#changelist-filter li { padding: 2px 0; }
#changelist-filter li a {
  display: block;
  padding: 4px 8px;
  border-radius: 4px;
  color: var(--fg-soft);
  text-decoration: none;
}
#changelist-filter li a:hover { background: var(--bg-soft); color: var(--accent); }
#changelist-filter .selected a { background: var(--accent-soft); color: var(--accent); font-weight: 600; }

/* ---------------------------------------------------------------- forms */

form { margin: 0; }
#model-form, #delete-form, #action-confirm {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 20px;
}
#model-form fieldset { border: 0; padding: 0; margin: 0 0 20px; }
#model-form fieldset + fieldset { border-top: 1px solid var(--line-soft); padding-top: 20px; }

.form-row {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 8px 16px;
  margin-bottom: 14px;
  align-items: start;
}
.form-row label {
  padding-top: 8px;
  font-weight: 600;
  font-size: 13px;
  color: var(--fg-soft);
}
.form-row label.required::after { content: "*"; color: var(--err); margin-left: 3px; }
.form-row input[type="text"],
.form-row input[type="number"],
.form-row input[type="password"],
.form-row input[type="date"],
.form-row input[type="datetime-local"],
.form-row select,
.form-row textarea {
  width: 100%;
  max-width: 520px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--fg);
  font: inherit;
}
.form-row input:focus, .form-row select:focus, .form-row textarea:focus { border-color: var(--accent); }
.form-row textarea { min-height: 140px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 13px; }
.form-row textarea.json { min-height: 180px; }
.form-row.errors input, .form-row.errors textarea, .form-row.errors select { border-color: var(--err); }
.form-row.errors label { color: var(--err); }
.readonly { padding-top: 8px; color: var(--fg-soft); }
.help { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.confirm-text { margin: 0 0 16px; font-size: 15px; }
.objects { margin: 0 0 16px; padding-left: 20px; }

.submit-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin: 20px 0 0;
  padding: 16px 0 0;
  border-top: 1px solid var(--line-soft);
}
.submit-row button,
.submit-row .button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--fg);
  font: inherit;
  cursor: pointer;
}
.submit-row button:hover { border-color: var(--accent); color: var(--accent); }
.submit-row button[type="submit"] {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.submit-row button[type="submit"]:hover { background: color-mix(in srgb, var(--accent) 88%, #000); color: #fff; }
.submit-row a.deletelink {
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--err);
  text-decoration: none;
}
.submit-row a.deletelink:hover { text-decoration: underline; }

#delete-form, #action-confirm { max-width: 640px; }
#delete-form .submit-row button[type="submit"] { background: var(--err); border-color: var(--err); }
#action-confirm.delete-action .submit-row button[type="submit"] { background: var(--err); border-color: var(--err); }

#login-form {
  max-width: 380px;
  margin: 48px auto;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 24px;
}
#login-form .form-row { grid-template-columns: 1fr; gap: 4px; }
#login-form .form-row label { padding-top: 0; }
#login-form .form-row input { max-width: none; }
#login-form .submit-row { border-top: 0; padding-top: 8px; margin-top: 8px; }
#login-form .submit-row button { width: 100%; justify-content: center; }

/* ------------------------------------------------------------ dark mode */

@media (prefers-color-scheme: dark) {
  :root {
    --fg: #e8eaed;
    --fg-soft: #c3c7cd;
    --muted: #9aa1aa;
    --line: #3a4149;
    --line-soft: #2e343a;
    --bg: #1b1f24;
    --bg-soft: #15181c;
    --bg-head: #10151a;
    --accent: #6aa8e8;
    --accent-soft: #22303f;
    --ok: #6ecb86;
    --warn: #e0b25a;
    --err: #ef8179;
    --shadow: 0 1px 2px rgb(0 0 0 / 40%);
  }
  .addlink, .changelink, .submit-row button[type="submit"], .actions button { color: #0d1116; }
  .paginator .this-page { color: #0d1116; }
}

/* -------------------------------------------------------------- narrow */

@media (max-width: 767px) {
  #header { padding: 10px 16px; gap: 12px; }
  .header-tools { gap: 12px; }
  .breadcrumbs { padding: 8px 16px; }
  .messagelist { margin: 12px 16px 0; }
  .admin-layout { flex-direction: column; }
  #sidebar { flex: none; width: 100%; padding: 12px 16px 0; }
  #sidebar ul { position: static; display: flex; flex-wrap: wrap; gap: 4px; }
  #content { padding: 16px 16px 40px; }
  #content.wide { max-width: none; }
#content h1 { font-size: 20px; }
  #changelist { flex-direction: column; align-items: stretch; }
  #changelist-filter { order: -1; flex: 0 0 auto; }
  .changelist-form-container { padding: 12px; }
  .form-row { grid-template-columns: 1fr; gap: 4px; }
  .form-row label { padding-top: 0; }
  .results { display: block; overflow-x: auto; white-space: nowrap; }
  .object-tools { justify-content: flex-start; }
  .submit-row a.deletelink { margin-inline-start: 0; }
}
`;

// FNV-1a 32bit。キャッシュ破棄のためだけの値なので、暗号学的強度は要らない。
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export const ADMIN_CSS_VERSION: string = fnv1a(ADMIN_CSS);
