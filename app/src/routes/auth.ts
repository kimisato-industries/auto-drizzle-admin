import { jsx } from "hono/jsx";
import { addFlash } from "../request/flash.js";
import { loginRedirectUrl, safeNext } from "../request/redirect.js";
import {
  clearSession,
  newPendingSession,
  newSession,
  PENDING_LOGIN_MAX_ATTEMPTS,
  type PendingLogin,
  writeSession,
} from "../request/session.js";
import { LoginPage } from "../views/login.js";
import { TwoFactorPage } from "../views/two-factor.js";
import { type AdminContext, cookieOpts, flashOpts, pageChrome, renderPage } from "./context.js";

const asString = (v: unknown): string => (typeof v === "string" ? v : "");
const nowSec = (): number => Math.floor(Date.now() / 1000);

/** `GET|POST ${prefix}/login/` (組み込みモードのみ。external ではこのルートを登録しない)。 */
export async function loginHandler(c: AdminContext): Promise<Response> {
  const { state, user, t } = c.var;
  const { prefix, auth } = state.config;

  if (c.req.method !== "POST") {
    const next = c.req.query("next");
    if (user !== null) return c.redirect(safeNext(next, prefix), 302);
    return renderLogin(c, { next: next ?? "", username: "" });
  }

  const body = c.var.body ?? {};
  const username = asString(body.username);
  const password = asString(body.password);
  const next = asString(body.next);
  // 組み込みモードでは verifyCredentials の存在が createAdmin で保証されている。
  const verified = await auth.verifyCredentials?.(username, password);
  if (verified == null) return renderLogin(c, { next, username, error: t.loginFailed });

  const target = safeNext(next, prefix);
  const secondFactor = auth.secondFactor;
  if (
    secondFactor !== undefined &&
    (secondFactor.required === undefined || (await secondFactor.required(verified)))
  ) {
    await writeSession(c, cookieOpts(c), newPendingSession(verified, target, nowSec()));
    return c.redirect(`${prefix}/login/2fa/`, 303);
  }

  // ログイン成功時は必ず新しいセッション (新しい CSRF トークン) を発行する。
  // ログイン前のトークンを使い回せないようにするため。
  await writeSession(c, cookieOpts(c), newSession(verified, nowSec()));
  return c.redirect(target, 303);
}

/** `GET|POST ${prefix}/login/2fa/` (組み込みモードのみ)。 */
export async function twoFactorHandler(c: AdminContext): Promise<Response> {
  const { state, session, user, t } = c.var;
  const { prefix, auth } = state.config;
  if (user !== null) return c.redirect(`${prefix}/`, 303);

  const pending = session.pending;
  const secondFactor = auth.secondFactor;
  if (pending === undefined || secondFactor === undefined) {
    return c.redirect(`${prefix}/login/`, 303);
  }
  if (nowSec() >= pending.exp) return expirePending(c, t.twoFactorExpired);
  if (c.req.method !== "POST") return renderTwoFactor(c, {});

  const body = c.var.body ?? {};
  const code = asString(body.code).trim();
  if (code === "" || code.length > 128) return rejectCode(c, pending);

  const verified = await secondFactor.verify({ id: pending.id, name: pending.name }, code);
  if (!verified) return rejectCode(c, pending);

  await writeSession(
    c,
    cookieOpts(c),
    newSession({ id: pending.id, name: pending.name }, nowSec()),
  );
  return c.redirect(safeNext(pending.next, prefix), 303);
}

async function rejectCode(c: AdminContext, pending: PendingLogin): Promise<Response> {
  const attempts = pending.attempts + 1;
  if (attempts >= PENDING_LOGIN_MAX_ATTEMPTS) {
    await writeSession(c, cookieOpts(c), newSession(null, nowSec()));
    await addFlash(c, flashOpts(c), [{ level: "error", text: c.var.t.twoFactorTooManyAttempts }]);
    return c.redirect(`${c.var.state.config.prefix}/login/`, 303);
  }
  await writeSession(c, cookieOpts(c), {
    ...c.var.session,
    pending: { ...pending, attempts },
  });
  return renderTwoFactor(c, { error: c.var.t.twoFactorFailed });
}

async function expirePending(c: AdminContext, message: string): Promise<Response> {
  await writeSession(c, cookieOpts(c), newSession(null, nowSec()));
  await addFlash(c, flashOpts(c), [{ level: "error", text: message }]);
  return c.redirect(`${c.var.state.config.prefix}/login/`, 303);
}

function renderTwoFactor(c: AdminContext, props: { error?: string }): Promise<Response> {
  return renderPage(c, props.error === undefined ? 200 : 400, (flash) =>
    jsx(TwoFactorPage, {
      ...pageChrome(c, c.var.t.twoFactorTitle, [], flash),
      ...props,
    }),
  );
}

function renderLogin(
  c: AdminContext,
  props: { next: string; username: string; error?: string },
): Promise<Response> {
  const { prefix } = c.var.state.config;
  // hidden フィールドに描き戻すので、検証済みの行き先しか載せない。
  const next = props.next === "" ? "" : safeNext(props.next, prefix);
  return renderPage(c, props.error === undefined ? 200 : 400, (flash) =>
    jsx(LoginPage, {
      ...pageChrome(c, c.var.t.login, [], flash),
      // ログイン画面で言語を切り替えても、ログイン後の行き先を保つ。
      currentUrl: loginRedirectUrl(prefix, next),
      ...props,
      next,
    }),
  );
}

/** `POST ${prefix}/logout/` (組み込みモードのみ)。 */
export function logoutHandler(c: AdminContext): Response {
  const { state } = c.var;
  clearSession(c, cookieOpts(c));
  return c.redirect(`${state.config.prefix}/login/`, 303);
}
