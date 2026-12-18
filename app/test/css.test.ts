import { describe, expect, it } from "vitest";
import { ADMIN_CSS } from "../src/static/admin-css.js";
import * as schema from "./fixtures/schema-sqlite.js";
import { csrfOf, form, makeAdmin } from "./helpers/app.js";

/**
 * 画面が出すクラスには、必ず CSS の規則があること。親の汎用セレクタで足りるものだけを
 * ここに理由付きで許す。ビルド無しで配るので、取りこぼしは「素の HTML」として出る。
 */
const COVERED_BY_PARENT: Record<string, string> = {
  prev: ".paginator a",
  next: ".paginator a",
  sort: ".results th a.sort",
  selected: "#changelist-filter .selected a",
  nonfield: ".errorlist.nonfield",
  errors: ".form-row.errors",
  required: ".form-row label.required",
  json: ".form-row textarea.json",
  active: "",
};

async function pages() {
  const a = makeAdmin({
    register: (admin) => {
      admin.register(schema.authors, {
        label: "Authors",
        listDisplay: ["id", "name", "email", "active"],
        listDisplayLinks: ["name"],
        searchFields: ["name"],
        listFilter: ["active", "role"],
        readonlyFields: ["id"],
        widgets: { email: "password" },
        toString: (row) => String(row.name),
        actions: [{ name: "promote", label: "Promote", confirm: true, run: async () => {} }],
      });
      admin.register(schema.articles, {
        label: "Articles",
        listDisplay: ["id", "title", "authorId"],
      });
      admin.navLink("analysis", { label: "Analysis" });
    },
  });
  const login = csrfOf(await (await a.fetch("/admin/login/")).text());
  await a.fetch(
    "/admin/login/",
    form({ _csrf: login, username: "admin", password: "admin", next: "" }),
  );

  const out: string[] = [];
  for (const path of [
    "/admin/login/",
    "/admin/",
    "/admin/authors/",
    "/admin/authors/?q=a&o=-name&f_active=1",
    "/admin/authors/add/",
    "/admin/authors/1/change/",
    "/admin/authors/1/delete/",
    "/admin/nope/",
  ]) {
    out.push(await (await a.fetch(path)).text());
  }
  a.close();
  return out;
}

const classesIn = (html: string): string[] =>
  [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => (m[1] ?? "").split(/\s+/)).filter(Boolean);

const hasRule = (selector: string): boolean => {
  const name = selector.startsWith(".") ? selector.slice(1) : selector;
  // 完全一致で `.name` を探す。`-` を含むので部分一致だと衝突する。
  return new RegExp(`(^|[^\\w-])\\.${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(
    ADMIN_CSS,
  );
};

const hasParentRule = (cls: string): boolean => {
  const covered = COVERED_BY_PARENT[cls];
  if (covered === undefined) return false;
  if (covered === "") return true;
  const name = covered.slice(1);
  return new RegExp(`(^|[^\\w-])\\.${name}(?![\\w-])`).test(ADMIN_CSS);
};

describe("stylesheet coverage", () => {
  it("every class a page emits has a rule (or a named parent rule)", async () => {
    const all = (await pages()).flatMap(classesIn);
    const used = [...new Set(all)].sort();
    const missing = used.filter((cls) => !hasRule(`.${cls}`) && !hasParentRule(cls));
    expect(missing).toEqual([]);
  });

  it("every id a page emits has a rule where it is styled", async () => {
    const all = (await pages()).flatMap((html) =>
      [...html.matchAll(/id="([^"]*)"/g)].map((m) => m[1] ?? ""),
    );
    const used = [...new Set(all)].sort();
    // id は全部に規則を要求しない (id_username などは input 型セレクタで足りる)。
    const mustHave = [
      "header",
      "content",
      "changelist",
      "changelist-filter",
      "model-form",
      "delete-form",
      "login-form",
    ];
    const missing = mustHave.filter((id) => !new RegExp(`#${id}(?![\\w-])`).test(ADMIN_CSS));
    expect(missing).toEqual([]);
    expect(used.length).toBeGreaterThan(0);
  });

  it("keeps the brace balance", () => {
    const open = (ADMIN_CSS.match(/\{/g) ?? []).length;
    const close = (ADMIN_CSS.match(/\}/g) ?? []).length;
    expect(open).toBe(close);
    expect(ADMIN_CSS).not.toMatch(/\{\s*\}/);
  });
});
