import type { Table } from "drizzle-orm";
import { Hono } from "hono";
import { allowedWidgets } from "./forms/fields.js";
import { type FieldMeta, introspectTable } from "./introspect/index.js";
import { MAX_SELECTED } from "./limits.js";
import { buildApp } from "./routes/index.js";
import { resolveTimeZone } from "./time.js";
import type {
  Admin,
  AdminConfig,
  AdminState,
  AdminUser,
  ModelAdminOptions,
  NavLinkOptions,
  ResolvedModel,
  ResolvedNavLink,
} from "./types.js";

/** 設定・登録の失敗はすべてこの接頭辞で投げる。テストがメッセージで検証している。 */
const fail = (message: string): never => {
  throw new Error(`auto-drizzle-admin: ${message}`);
};

function normalizeBasePath(basePath: unknown): string {
  if (typeof basePath !== "string" || !basePath.startsWith("/") || /[?#\\\s]|\/\//.test(basePath)) {
    return fail('basePath must start with "/" and contain no "?", "#", "\\", whitespace or "//"');
  }
  // "/" は "" にする。`${prefix}/x` が "//x" になるのを防ぐため。
  return basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
}

function normalizePublicOrigin(value: unknown): string {
  const invalid = () =>
    fail(
      "publicOrigin must be an http(s) origin without credentials, path, query or fragment, e.g. https://admin.example.com",
    );
  // `new URL` は空の "?" や "#" を落としてしまうので、生の文字列で先に拒否する。
  if (typeof value !== "string" || /[?#]/.test(value)) return invalid();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalid();
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/"
  ) {
    return invalid();
  }
  return url.origin;
}

/**
 * 設定を検証して正規化する。テスト用にエクスポートしているが、src/index.ts からは公開しない。
 */
export function resolveConfig(config: AdminConfig): AdminState["config"] {
  const { db, dialect, secret, auth, sessionMaxAgeSec } = config;
  if (db === null || db === undefined || typeof db !== "object") {
    fail("db must be a database object");
  }
  if (dialect !== "sqlite" && dialect !== "postgres") {
    fail('dialect must be "sqlite" or "postgres"');
  }
  if (typeof secret !== "string" || secret.length < 32) {
    fail("secret must be a string of at least 32 characters");
  }
  const prefix = normalizeBasePath(config.basePath);
  const hasGetUser = typeof auth?.getUser === "function";
  if (!hasGetUser && typeof auth?.verifyCredentials !== "function") {
    fail("auth must provide verifyCredentials or getUser");
  }
  const secondFactor = auth?.secondFactor;
  if (secondFactor !== undefined) {
    if (hasGetUser) {
      fail("auth.secondFactor cannot be used with getUser (external auth)");
    }
    if (typeof secondFactor !== "object" || secondFactor === null) {
      fail("auth.secondFactor must be an object with verify");
    }
    if (typeof secondFactor.verify !== "function") {
      fail("auth.secondFactor.verify must be a function");
    }
    if (secondFactor.required !== undefined && typeof secondFactor.required !== "function") {
      fail("auth.secondFactor.required must be a function");
    }
  }
  if (
    sessionMaxAgeSec !== undefined &&
    // Hono の cookie シリアライザは 400 日超の Max-Age で例外を投げるので、ここで止める。
    (!Number.isInteger(sessionMaxAgeSec) || sessionMaxAgeSec <= 0 || sessionMaxAgeSec > 34560000)
  ) {
    fail("sessionMaxAgeSec must be a positive integer of at most 34560000 (400 days)");
  }
  return {
    db,
    dialect,
    prefix,
    siteTitle: config.siteTitle ?? null,
    secret,
    sessionMaxAgeSec: sessionMaxAgeSec ?? 28800,
    timeZone: resolveTimeZone(config.timeZone),
    // 両方指定されたら getUser が勝つ。
    authMode: hasGetUser ? "external" : "builtin",
    auth,
    publicOrigin:
      config.publicOrigin === undefined ? null : normalizePublicOrigin(config.publicOrigin),
  };
}

const SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;
const RESERVED_SLUGS = new Set(["login", "logout", "static", "_lang"]);
const DEFAULT_LIST_DISPLAY_EXTRA = 4;
/** サイドメニューのリンクの path。スラッシュ区切りのセグメント (先頭・末尾のスラッシュ無し)。 */
const NAV_PATH_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;

/** ジェネリクスを string に広げた後のオプション。 */
type RawOptions = Partial<
  Pick<ResolvedModel, "slug" | "label" | "listPerPage" | "toString" | "validate" | "hooks">
> & {
  listDisplay?: string[];
  listDisplayLinks?: string[];
  searchFields?: string[];
  listFilter?: string[];
  ordering?: string[];
  fields?: string[];
  exclude?: string[];
  readonlyFields?: string[];
  fieldsets?: { title?: string; fields: string[] }[];
  widgets?: Record<string, ResolvedModel["widgets"][string]>;
  formatters?: ResolvedModel["formatters"];
  permissions?: ModelAdminOptions<Table>["permissions"];
  actions?: ResolvedModel["actions"];
};

function toPermission(
  value: boolean | ((user: AdminUser) => boolean) | undefined,
): (user: AdminUser) => boolean {
  if (typeof value === "function") return value;
  const allowed = value ?? true;
  return () => allowed;
}

/** widget ではなく列の型だけで決まるフィルタ。 */
const isPlainFilter = (f: FieldMeta) =>
  f.kind === "boolean" || f.kind === "enum" || f.kind === "date" || f.isDateOnly;

const isFilterable = (f: FieldMeta) => isPlainFilter(f) || f.foreignKey !== undefined;

function resolveModel(
  table: Table,
  rawOptions: unknown,
  dialect: AdminState["config"]["dialect"],
  models: ReadonlyMap<string, ResolvedModel>,
): ResolvedModel {
  const options = (rawOptions ?? {}) as RawOptions;
  const meta = introspectTable(table, dialect);
  const name = meta.tableName;

  const slug = options.slug ?? name;
  if (typeof slug !== "string" || !SLUG_PATTERN.test(slug)) {
    fail(`${name}: slug "${String(slug)}" may contain only letters, digits, "_" and "-"`);
  }
  if (RESERVED_SLUGS.has(slug)) fail(`${name}: slug "${slug}" is reserved`);
  if (models.has(slug)) fail(`${name}: slug "${slug}" is already registered`);

  const byKey = new Map(meta.fields.map((f) => [f.key, f]));
  const column = (option: string, key: string): FieldMeta =>
    byKey.get(key) ?? fail(`${name}: option "${option}" references unknown column "${key}"`);
  const columns = (option: string, keys: string[] | undefined): FieldMeta[] =>
    (keys ?? []).map((key) => column(option, key));

  columns("listDisplay", options.listDisplay);
  columns("listDisplayLinks", options.listDisplayLinks);
  const searchFields = columns("searchFields", options.searchFields);
  const listFilter = columns("listFilter", options.listFilter);
  const ordering = (options.ordering ?? []).map((entry) => {
    const desc = entry.startsWith("-");
    const key = desc ? entry.slice(1) : entry;
    column("ordering", key);
    return { key, desc };
  });
  columns("fields", options.fields);
  columns("exclude", options.exclude);
  columns("readonlyFields", options.readonlyFields);
  for (const fieldset of options.fieldsets ?? []) columns("fieldsets", fieldset.fields);
  const widgetEntries = Object.entries(options.widgets ?? {});
  for (const [key] of widgetEntries) column("widgets", key);
  for (const key of Object.keys(options.formatters ?? {})) column("formatters", key);

  for (const f of listFilter) {
    if (!isFilterable(f)) {
      fail(`${name}: listFilter "${f.key}" must be a boolean, enum, date or foreign key column`);
    }
  }
  for (const f of searchFields) {
    if (f.kind !== "string" && f.kind !== "enum") {
      fail(`${name}: searchFields "${f.key}" must be a string or enum column`);
    }
  }
  if (options.fields !== undefined && options.fieldsets !== undefined) {
    fail(`${name}: options "fields" and "fieldsets" cannot both be set`);
  }
  const actionNames = new Set<string>();
  for (const action of options.actions ?? []) {
    if (typeof action.name !== "string" || action.name === "") {
      fail(`${name}: action name must be a non-empty string`);
    }
    if (action.name === "delete_selected") {
      fail(`${name}: action name "delete_selected" is reserved`);
    }
    if (actionNames.has(action.name)) fail(`${name}: duplicate action name "${action.name}"`);
    actionNames.add(action.name);
  }
  const listPerPage = options.listPerPage ?? 50;
  if (!Number.isInteger(listPerPage) || listPerPage <= 0 || listPerPage > MAX_SELECTED) {
    fail(`${name}: listPerPage must be a positive integer of at most ${MAX_SELECTED}`);
  }
  for (const [key, widget] of widgetEntries) {
    const field = column("widgets", key);
    if (!allowedWidgets(field).includes(widget)) {
      fail(`${name}: widget "${widget}" is not allowed for field "${key}" (kind ${field.kind})`);
    }
  }
  for (const [key, widget] of widgetEntries) {
    if (widget !== "password") continue;
    if (key === meta.pk.key) {
      fail(`${name}: the primary key "${key}" cannot use the password widget`);
    }
    if (searchFields.some((f) => f.key === key)) {
      fail(`${name}: field "${key}" uses the password widget and cannot be in searchFields`);
    }
    if (ordering.some((o) => o.key === key)) {
      fail(`${name}: field "${key}" uses the password widget and cannot be in ordering`);
    }
  }

  const label = options.label ?? name;
  // 未指定だと Object.prototype.toString を拾ってしまうので、自前のキーかどうかを見る。
  const customToString = Object.hasOwn(options, "toString") ? options.toString : undefined;
  const excluded = new Set(options.exclude);
  const defaultDisplay = [
    meta.pk.key,
    ...meta.fields.filter((f) => !f.isPrimaryKey).map((f) => f.key),
  ]
    .filter((key) => !excluded.has(key))
    .slice(0, 1 + DEFAULT_LIST_DISPLAY_EXTRA);
  // 一覧に列が1つも無いと成立しないので、全列 exclude なら PK に戻す。
  const listDisplay =
    options.listDisplay ?? (defaultDisplay.length > 0 ? defaultDisplay : [meta.pk.key]);
  const withoutExcluded = (keys: string[]) => keys.filter((key) => !excluded.has(key));
  const fieldsets = options.fieldsets
    ? options.fieldsets.map((fs) => ({
        ...(fs.title === undefined ? {} : { title: fs.title }),
        fields: withoutExcluded(fs.fields),
      }))
    : [{ fields: withoutExcluded(options.fields ?? meta.fields.map((f) => f.key)) }];

  const view = toPermission(options.permissions?.view);
  // 未設定の書き込み権限は view に従う。view だけ false にすればモデル全体が閉じる。
  const inherit = (entry: boolean | ((user: AdminUser) => boolean) | undefined) =>
    entry === undefined ? view : toPermission(entry);

  return {
    slug,
    label,
    meta,
    listDisplay,
    listDisplayLinks: options.listDisplayLinks ?? listDisplay.slice(0, 1),
    searchFields: searchFields.map((f) => f.key),
    listFilter: listFilter.map((f) => f.key),
    ordering,
    listPerPage,
    fieldsets,
    readonlyFields: new Set(options.readonlyFields),
    widgets: { ...options.widgets },
    formatters: { ...options.formatters },
    toString: customToString ?? ((row) => `${label} #${String(row[meta.pk.key])}`),
    ...(options.validate === undefined ? {} : { validate: options.validate }),
    hooks: options.hooks ?? {},
    permissions: {
      view,
      add: inherit(options.permissions?.add),
      change: inherit(options.permissions?.change),
      delete: inherit(options.permissions?.delete),
    },
    actions: options.actions ?? [],
  };
}

function resolveNavLink(
  path: unknown,
  rawOptions: unknown,
  navLinks: ReadonlyMap<string, ResolvedNavLink>,
): ResolvedNavLink {
  if (typeof path !== "string" || !NAV_PATH_PATTERN.test(path)) {
    return fail(
      `nav link path "${String(path)}" must be "/"-separated segments of letters, digits, "_" and "-" without a leading or trailing "/"`,
    );
  }
  const first = path.split("/")[0] ?? "";
  if (RESERVED_SLUGS.has(first)) return fail(`nav link path "${path}" is reserved`);
  if (navLinks.has(path)) return fail(`nav link path "${path}" is already registered`);
  const options = (rawOptions ?? {}) as Partial<NavLinkOptions>;
  const label = options.label;
  if (typeof label !== "string" || label === "") {
    return fail(`nav link "${path}": label must be a non-empty string`);
  }
  const position = options.position ?? "start";
  if (position !== "start" && position !== "end") {
    return fail(`nav link "${path}": position must be "start" or "end"`);
  }
  const trailingSlash = options.trailingSlash ?? true;
  if (typeof trailingSlash !== "boolean") {
    return fail(`nav link "${path}": trailingSlash must be a boolean`);
  }
  return {
    path,
    label,
    permissions: { view: toPermission(options.permissions) },
    position,
    trailingSlash,
  };
}

/** 全モデルが揃って初めてできる FK の解決とクロスモデル検証。 */
function resolveForeignKeys(models: ReadonlyMap<string, ResolvedModel>): void {
  for (const model of models.values()) {
    for (const field of model.meta.fields) {
      const fk = field.foreignKey;
      if (fk === undefined) continue;
      const target = [...models.values()].find(
        (m) => m.meta.table === fk.table && fk.column === m.meta.pk.key,
      );
      if (target !== undefined) fk.slug = target.slug;
    }
  }
  for (const model of models.values()) {
    const name = model.meta.tableName;
    const fieldByKey = new Map(model.meta.fields.map((f) => [f.key, f]));
    for (const key of model.listFilter) {
      const field = fieldByKey.get(key);
      if (field?.foreignKey !== undefined && !isPlainFilter(field) && !field.foreignKey.slug) {
        fail(
          `${name}: listFilter "${key}" needs the referenced table to be registered and referenced by its primary key`,
        );
      }
    }
    for (const [key, widget] of Object.entries(model.widgets)) {
      const field = fieldByKey.get(key);
      if (
        widget === "select" &&
        field?.foreignKey !== undefined &&
        field.kind !== "enum" &&
        !field.foreignKey.slug
      ) {
        fail(
          `${name}: widget "select" for "${key}" needs the referenced table to be registered and referenced by its primary key`,
        );
      }
    }
  }
}

// admin ごとのレジストリ。テスト用の抜け道で、Admin API の一部ではない。
const registries = new WeakMap<Admin, ReadonlyMap<string, ResolvedModel>>();

/** テスト用。src/index.ts からは公開しない。 */
export function resolvedModels(admin: Admin): ReadonlyMap<string, ResolvedModel> {
  return registries.get(admin) ?? new Map();
}

export function createAdmin(config: AdminConfig): Admin {
  const resolvedConfig = resolveConfig(config);
  const models = new Map<string, ResolvedModel>();
  const navLinks = new Map<string, ResolvedNavLink>();
  let app: Hono | undefined;
  let mounted: Hono | undefined;

  // 冪等。初回の `app` / `fetch` アクセスでだけ走る。
  // 失敗した場合は確定しないので、次のアクセスで同じエラーが再び投げられる。
  const finalize = (): Hono => {
    if (app === undefined) {
      resolveForeignKeys(models);
      const modelByTable = new Map([...models.values()].map((m) => [m.meta.table, m]));
      app = buildApp({ config: resolvedConfig, models, modelByTable, navLinks });
    }
    return app;
  };

  const admin: Admin = {
    register(table, options) {
      if (app !== undefined) {
        fail("register() must be called before admin.app / admin.fetch is used");
      }
      const model = resolveModel(table, options, resolvedConfig.dialect, models);
      models.set(model.slug, model);
    },
    navLink(path, options) {
      if (app !== undefined) {
        fail("navLink() must be called before admin.app / admin.fetch is used");
      }
      const link = resolveNavLink(path, options, navLinks);
      navLinks.set(link.path, link);
    },
    get app() {
      return finalize();
    },
    fetch(request) {
      mounted ??= new Hono().route(resolvedConfig.prefix || "/", finalize());
      return Promise.resolve(mounted.fetch(request));
    },
  };
  registries.set(admin, models);
  return admin;
}
