import type { MiddlewareHandler } from "hono";
import { csrf } from "hono/csrf";
import type { Repository } from "../data/repository.js";
import { MESSAGES } from "../messages.js";
import { CSRF_FIELD, tokensEqual } from "../request/csrf.js";
import { readLocale } from "../request/locale.js";
import { externalLoginUrl, loginRedirectUrl, safeNext } from "../request/redirect.js";
import { newSession, readSession, writeSession } from "../request/session.js";
import { SELECT_ALL_SCRIPT_SHA256 } from "../static/select-all.js";
import type { AdminState } from "../types.js";
import { type AdminEnv, type AdminVars, cookieOpts, errorPage } from "./context.js";

type Mw = MiddlewareHandler<AdminEnv>;

/** 最初に走る。以降の middleware・ハンドラ・onError が state と repo を読めるようにする。 */
export const initVars =
  (state: AdminState, repo: Repository): Mw =>
  async (c, next) => {
    c.set("state", state);
    c.set("repo", repo);
    c.set("body", null);
    const locale = readLocale(c);
    c.set("locale", locale);
    c.set("t", MESSAGES[locale]);
    await next();
  };

/**
 * ポリシーは認証モードだけで決まる。
 * external では form-action を入れない: ホストのセッションが切れた後の POST が
 * ホストのログイン URL (別オリジンのこともある) へリダイレクトされるため。
 */
export const buildCsp = (authMode: "builtin" | "external"): string =>
  [
    "default-src 'none'",
    `script-src 'sha256-${SELECT_ALL_SCRIPT_SHA256}'`,
    "style-src 'self'",
    ...(authMode === "builtin" ? ["form-action 'self'"] : []),
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join("; ");

export const securityHeaders =
  (csp: string): Mw =>
  async (c, next) => {
    await next();
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "same-origin");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Content-Security-Policy", csp);
    // 静的 CSS だけが自分で Cache-Control を設定する。
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
  };

export const sessionMiddleware =
  (_state: AdminState, getCookieKeys: () => Promise<AdminVars["cookieKeys"]>): Mw =>
  async (c, next) => {
    c.set("cookieKeys", await getCookieKeys());
    const opts = cookieOpts(c);
    const now = Math.floor(Date.now() / 1000);
    let session = await readSession(c, opts, now);
    if (session === null) {
      session = newSession(null, now);
      // cookie を発行するのは GET/HEAD だけ。他のメソッドは一時セッションのままで、
      // そのトークンは一致しないので、後段のトークン検査が 403 で落ちる。
      if (c.req.method === "GET" || c.req.method === "HEAD") await writeSession(c, opts, session);
    }
    c.set("session", session);
    await next();
  };

export const userMiddleware =
  (state: AdminState): Mw =>
  async (c, next) => {
    const { authMode, auth } = state.config;
    // external では `session.u` を無視する (常に null)。ホストがリクエストごとに決める。
    c.set(
      "user",
      authMode === "builtin" ? c.var.session.u : ((await auth.getUser?.(c.req.raw)) ?? null),
    );
    await next();
  };

/**
 * 匿名のリクエストをログインへ送る (external で loginUrl が無ければ 401)。
 * トークン検査より前に走るので、ログアウト状態のフォーム POST は 403 ではなくログインへ行く。
 */
export const authGuard: Mw = async (c, next) => {
  if (c.var.user !== null) return next();
  const { authMode, auth, prefix } = c.var.state.config;
  const { method } = c.req;

  // ログイン画面と2要素認証画面自体はログアウト中でも開けなければならない。
  // ここは固定のエンコード無しパスとの比較なので `c.req.path` で足りる。
  const isLogin = c.req.path === `${prefix}/login/` || c.req.path === `${prefix}/login/2fa/`;
  if (
    authMode === "builtin" &&
    isLogin &&
    (method === "GET" || method === "HEAD" || method === "POST")
  ) {
    return next();
  }

  // 言語切替はどちらのモードでもログイン不要。除外するのは POST だけ。
  if (method === "POST" && c.req.path === `${prefix}/_lang/`) return next();

  // 生のパス名はパーセントエスケープを保つ (`c.req.path` はデコードしてしまい、
  // safeNext はデコード後の空白を拒否するため、ログイン往復で行き先が失われる)。
  const url = new URL(c.req.url);
  const target = url.pathname + url.search;
  if (authMode === "builtin") {
    // フォーム POST はリダイレクトで再生できないので、ダッシュボードを着地点にする。
    const replayable = method === "GET" || method === "HEAD";
    return c.redirect(loginRedirectUrl(prefix, replayable ? target : `${prefix}/`), 302);
  }
  if (auth.loginUrl !== undefined) {
    return c.redirect(externalLoginUrl(auth.loginUrl, safeNext(target, prefix)), 302);
  }
  return errorPage(c, 401, c.var.t.unauthorized);
};

/**
 * フォーム POST の出所検査 (セッションより前に走る)。
 * publicOrigin を設定している場合、プロキシ背後のリクエストが運ぶのは公開側の Origin なので
 * それを明示する。Sec-Fetch-Site の判定は既定のまま(hono はどちらか通れば許可する)。
 */
export const originCheck = (publicOrigin: string | null): Mw =>
  (publicOrigin === null ? csrf() : csrf({ origin: publicOrigin })) as unknown as Mw;

/** POST のときだけ: 本文を一度だけ解析してハンドラに渡し、セッションのトークンと照合する。 */
export const csrfToken: Mw = async (c, next) => {
  if (c.req.method === "POST") {
    const body = await c.req.parseBody({ all: true });
    c.set("body", body);
    const token = body[CSRF_FIELD];
    if (typeof token !== "string" || !tokensEqual(token, c.var.session.csrf)) {
      return errorPage(c, 403, c.var.t.csrfFailed);
    }
  }
  await next();
};
