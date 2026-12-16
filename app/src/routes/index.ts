import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describeForLog, isDbError } from "../data/errors.js";
import { createRepository } from "../data/repository.js";
import { FLASH_COOKIE } from "../request/flash.js";
import { deriveCookieKey, SESSION_COOKIE } from "../request/session.js";
import { ADMIN_CSS } from "../static/admin-css.js";
import type { AdminState } from "../types.js";
import { actionsHandler } from "./actions.js";
import { loginHandler, logoutHandler, twoFactorHandler } from "./auth.js";
import { type AdminContext, type AdminEnv, type AdminVars, errorPage } from "./context.js";
import { dashboardHandler } from "./dashboard.js";
import { deleteHandler } from "./delete.js";
import { addHandler, changeHandler } from "./form.js";
import { langHandler } from "./lang.js";
import { listHandler } from "./list.js";
import {
  authGuard,
  buildCsp,
  csrfToken,
  initVars,
  originCheck,
  securityHeaders,
  sessionMiddleware,
  userMiddleware,
} from "./middleware.js";

// biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字を除外するのが目的
const SAFE_REST = /^(?:\/[^/\\\s\x00-\x1f\x7f]+)+$/;

const notFound = (c: AdminContext): Response => errorPage(c, 404, c.var.t.notFound);

/** ダッシュボード、末尾スラッシュへの 301、それ以外は 404。 */
function catchAll(prefix: string) {
  return (c: AdminContext): Promise<Response> | Response => {
    const path = c.req.path;
    if (path === `${prefix}/`) return dashboardHandler(c);
    // 許可リスト: prefix の後ろが空、または「/セグメント」の連続。
    // セグメントにスラッシュ・バックスラッシュ・空白・制御文字を含めないので、
    // Location がプロトコル相対 URL として読まれることはない。
    // (hono はパスをパーセントデコードするため "%09" は生のタブで届く)
    const rest = path.slice(prefix.length);
    if (rest === "" || SAFE_REST.test(rest)) {
      return c.redirect(`${path}/${new URL(c.req.url).search}`, 301);
    }
    return notFound(c);
  };
}

export function buildApp(state: AdminState): Hono {
  const { config } = state;
  const repo = createRepository({
    db: config.db,
    dialect: config.dialect,
    timeZone: config.timeZone,
  });
  const app = new Hono<AdminEnv>();
  // 鍵導出は非同期なので、build 時ではなく最初のリクエストで作る。
  let keys: Promise<AdminVars["cookieKeys"]> | undefined;
  const getCookieKeys = () =>
    (keys ??= Promise.all([
      deriveCookieKey(config.secret, SESSION_COOKIE, config.prefix),
      deriveCookieKey(config.secret, FLASH_COOKIE, config.prefix),
    ]).then(([session, flash]) => ({ session, flash })));

  app.use("*", initVars(state, repo));
  // 1. セキュリティヘッダ
  app.use("*", securityHeaders(buildCsp(config.authMode)));
  // 2. 静的 CSS: 残りの middleware が走らないよう、彼らより先に登録する。
  app.get("/static/admin.css", (c) =>
    c.body(ADMIN_CSS, 200, {
      "Content-Type": "text/css; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
    }),
  );
  // 3-7. Origin 検査 → セッション → 利用者 → 認証ガード → CSRF トークン
  app.use("*", originCheck(config.publicOrigin));
  app.use("*", sessionMiddleware(state, getCookieKeys));
  app.use("*", userMiddleware(state));
  app.use("*", authGuard);
  app.use("*", csrfToken);

  // 組み込みログインのときだけ login / logout を登録する。
  // external では登録されないので、catchAll の 404 に落ちる。
  if (config.authMode === "builtin") {
    app.on(["GET", "POST"], "/login/", loginHandler);
    app.on(["GET", "POST"], "/login/2fa/", twoFactorHandler);
    app.post("/logout/", logoutHandler);
  }
  app.post("/_lang/", langHandler); // 両モード
  app.get("/:model/", listHandler); // 一覧
  app.post("/:model/", actionsHandler); // 一括操作
  app.on(["GET", "POST"], "/:model/add/", addHandler); // 追加
  app.on(["GET", "POST"], "/:model/:pk/change/", changeHandler); // 変更
  app.on(["GET", "POST"], "/:model/:pk/delete/", deleteHandler); // 削除

  app.get("/*", catchAll(config.prefix));
  app.all("/*", notFound);

  app.onError((err, c) => {
    // 最小限のページ。エラーはセッションや user の middleware より前にも起こりうる。
    if (err instanceof HTTPException) {
      const message = err.status === 403 ? c.var.t.csrfFailed : c.var.t.serverError;
      return errorPage(c, err.status, message, { minimal: true });
    }
    // DB エラーは SQL とパラメータを含みうるので、分類だけをログに出す。
    console.error("auto-drizzle-admin:", isDbError(err) ? describeForLog(err) : err);
    return errorPage(c, 500, c.var.t.serverError, { minimal: true });
  });

  return app as unknown as Hono;
}
