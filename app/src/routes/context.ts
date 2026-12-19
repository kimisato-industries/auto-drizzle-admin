import type { Context } from "hono";
import { type JSXNode, jsx } from "hono/jsx";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Repository } from "../data/repository.js";
import type { Locale, Messages } from "../messages.js";
import { addFlash, consumeFlash, type FlashMessage, type FlashOpts } from "../request/flash.js";
import { can, canAny } from "../request/permissions.js";
import type { CookieOpts, Session } from "../request/session.js";
import type { AdminState, AdminUser, FormBody, ResolvedModel } from "../types.js";
import { ErrorPage } from "../views/error.js";
import type { NavItem, PageChrome } from "../views/layout.js";

export interface AdminVars {
  state: AdminState;
  repo: Repository;
  /** セッション middleware の後は必ず入っている (匿名でも)。 */
  session: Session;
  /** builtin は `session.u`、external は `await getUser(c.req.raw)`。 */
  user: AdminUser | null;
  /** cookie ごと・prefix ごとに導出した署名鍵。セッション middleware が最初に入れる。 */
  cookieKeys: { session: ArrayBuffer; flash: ArrayBuffer };
  /** csrfToken middleware が POST のときだけ一度だけ解析した本文。 */
  body: FormBody | null;
  /** `da_lang` cookie 由来。最初に入れるので、最小限のエラーページにも言語がある。 */
  locale: Locale;
  /** `locale` の辞書。ハンドラ・ビュー・フォーム関数が出す文字はここから取る。 */
  t: Messages;
}

export type AdminEnv = { Variables: AdminVars };
export type AdminContext = Context<AdminEnv>;

export const cookieOpts = (c: AdminContext): CookieOpts => {
  const { config } = c.var.state;
  return {
    key: c.var.cookieKeys.session,
    prefix: config.prefix,
    maxAgeSec: config.sessionMaxAgeSec,
    publicOrigin: config.publicOrigin,
  };
};

export const flashOpts = (c: AdminContext): FlashOpts => {
  const { config } = c.var.state;
  return { key: c.var.cookieKeys.flash, prefix: config.prefix, publicOrigin: config.publicOrigin };
};

/** 認証必須のハンドラが呼ぶ。ここで null なら middleware の順序が誤り。 */
export function requireUser(c: AdminContext): AdminUser {
  const user = c.var.user;
  if (user === null) throw new Error("auto-drizzle-admin: no authenticated user");
  return user;
}

/** サイドメニューの中身。ログインしていないときは空。 */
function buildNav(c: AdminContext, user: AdminUser | null): NavItem[] {
  if (user === null) return [];
  const { state, t } = c.var;
  const { prefix } = state.config;
  const path = c.req.path;
  const homeHref = `${prefix}/`;
  // Home の href は全パスの接頭辞になるので、現在位置は完全一致だけで判定する。
  const nav: NavItem[] = [{ label: t.home, href: homeHref, current: path === homeHref }];
  const endLinks: NavItem[] = [];
  for (const link of state.navLinks.values()) {
    if (!link.permissions.view(user)) continue;
    const base = `${prefix}/${link.path}`;
    const href = link.trailingSlash ? `${base}/` : base;
    const current = path === base || path.startsWith(`${base}/`);
    const item = { label: link.label, href, current };
    if (link.position === "end") endLinks.push(item);
    else nav.push(item);
  }
  for (const model of state.models.values()) {
    if (!can(model, "view", user)) continue;
    const href = `${prefix}/${model.slug}/`;
    nav.push({ label: model.label, href, current: path === href || path.startsWith(href) });
  }
  nav.push(...endLinks);
  return nav;
}

/** middleware チェーン内で描くページの共通部分。`trail` は Home の後ろに続く。 */
export function pageChrome(
  c: AdminContext,
  title: string,
  trail: PageChrome["breadcrumbs"] = [],
  flash: FlashMessage[] = [],
): PageChrome {
  const { state, session, user, locale, t } = c.var;
  const { prefix, siteTitle } = state.config;
  const url = new URL(c.req.url);
  return {
    locale,
    t,
    siteTitle: siteTitle ?? t.defaultSiteTitle,
    prefix,
    title,
    user,
    // ログアウトは組み込みログインのときだけ存在する。
    showLogout: state.config.authMode === "builtin" && user !== null,
    csrfToken: session.csrf,
    // `c.req.path` ではなく生のパーセントエンコード済みパス。切替後も同じ URL に戻すため。
    currentUrl: url.pathname + url.search,
    flash,
    breadcrumbs: [{ label: t.home, href: `${prefix}/` }, ...trail],
    nav: buildNav(c, user),
  };
}

/**
 * middleware チェーンを前提にしないエラーページ。
 * Origin 検査はセッションより前に走るので、そこで起きたエラーには session も user も flash も無い。
 */
function minimalChrome(c: AdminContext, title: string): PageChrome {
  const { state, locale, t } = c.var;
  const { prefix, siteTitle } = state.config;
  return {
    locale,
    t,
    siteTitle: siteTitle ?? t.defaultSiteTitle,
    prefix,
    title,
    user: null,
    showLogout: false,
    csrfToken: "",
    currentUrl: null,
    flash: [],
    breadcrumbs: [{ label: t.home, href: `${prefix}/` }],
    nav: [],
  };
}

const html = (c: AdminContext, status: ContentfulStatusCode, page: JSXNode): Response =>
  c.html(`<!DOCTYPE html>${String(page)}`, status);

/** 同期のエラーページ。flash は消費しない。`minimal` は session と user に触らない。 */
export function errorPage(
  c: AdminContext,
  status: ContentfulStatusCode,
  message: string,
  opts?: { minimal?: boolean },
): Response {
  const title = String(status);
  const chrome = opts?.minimal ? minimalChrome(c, title) : pageChrome(c, title);
  return html(c, status, jsx(ErrorPage, { ...chrome, status, message }));
}

/** モデルの `ordering`。未指定なら主キー降順。 */
export function defaultOrdering(model: ResolvedModel): ResolvedModel["ordering"] {
  return model.ordering.length > 0 ? model.ordering : [{ key: model.meta.pk.key, desc: true }];
}

export function modelOr404(c: AdminContext, slug: string): ResolvedModel | Response {
  const model = c.var.state.models.get(slug);
  // 権限が1つも無いモデルは、存在しない slug と同じ 404 を返す。
  if (model === undefined || !canAny(model, requireUser(c))) {
    return errorPage(c, 404, c.var.t.notFound);
  }
  return model;
}

/**
 * `page` は組み立て済み要素か、消費した flash を受け取る関数。
 * flash を消費するのは 200 / 400 の通常ページだけで、関数形はそこで使う。
 */
export async function renderPage(
  c: AdminContext,
  status: 200 | 400 | 401 | 403 | 404 | 500,
  page: JSXNode | ((flash: FlashMessage[]) => JSXNode),
  opts?: { minimal?: boolean },
): Promise<Response> {
  const wantsFlash = (status === 200 || status === 400) && !opts?.minimal;
  const flash = wantsFlash ? await consumeFlash(c, flashOpts(c)) : [];
  return html(c, status, typeof page === "function" ? page(flash) : page);
}

export async function redirectWithFlash(
  c: AdminContext,
  location: string,
  msgs: FlashMessage[],
): Promise<Response> {
  await addFlash(c, flashOpts(c), msgs);
  return c.redirect(location, 303);
}
