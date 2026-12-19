import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { type Admin, type AdminConfig, createAdmin } from "../src/index.js";
import * as schema from "./fixtures/schema-sqlite.js";
import { csrfOf, form, makeAdmin } from "./helpers/app.js";
import { setup } from "./helpers/db.js";

type Over = Partial<AdminConfig> & { register?: (admin: Admin) => void };

/** ログインまで済ませた admin。 */
async function signedIn(over: Over = {}) {
  const a = makeAdmin(over);
  const csrf = csrfOf(await (await a.fetch("/admin/login/")).text());
  const res = await a.fetch(
    "/admin/login/",
    form({ _csrf: csrf, username: "admin", password: "pw" }),
  );
  if (res.status !== 303) throw new Error(`login failed: ${res.status}`);
  return a;
}

const registerModels = (admin: Admin) => {
  admin.register(schema.authors, { label: "Authors" });
  admin.register(schema.articles, { label: "Articles" });
};

describe("sidebar", () => {
  it("lists Home, nav links and models in registration order", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis" });
        admin.navLink("stats", { label: "Stats" });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    expect(html).toContain('id="sidebar"');
    const order = ["Home", "Analysis", "Stats", "Authors", "Articles"].map((label) =>
      html.indexOf(`>${label}</a>`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(html).toMatch(
      /<li class="current"><a href="\/admin\/" aria-current="page">Home<\/a><\/li>/,
    );
    a.close();
  });

  it('places nav links after models when position is "end"', async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis", position: "end" });
        admin.navLink("stats", { label: "Stats" });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    const order = ["Home", "Stats", "Authors", "Articles", "Analysis"].map((label) =>
      html.indexOf(`>${label}</a>`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    a.close();
  });

  it("shows the sidebar on model pages and marks the model as current", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis" });
      },
    });
    const html = await (await a.fetch("/admin/authors/")).text();
    expect(html).toContain('id="sidebar"');
    expect(html).toMatch(/<li class="current"><a href="\/admin\/authors\/" aria-current="page">/);
    expect(html).toContain('<a href="/admin/analysis/">Analysis</a>');
    a.close();
  });

  it("does not show the sidebar on the login page", async () => {
    const a = makeAdmin();
    const html = await (await a.fetch("/admin/login/")).text();
    expect(html).not.toContain('id="sidebar"');
    a.close();
  });

  it("omits models the user cannot view", async () => {
    const a = await signedIn({
      register: (admin) => {
        admin.register(schema.authors, { label: "Authors" });
        admin.register(schema.articles, { label: "Articles", permissions: { view: false } });
        admin.navLink("analysis", { label: "Analysis" });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    expect(html).toContain('href="/admin/authors/"');
    expect(html).not.toContain('href="/admin/articles/"');
    expect(html).toContain('href="/admin/analysis/"');
    a.close();
  });
});

describe("navLink", () => {
  it("adds a sidebar link without registering a route", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis" });
      },
    });
    const dash = await (await a.fetch("/admin/")).text();
    expect(dash).toContain('href="/admin/analysis/"');
    expect(dash).toContain(">Analysis</a>");
    // ルートはライブラリが持たない
    expect((await a.fetch("/admin/analysis/")).status).toBe(404);
    a.close();
  });

  it("links to a page the host serves before mounting the admin", async () => {
    const ctx = setup();
    const admin = createAdmin({
      db: ctx.db,
      dialect: "sqlite",
      basePath: "/admin",
      secret: "s".repeat(32),
      auth: { getUser: async () => ({ id: "1", name: "Admin" }) },
    });
    admin.register(ctx.schema.authors, { label: "Authors" });
    admin.navLink("analysis", { label: "Analysis" });

    const host = new Hono();
    host.get("/admin/analysis/", (c) => c.text("host analysis"));
    host.route("/admin", admin.app);

    const dash = await host.request("/admin/");
    expect(dash.status).toBe(200);
    expect(await dash.text()).toContain('href="/admin/analysis/"');
    const res = await host.request("/admin/analysis/");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("host analysis");
    ctx.close();
  });

  it("omits the trailing slash when trailingSlash is false", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis", trailingSlash: false });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    expect(html).toContain('href="/admin/analysis"');
    expect(html).not.toContain('href="/admin/analysis/"');
    a.close();
  });

  it("links to a host route without a trailing slash", async () => {
    const ctx = setup();
    const admin = createAdmin({
      db: ctx.db,
      dialect: "sqlite",
      basePath: "/admin",
      secret: "s".repeat(32),
      auth: { getUser: async () => ({ id: "1", name: "Admin" }) },
    });
    admin.register(ctx.schema.authors, { label: "Authors" });
    admin.navLink("analysis", { label: "Analysis", trailingSlash: false });

    const host = new Hono();
    host.get("/admin/analysis", (c) => c.text("host analysis"));
    host.route("/admin", admin.app);

    const dash = await host.request("/admin/");
    expect(dash.status).toBe(200);
    expect(await dash.text()).toContain('href="/admin/analysis"');
    const res = await host.request("/admin/analysis");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("host analysis");
    ctx.close();
  });

  it("marks a link current whether or not the visited path has a trailing slash", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis", trailingSlash: false });
      },
    });
    const html = await (await a.fetch("/admin/analysis/")).text();
    expect(html).toMatch(
      /<li class="current"><a href="\/admin\/analysis" aria-current="page">Analysis<\/a><\/li>/,
    );
    const sibling = await (await a.fetch("/admin/analysis-other/")).text();
    expect(sibling).not.toMatch(
      /<li class="current"><a href="\/admin\/analysis" aria-current="page">Analysis<\/a><\/li>/,
    );
    a.close();
  });

  it("hides the link when permissions is false", async () => {
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", { label: "Analysis", permissions: false });
        admin.navLink("stats", { label: "Stats" });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    expect(html).not.toContain('href="/admin/analysis/"');
    expect(html).toContain('href="/admin/stats/"');
    a.close();
  });

  it("evaluates a permission function with the signed-in user", async () => {
    let calledWith: string | undefined;
    const a = await signedIn({
      register: (admin) => {
        registerModels(admin);
        admin.navLink("analysis", {
          label: "Analysis",
          permissions: (user) => {
            calledWith = user.id;
            return user.id === "1";
          },
        });
      },
    });
    const html = await (await a.fetch("/admin/")).text();
    expect(html).toContain('href="/admin/analysis/"');
    expect(calledWith).toBe("1");
    a.close();
  });

  it("rejects navLink() after the app is finalized", () => {
    const a = createAdmin({
      db: {},
      dialect: "sqlite",
      basePath: "/admin",
      secret: "s".repeat(32),
      auth: { verifyCredentials: async () => null },
    });
    void a.app;
    expect(() => a.navLink("analysis", { label: "Analysis" })).toThrow(
      "auto-drizzle-admin: navLink() must be called before admin.app / admin.fetch is used",
    );
  });

  it("rejects an invalid, reserved, duplicate or unlabeled link", () => {
    const a = createAdmin({
      db: {},
      dialect: "sqlite",
      basePath: "/admin",
      secret: "s".repeat(32),
      auth: { verifyCredentials: async () => null },
    });
    expect(() => a.navLink("/analysis", { label: "Analysis" })).toThrow(
      'auto-drizzle-admin: nav link path "/analysis" must be "/"-separated segments of letters, digits, "_" and "-" without a leading or trailing "/"',
    );
    expect(() => a.navLink("login", { label: "Login" })).toThrow(
      'auto-drizzle-admin: nav link path "login" is reserved',
    );
    expect(() => a.navLink("analysis", { label: "" })).toThrow(
      'auto-drizzle-admin: nav link "analysis": label must be a non-empty string',
    );
    expect(() => a.navLink("bad", { label: "Bad", position: "middle" as never })).toThrow(
      'auto-drizzle-admin: nav link "bad": position must be "start" or "end"',
    );
    expect(() => a.navLink("bad", { label: "Bad", trailingSlash: "no" as never })).toThrow(
      'auto-drizzle-admin: nav link "bad": trailingSlash must be a boolean',
    );
    a.navLink("analysis", { label: "Analysis" });
    expect(() => a.navLink("analysis", { label: "Again" })).toThrow(
      'auto-drizzle-admin: nav link path "analysis" is already registered',
    );
  });
});
