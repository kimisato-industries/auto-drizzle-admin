import Database from "better-sqlite3";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { Hono } from "hono";
import { type Admin, type AuthConfig, createAdmin, verifyTotp } from "../src/index.js";
import { posts, tags, users } from "./schema.js";
import { createSchema, seed } from "./seed.js";

/** seed 済みの in-memory admin を組み立てる。サインイン方法は呼び出し側が選ぶ。 */
export async function createExampleAdmin(opts: {
  secret: string;
  auth: AuthConfig;
}): Promise<Admin> {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  createSchema(sqlite);
  const db = drizzle(sqlite);
  await seed(db);

  const admin = createAdmin({
    db,
    dialect: "sqlite",
    basePath: "/admin",
    siteTitle: "auto-drizzle-admin demo",
    secret: opts.secret,
    auth: opts.auth,
  });

  // action の id は文字列で届く。ここの主キーは整数。
  const setActive = (isActive: boolean) => async (ctx: { ids: string[] }) => {
    db.update(users)
      .set({ isActive })
      .where(inArray(users.id, ctx.ids.map(Number)))
      .run();
    return { message: `${ctx.ids.length} user(s) ${isActive ? "activated" : "deactivated"}` };
  };

  admin.register(users, {
    listDisplay: ["id", "email", "isActive", "createdAt"],
    searchFields: ["email", "name"],
    listFilter: ["isActive", "role"],
    ordering: ["-createdAt"],
    readonlyFields: ["createdAt"],
    toString: (row) => row.email,
    actions: [
      {
        name: "deactivate",
        label: "Deactivate selected users",
        confirm: true,
        run: setActive(false),
      },
      { name: "activate", label: "Activate selected users", run: setActive(true) },
    ],
  });
  admin.register(posts, {
    listDisplay: ["id", "title", "authorId", "status", "publishedAt"],
    searchFields: ["title"],
    listFilter: ["status", "authorId", "publishedAt"],
    listPerPage: 20,
    toString: (row) => row.title,
  });
  admin.register(tags);
  return admin;
}

/** ポートを開かずにデモ (in-memory SQLite、seed 済み) を組み立てる。server.ts が配信する。 */
export async function createExampleApp(opts: {
  secret: string;
  adminPassword: string;
  totpSecret?: string;
}): Promise<{ app: Hono; admin: Admin }> {
  const totpSecret = opts.totpSecret;
  let lastCounter = -1;
  const auth: AuthConfig = {
    verifyCredentials: async (username, password) =>
      username === "admin" && password === opts.adminPassword
        ? { id: "admin", name: "admin" }
        : null,
  };
  if (totpSecret !== undefined) {
    auth.secondFactor = {
      verify: async (_user, code) => {
        const counter = await verifyTotp(totpSecret, code);
        if (counter === null || counter <= lastCounter) return false;
        lastCounter = counter;
        return true;
      },
    };
  }
  const admin = await createExampleAdmin({ secret: opts.secret, auth });
  // サイドメニューにリンクだけを足す例。画面はホスト側で配信する。
  admin.navLink("analysis", { label: "Analysis" });

  const app = new Hono();
  app.get("/", (c) => c.redirect("/admin/"));
  // admin の catch-all より先に一致させるため、admin.app をマウントする前に登録する。
  app.get("/admin/analysis/", (c) => c.text("Analysis page served by the host"));
  // `admin.app` を読むとレジストリが確定するので、登録の誤りはここで表面化する。
  app.route("/admin", admin.app);
  return { app, admin };
}
