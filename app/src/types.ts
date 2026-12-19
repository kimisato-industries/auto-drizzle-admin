// biome-ignore-all lint/suspicious/noConfusingVoidType: 何も返さないコールバックを許すため `void` を使う
import type { Table } from "drizzle-orm";
import type { Hono } from "hono";
import type { Dialect, ModelMeta } from "./introspect/index.js";

// ---------------------------------------------------------------------------
// 公開型 (src/index.ts から再エクスポートするもの)
// ---------------------------------------------------------------------------

/** テーブルの select 型のキー。存在しない列名はコンパイルエラーになる。 */
export type ColumnKey<T extends Table> = keyof T["$inferSelect"] & string;
export type Row<T extends Table> = T["$inferSelect"];

export interface AdminConfig {
  /** Drizzle の DB インスタンス。フックやアクションにはそのまま渡す。 */
  db: unknown;
  dialect: "sqlite" | "postgres";
  basePath: string;
  siteTitle?: string;
  /** セッションと flash cookie の署名鍵。32文字以上。 */
  secret: string;
  auth: AuthConfig;
  sessionMaxAgeSec?: number;
  /** IANA のゾーン名。日時の表示と解釈、日付フィルタの「今日」の判定に使う。 */
  timeZone?: string;
  /** リバースプロキシ配下で、ブラウザから見える origin。 */
  publicOrigin?: string;
}

export interface SecondFactorConfig {
  required?: (user: AdminUser) => Promise<boolean> | boolean;
  verify: (user: AdminUser, code: string) => Promise<boolean>;
}

export interface AuthConfig {
  verifyCredentials?: (username: string, password: string) => Promise<AdminUser | null>;
  getUser?: (req: Request) => Promise<AdminUser | null>;
  loginUrl?: string;
  secondFactor?: SecondFactorConfig;
}

export interface AdminUser {
  id: string;
  name: string;
}

export type WidgetType =
  | "text"
  | "textarea"
  | "number"
  | "checkbox"
  | "select"
  | "date"
  | "datetime"
  | "json"
  | "password"
  | "hidden";

export interface HookCtx {
  mode: "add" | "change" | "delete";
  user: AdminUser;
  db: unknown;
}

export interface ModelAdminOptions<T extends Table> {
  slug?: string;
  label?: string;
  listDisplay?: ColumnKey<T>[];
  listDisplayLinks?: ColumnKey<T>[];
  searchFields?: ColumnKey<T>[];
  listFilter?: ColumnKey<T>[];
  ordering?: (ColumnKey<T> | `-${ColumnKey<T>}`)[];
  listPerPage?: number;
  fields?: ColumnKey<T>[];
  exclude?: ColumnKey<T>[];
  readonlyFields?: ColumnKey<T>[];
  fieldsets?: { title?: string; fields: ColumnKey<T>[] }[];
  widgets?: Partial<Record<ColumnKey<T>, WidgetType>>;
  formatters?: Partial<Record<ColumnKey<T>, (value: unknown, row: Row<T>) => string>>;
  toString?: (row: Row<T>) => string;
  validate?: (
    data: Partial<Row<T>>,
    ctx: { mode: "add" | "change" },
  ) => Promise<Record<string, string> | void> | Record<string, string> | void;
  hooks?: {
    beforeSave?: (
      data: Partial<Row<T>>,
      ctx: HookCtx,
    ) => Promise<Partial<Row<T>>> | Partial<Row<T>>;
    afterSave?: (row: Row<T>, ctx: HookCtx) => Promise<void> | void;
    beforeDelete?: (row: Row<T>, ctx: HookCtx) => Promise<void> | void;
  };
  permissions?: {
    view?: boolean | ((user: AdminUser) => boolean);
    add?: boolean | ((user: AdminUser) => boolean);
    change?: boolean | ((user: AdminUser) => boolean);
    delete?: boolean | ((user: AdminUser) => boolean);
  };
  actions?: AdminAction<T>[];
}

// biome-ignore lint/correctness/noUnusedVariables: T は呼び出し側の型付けのためだけに残している
export interface AdminAction<T extends Table> {
  name: string;
  label: string;
  confirm?: boolean;
  /**
   * `ids` はクライアントが送った `_selected` の生文字列。信頼できない値なので、
   * `run` が自分で検証し、クエリの範囲も自分で絞る。
   */
  run: (ctx: {
    ids: string[];
    db: unknown;
    user: AdminUser;
  }) => Promise<{ message?: string } | void>;
}

/** `admin.navLink` のオプション。リンクを置くだけで、ルートは登録しない。 */
export interface NavLinkOptions {
  /** サイドメニューに出る名前。翻訳しない。 */
  label: string;
  /** 表示できる利用者。既定は全員 (ログイン済み)。 */
  permissions?: boolean | ((user: AdminUser) => boolean);
  /**
   * サイドメニューでの位置。`"start"` (既定) は Home の直後・モデルの前、
   * `"end"` はモデルの後。同じ位置の中では登録順に並ぶ。
   */
  position?: "start" | "end";
  /**
   * href の末尾に `/` を付けるか。既定は `true`。
   * `false` なら `${basePath}/${path}` になる。
   */
  trailingSlash?: boolean;
}

export interface Admin {
  register<T extends Table>(table: T, options?: ModelAdminOptions<T>): void;
  /**
   * サイドメニューにリンクだけを置く。ルートは登録しないので、リンク先はホストが配信する。
   * `path` は basePath からの相対 (`"analysis"` / `"analysis/daily"`)。href は
   * `${basePath}/${path}/` (trailingSlash: false なら `${basePath}/${path}`) になる。
   */
  navLink(path: string, options: NavLinkOptions): void;
  /** getter。初回アクセスでレジストリが確定する。 */
  readonly app: Hono;
  /** 初回呼び出しでレジストリが確定する。 */
  fetch(request: Request): Promise<Response>;
}

// ---------------------------------------------------------------------------
// 内部型 (src/index.ts からは公開しない)
// ---------------------------------------------------------------------------

type ValidateResult = Promise<Record<string, string> | void> | Record<string, string> | void;

/** オプションを全部埋めて正規化したモデル。ルート層はこれだけを見る。 */
export interface ResolvedModel {
  slug: string;
  label: string;
  meta: ModelMeta;
  listDisplay: string[];
  listDisplayLinks: string[];
  searchFields: string[];
  listFilter: string[];
  ordering: { key: string; desc: boolean }[];
  listPerPage: number;
  fieldsets: { title?: string; fields: string[] }[];
  readonlyFields: ReadonlySet<string>;
  widgets: Readonly<Record<string, WidgetType>>;
  formatters: Readonly<Record<string, (value: unknown, row: Record<string, unknown>) => string>>;
  toString: (row: Record<string, unknown>) => string;
  validate?: (data: Record<string, unknown>, ctx: { mode: "add" | "change" }) => ValidateResult;
  hooks: {
    beforeSave?: (
      data: Record<string, unknown>,
      ctx: HookCtx,
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
    afterSave?: (row: Record<string, unknown>, ctx: HookCtx) => Promise<void> | void;
    beforeDelete?: (row: Record<string, unknown>, ctx: HookCtx) => Promise<void> | void;
  };
  permissions: Record<"view" | "add" | "change" | "delete", (user: AdminUser) => boolean>;
  /** カスタムアクションのみ。組み込みの delete はルート層が足す。 */
  actions: AdminAction<Table>[];
}

/** リンクだけのサイドメニュー項目。ルートを持たない。 */
export interface ResolvedNavLink {
  /** 正規化済みの相対パス (先頭・末尾にスラッシュ無し)。 */
  path: string;
  label: string;
  permissions: { view: (user: AdminUser) => boolean };
  position: "start" | "end";
  trailingSlash: boolean;
}

export interface AdminState {
  config: {
    db: unknown;
    dialect: Dialect;
    /** basePath を正規化したもの。"/" は "" になる。 */
    prefix: string;
    siteTitle: string | null;
    secret: string;
    sessionMaxAgeSec: number;
    timeZone: string;
    authMode: "builtin" | "external";
    auth: AuthConfig;
    /** 正規化済み origin。未設定なら null。 */
    publicOrigin: string | null;
  };
  /** slug 順ではなく登録順。 */
  models: ReadonlyMap<string, ResolvedModel>;
  modelByTable: ReadonlyMap<Table, ResolvedModel>;
  /** 登録順。キーは正規化済みの path。 */
  navLinks: ReadonlyMap<string, ResolvedNavLink>;
}

/** `c.req.parseBody({ all: true })` の戻り値。 */
export type FormBody = Record<string, string | File | (string | File)[]>;
