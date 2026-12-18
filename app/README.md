# @kimisato-industries/auto-drizzle-admin

Django Admin-style, server-rendered CRUD admin for Drizzle ORM tables.
Runs on Hono + Hono JSX; the only client-side JavaScript is a "select all" script.

- List: search, filters, sorting and pagination. All state lives in the URL.
- Forms: add and change. Widgets are presentation only; values are parsed from the column type.
- Delete: single and bulk, with a confirmation page.
- Auth: built-in login (`verifyCredentials`, optional TOTP two-factor) or host-side `getUser`.
- Permissions: `view` / `add` / `change` / `delete` per model and per user.
- i18n: English and Japanese; all UI text comes from dictionaries, HTML is escaped.
- Sidebar: models and custom links (`admin.navLink`).

Requires Node.js >= 22, `drizzle-orm` ^0.45.3 and `hono` ^4.13.13 (peer dependencies).

## Install

```sh
pnpm add @kimisato-industries/auto-drizzle-admin drizzle-orm hono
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
  dialect: "sqlite", // "sqlite" | "postgres"
  basePath: "/admin",
  secret: process.env.ADMIN_SECRET!, // 32+ chars. Signs session and flash cookies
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
app.route("/admin", admin.app); // registrations are finalized on first access
export default app;
```

Call `admin.register` and `admin.navLink` before the first read of `admin.app` / `admin.fetch`.

### Custom sidebar link

The host serves the screen; the library only adds the sidebar entry. Register the route before
mounting `admin.app` so it matches before the admin's catch-all (and check authentication in the
host, since the admin middleware does not run on it).

```ts
admin.navLink("analysis", { label: "Analysis", permissions: (user) => user.id === "1" });

const app = new Hono();
app.get("/admin/analysis/", (c) => c.text("analysis"));
app.route("/admin", admin.app);
```

`path` is relative to `basePath` (`"analysis"` or `"reports/daily"`); the href becomes
`${basePath}/${path}/`.

## Configuration (`createAdmin`)

| Key | Default | Description |
| --- | --- | --- |
| `db` | — | Drizzle DB instance. Passed to hooks and actions as is |
| `dialect` | — | `"sqlite"` or `"postgres"` |
| `basePath` | — | Must start with `/`. `"/"` is normalized to `""` |
| `secret` | — | 32+ characters. A key is derived per cookie and per `basePath` |
| `auth` | — | Either `verifyCredentials` (built-in, optional `secondFactor`) or `getUser` (external) |
| `siteTitle` | `Site administration` | Header text and `<title>` |
| `timeZone` | host default | IANA name. Used for date-time display/parsing and the "today" filter |
| `sessionMaxAgeSec` | `28800` | At most `34560000` (400 days) |
| `publicOrigin` | `null` | Browser-facing origin behind a proxy. Also decides `Secure` |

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

## Documentation

Full documentation (Japanese and English), including model options, forms, permissions and
two-factor auth, is in the repository: <https://github.com/kimisato-industries/auto-drizzle-admin>.

## License

MIT