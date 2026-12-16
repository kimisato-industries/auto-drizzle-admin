import type { Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { AdminUser } from "../types.js";

export interface PendingLogin {
  id: string;
  name: string;
  next: string;
  exp: number;
  attempts: number;
}

export interface Session {
  /** ログイン中の利用者。外部認証モードでは常に null。 */
  u: AdminUser | null;
  csrf: string;
  /** 発行時刻 (unix 秒)。 */
  iat: number;
  pending?: PendingLogin;
}

export const SESSION_COOKIE = "da_session";
export const PENDING_LOGIN_TTL_SEC = 300;
export const PENDING_LOGIN_MAX_ATTEMPTS = 5;

export interface CookieOpts {
  key: ArrayBuffer;
  prefix: string;
  maxAgeSec: number;
  publicOrigin: string | null;
}

const utf8 = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);

/**
 * cookie ごと・インスタンスごとの署名鍵。
 * secret を HMAC の鍵にして、cookie 名と basePath をメッセージとして署名する。
 * 同じ secret でも、別の prefix や別の cookie では検証が通らない。
 */
export async function deriveCookieKey(
  secret: string,
  cookieName: string,
  prefix: string,
): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey(
    "raw",
    utf8(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", key, utf8(`${cookieName}\0${prefix}`));
}

// 未来の iat を許す時計ずれの上限。
const FUTURE_SKEW_SEC = 60;

/**
 * Secure 属性の判定。publicOrigin があればそちらを優先する。
 * TLS 終端プロキシの背後では、リクエスト URL は http でもブラウザは https で話している。
 */
export function isSecure(c: Context, publicOrigin: string | null): boolean {
  return publicOrigin !== null
    ? publicOrigin.startsWith("https:")
    : new URL(c.req.url).protocol === "https:";
}

/**
 * セッション cookie と flash cookie の set / delete で共有する属性。
 * delete は属性が一致しないと消えないので、4箇所すべてで同じものを使う。
 */
export function cookieAttrs(c: Context, prefix: string, publicOrigin: string | null) {
  return {
    httpOnly: true,
    sameSite: "Lax",
    path: prefix || "/",
    secure: isSecure(c, publicOrigin),
  } as const;
}

export function newCsrfToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function newSession(user: AdminUser | null, now: number): Session {
  return { u: user, csrf: newCsrfToken(), iat: now };
}

export function newPendingSession(user: AdminUser, next: string, now: number): Session {
  return {
    u: null,
    csrf: newCsrfToken(),
    iat: now,
    pending: {
      id: user.id,
      name: user.name,
      next,
      exp: now + PENDING_LOGIN_TTL_SEC,
      attempts: 0,
    },
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parsePending(raw: unknown): PendingLogin | null {
  if (!isRecord(raw)) return null;
  const { id, name, next, exp, attempts } = raw;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof next !== "string" ||
    typeof exp !== "number" ||
    !Number.isFinite(exp) ||
    !Number.isInteger(attempts) ||
    (attempts as number) < 0
  ) {
    return null;
  }
  return { id, name, next, exp, attempts: attempts as number };
}

/** 署名が正しくても、中身が期待の形でなければ捨てる。 */
function parseSession(raw: string): Session | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  const { u, csrf, iat, pending } = data;
  if (typeof csrf !== "string" || csrf === "") return null;
  if (typeof iat !== "number" || !Number.isFinite(iat)) return null;
  let parsedPending: PendingLogin | undefined;
  if (pending !== undefined) {
    if (u !== null) return null;
    const p = parsePending(pending);
    if (p === null) return null;
    parsedPending = p;
  }
  if (u === null) {
    return parsedPending === undefined
      ? { u: null, csrf, iat }
      : { u: null, csrf, iat, pending: parsedPending };
  }
  if (!isRecord(u) || typeof u.id !== "string" || typeof u.name !== "string") return null;
  return { u: { id: u.id, name: u.name }, csrf, iat };
}

export async function readSession(c: Context, o: CookieOpts, now: number): Promise<Session | null> {
  const raw = await getSignedCookie(c, o.key, SESSION_COOKIE);
  if (typeof raw !== "string") return null;
  const session = parseSession(raw);
  if (session === null) return null;
  if (now - session.iat > o.maxAgeSec) return null;
  if (session.iat > now + FUTURE_SKEW_SEC) return null;
  return session;
}

export async function writeSession(c: Context, o: CookieOpts, s: Session): Promise<void> {
  // 明示的にキーを並べる。呼び出し側の余計なプロパティを cookie に載せないため。
  const pending =
    s.pending === undefined
      ? undefined
      : {
          id: s.pending.id,
          name: s.pending.name,
          next: s.pending.next,
          exp: s.pending.exp,
          attempts: s.pending.attempts,
        };
  const value = JSON.stringify({
    u: s.u,
    csrf: s.csrf,
    iat: s.iat,
    ...(pending === undefined ? {} : { pending }),
  });
  await setSignedCookie(c, SESSION_COOKIE, value, o.key, {
    ...cookieAttrs(c, o.prefix, o.publicOrigin),
    maxAge: o.maxAgeSec,
  });
}

export function clearSession(c: Context, o: CookieOpts): void {
  deleteCookie(c, SESSION_COOKIE, cookieAttrs(c, o.prefix, o.publicOrigin));
}
