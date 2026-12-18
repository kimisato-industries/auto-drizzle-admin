# auto-drizzle-admin

[日本語](README.md) | [English](README.en.md)

A Django Admin-style, server-rendered CRUD admin for Drizzle ORM tables. It runs on
Hono + Hono JSX, and the only client-side JavaScript is the single "select all" script.

This repository holds the library itself (`app/`) and the design notes (`docs/`).
Development happens inside a Docker container.

## Layout

```
app/        the library (npm package @kimisato-industries/auto-drizzle-admin)
  src/      implementation
  test/     tests and fixtures
  example/  demo with users / posts / tags
docs/       plan and per-phase notes
  plan.md       the overall plan, and why it was built in this order
  phases/       per-phase "what was built / what was learned / decisions"
scripts/    container scripts (hermes.sh)
Dockerfile / compose.yaml / Makefile / changelog.config.js
AGENTS.md   conventions for working in this repository
```

## What it does

- List: search, filters, ordering, pagination. All state lives in the URL
- Forms: add and change. A widget only decides appearance; how a value is parsed
  depends solely on the column type
- Delete: single and bulk, both behind a confirmation page
- Auth: built-in login (your own `verifyCredentials`, optionally with TOTP two-factor auth) or `getUser` from the host app
- Permissions: `view` / `add` / `change` / `delete`, per model and per user
- i18n: en / ja. Every string comes from a dictionary, and HTML is escaped automatically

## Requirements

```
Node.js >= 22
drizzle-orm ^0.45.3
hono ^4.13.13
```

## Install

The package is published to npm as `@kimisato-industries/auto-drizzle-admin`.

```sh
pnpm add @kimisato-industries/auto-drizzle-admin drizzle-orm hono
```

`drizzle-orm` and `hono` are peer dependencies, so install them alongside the package.

You can also install from a **release tarball** without the registry.

```sh
pnpm add "https://github.com/kimisato-industries/auto-drizzle-admin/releases/download/v0.5.0/kimisato-industries-auto-drizzle-admin-0.5.0.tgz" \
  drizzle-orm hono
```

Pushing a `v*` tag makes CI run `pnpm pack`, attach the tarball to the release and publish the
package to npm. `prepack` builds `dist/` before packing, so no build artifacts live in the
repository.

Installing straight from git also works, but pnpm 12 does not run dependency build scripts by
default.

```sh
pnpm add "github:kimisato-industries/auto-drizzle-admin#path:/app" drizzle-orm hono
# → ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED. The consumer must add the allowBuilds key
#    (it includes the commit hash) to pnpm-workspace.yaml, or run `pnpm approve-builds`
```

## Usage

```ts
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { Hono } from "hono";
import { createAdmin } from "@kimisato-industries/auto-drizzle-admin";
import { authors, posts } from "./schema.js";

const db = drizzle(new Database("app.sqlite"));

const admin = createAdmin({
  db,
  dialect: "sqlite",                 // "sqlite" | "postgres"
  basePath: "/admin",
  secret: process.env.ADMIN_SECRET!, // 32+ chars. Signs the session and flash cookies
  auth: {
    verifyCredentials: async (username, password) => {
      const user = await findUser(username, password); // your implementation
      return user ? { id: user.id, name: user.name } : null;
    },
  },
});

admin.register(authors, {
  listDisplay: ["id", "name", "email"],
  searchFields: ["name", "email"],
  ordering: ["-id"],
  toString: (row) => row.name,
});

admin.register(posts, {
  listDisplay: ["id", "title", "authorId"],
  listFilter: ["authorId"],
  listPerPage: 20,
});

const app = new Hono();
app.route("/admin", admin.app);   // the registry is finalized on first access
export default app;
```

Call `admin.register` before the first read of `admin.app` / `admin.fetch`. A later call throws
`auto-drizzle-admin: register() must be called before admin.app / admin.fetch is used`.

### Two-factor authentication (built-in login)

Adding `auth.secondFactor` asks for a code at `/login/2fa/` after the password succeeds.
Secret generation and storage, enrollment UI, recovery codes, code replay prevention and rate
limiting are the host's responsibility.

```ts
import { generateTotpSecret, totpUri, verifyTotp } from "@kimisato-industries/auto-drizzle-admin";

// Enrollment: store the secret on the user and hand it over once as a QR code
const totpSecret = generateTotpSecret();
const uri = totpUri({ secret: totpSecret, accountName: user.email, issuer: "My Admin" });

const admin = createAdmin({
  db,
  dialect: "sqlite",
  basePath: "/admin",
  secret,
  auth: {
    verifyCredentials: async (username, password) => findUser(username, password),
    secondFactor: {
      required: async (user) => user.twoFactorEnabled, // defaults to true for everyone
      verify: async (user, code) => {
        const counter = await verifyTotp(storedSecretOf(user), code);
        if (counter === null || counter <= storedLastCounterOf(user)) return false;
        saveLastCounter(user, counter); // reject reuse of the same counter
        return true;
      },
    },
  },
});
```

`secondFactor` cannot be combined with `getUser` (external auth); two-factor login belongs in
the host's own login flow there.

## Configuration (`createAdmin`)

| Key | Default | Description |
| --- | --- | --- |
| `db` | — | The Drizzle DB instance. Passed to hooks and actions as is |
| `dialect` | — | `"sqlite"` or `"postgres"` |
| `basePath` | — | Must start with `/`. `"/"` is normalized to `""` |
| `secret` | — | 32+ characters. A key is derived per cookie and per `basePath` |
| `auth` | — | Either `verifyCredentials` (built-in, optional `secondFactor`) or `getUser` (external) |
| `siteTitle` | `Site administration` | Header text and `<title>` |
| `timeZone` | host default | IANA name. Used to display and parse date-times and for the "today" date filter |
| `sessionMaxAgeSec` | `28800` | At most `34560000` (400 days) |
| `publicOrigin` | `null` | The browser-facing origin behind a proxy. Also decides `Secure` |

## Registering a model (`admin.register`)

| Key | Description |
| --- | --- |
| `slug` / `label` | URL and page names. Default to the table name |
| `listDisplay` | Columns shown in the list, in order |
| `listDisplayLinks` | Columns that link to the change page |
| `searchFields` | Search targets. No search box when empty |
| `listFilter` | List filters. Only boolean / enum / date / FK columns |
| `ordering` | Default order. `"-key"` is descending; an array for several keys |
| `listPerPage` | Rows per page. 1–500, default `50` |
| `fields` / `exclude` / `fieldsets` | Which columns the form shows, and how they are grouped (`fields` and `fieldsets` cannot be combined) |
| `readonlyFields` | Columns rendered read-only |
| `widgets` | Per-column widget override. Only the widgets allowed for the column |
| `formatters` / `toString` | List cell formatting / the row label |
| `validate` | `(data, ctx) => errors`. Keys of editable fields become field errors, others form errors |
| `hooks` | `beforeSave` / `afterSave` / `beforeDelete` |
| `permissions` | `view` / `add` / `change` / `delete` |
| `actions` | Bulk actions as `{ name, label, confirm?, run }` |

## Sidebar links (`admin.navLink`)

The host serves screens under `basePath`; the library only adds the sidebar entry.
No route is registered. Register the target on your Hono app before mounting `admin.app`,
so it matches before the admin's catch-all.

```ts
admin.navLink("analysis", { label: "Analysis", permissions: (user) => user.id === "1" });

const app = new Hono();
app.get("/admin/analysis/", (c) => c.text("analysis"));
app.route("/admin", admin.app);
```

| Argument | Description |
| --- | --- |
| `path` | Relative to `basePath`. `/`-separated segments like `"analysis"` or `"reports/daily"`, without a leading or trailing `/`. The first segment cannot be a reserved word (`login` / `logout` / `static` / `_lang`) |
| `label` | Name shown in the sidebar (not translated) |
| `permissions` | `boolean` or `(user) => boolean`. Default: everyone. `false` hides the entry |
| `position` | `"start"` or `"end"`. Default `"start"` (right after Home, before models). `"end"` puts it after models. Registration order is kept within each position |
| `trailingSlash` | `boolean`. Default `true`. Adds a trailing `/` to the href. When `false`, the href is `${basePath}/${path}` |

The href becomes `${basePath}/${path}/` (or `${basePath}/${path}` with `trailingSlash: false`).
Register before the first read of
`admin.app` / `admin.fetch`, like `admin.register`.

A route registered before `admin.app` does not pass through the admin's middleware (auth, CSRF,
etc.); check authentication and authorization in the host if needed.

The sidebar lists Home, the links the user can view (before models by default), and the models
the user can view. Use `position: "end"` to place links after the models. It is not drawn on the
login page or minimal error pages.

## Routes

```
GET  ${basePath}/                     dashboard
GET  ${basePath}/:model/              list (?q= &f_<key>= &o= &p=)
POST ${basePath}/:model/              bulk action (action / _selected / _confirm)
GET  ${basePath}/:model/add/          add form
POST ${basePath}/:model/add/          add
GET  ${basePath}/:model/:pk/change/   change form
POST ${basePath}/:model/:pk/change/   change
GET  ${basePath}/:model/:pk/delete/   delete confirmation
POST ${basePath}/:model/:pk/delete/   delete
GET|POST ${basePath}/login/           login (built-in only)
GET|POST ${basePath}/login/2fa/       two-factor auth (built-in with secondFactor)
POST ${basePath}/logout/              logout (built-in only)
POST ${basePath}/_lang/               language switch
GET  ${basePath}/static/admin.css     stylesheet
```

## Security

- Form POSTs are checked against Origin / `Sec-Fetch-Site` and a per-session CSRF token
- A two-factor pending login is not authenticated, expires after 5 minutes / 5 attempts, and
  never redraws the submitted code
- Cookies are `HttpOnly` + `SameSite=Lax`; `Secure` only when `publicOrigin` is https
- Read-only columns and unknown body keys are never read (mass-assignment protection)
- A password-widget value never reaches the HTML: not in the list, the form, or a 400 re-render
- Database errors are shown only by class (unique / foreignKey / notNull / other); SQL and bound
  parameters are never displayed
- Responses carry `Content-Security-Policy`, `X-Frame-Options: DENY`,
  `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`

## Quick start

```sh
cd app
pnpm install
pnpm example      # http://127.0.0.1:3000/admin/  admin / admin
```

`pnpm example` seeds users / posts / tags into an in-memory SQLite database.
Configure it with `HOST` / `PORT` / `ADMIN_PASSWORD` / `ADMIN_SECRET`. Set
`ADMIN_TOTP_SECRET` to a Base32 secret to enable two-factor auth; the enrollment `otpauth://`
URI is printed on startup.

To try two-factor auth with a fixed secret for local testing:

```sh
ADMIN_TOTP_SECRET=JBSWY3DPEHPK3PXP pnpm example
```

Register the `otpauth://totp/...` URI from the startup log in your authenticator app (encode it
as a QR code locally if the app needs one), then log in at `http://127.0.0.1:3000/admin/` with
`admin` / `admin`. To print the current code from the CLI instead:

```sh
pnpm exec tsx -e 'import { generateTotpCode } from "./src/index.ts"; generateTotpCode("JBSWY3DPEHPK3PXP").then(console.log)'
```

The demo's replay-prevention counter lives only in memory, so wait for the next code when
logging in again within the same 30-second window.

## Development commands

Run these in `app/`.

```sh
pnpm test        # vitest
pnpm typecheck   # tsc --noEmit
pnpm lint        # biome
pnpm build       # rebuild dist/
pnpm format      # biome check --write
```

## Container

```sh
make up      # docker compose up
make b       # bash inside the container
make oc      # opencode inside the container
make ha      # Hermes Agent inside the container (first run needs network and a few minutes)
make stop / make down / make build
```

## Documentation

- `docs/plan.md` — the overall plan, and why it was built in this order
- `docs/phases/NN-*.md` — per-phase notes
- `AGENTS.md` — conventions for people changing this repository (layers, contracts, tests)