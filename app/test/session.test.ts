import type { Hono } from "hono";
import { setSignedCookie } from "hono/cookie";
import { describe, expect, it } from "vitest";
import {
  clearSession,
  cookieAttrs,
  deriveCookieKey,
  newCsrfToken,
  newPendingSession,
  newSession,
  readSession,
  SESSION_COOKIE,
  writeSession,
} from "../src/request/session.js";
import { cookiePair, makeApp, NOW, SECRET, session } from "./helpers/request.js";

const read = async (app: Hono, path: string, cookie?: string) => {
  const res = await app.request(`http://localhost${path}`, {
    headers: cookie ? { cookie } : {},
  });
  return { status: res.status, body: (await res.json()) as unknown };
};

describe("deriveCookieKey", () => {
  it("is deterministic for the same inputs", async () => {
    const a = await deriveCookieKey(SECRET, "da_session", "/admin");
    const b = await deriveCookieKey(SECRET, "da_session", "/admin");
    expect(new Uint8Array(a)).toEqual(new Uint8Array(b));
  });

  it("differs per cookie name and per prefix", async () => {
    const base = new Uint8Array(await deriveCookieKey(SECRET, "da_session", "/admin"));
    const otherCookie = new Uint8Array(await deriveCookieKey(SECRET, "da_flash", "/admin"));
    const otherPrefix = new Uint8Array(await deriveCookieKey(SECRET, "da_session", "/x"));
    expect(base).not.toEqual(otherCookie);
    expect(base).not.toEqual(otherPrefix);
  });
});

describe("newCsrfToken", () => {
  it("produces url-safe base64 of 32 bytes without padding", () => {
    const token = newCsrfToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newCsrfToken()).not.toBe(token);
  });
});

describe("session cookies", () => {
  it("writes a signed session and reads it back", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(c, opts, session());
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });

    const res = await app.request("http://localhost/admin/write");
    const pair = cookiePair(res);
    expect(pair).toContain(`${SESSION_COOKIE}=`);

    const pulled = await read(app, "/admin/read", pair);
    expect(pulled.body).toMatchObject({ u: { id: "u1", name: "User" }, iat: NOW });
  });

  it("writes and reads a pending login without a user", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(
            c,
            opts,
            newPendingSession({ id: "u1", name: "User" }, "/admin/next/", NOW),
          );
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });

    const pair = cookiePair(await app.request("http://localhost/admin/write"));
    const pulled = await read(app, "/admin/read", pair);
    expect(pulled.body).toEqual({
      u: null,
      csrf: expect.any(String),
      iat: NOW,
      pending: {
        id: "u1",
        name: "User",
        next: "/admin/next/",
        exp: NOW + 300,
        attempts: 0,
      },
    });
  });

  it("rejects a correctly signed session with a pending login and a user", async () => {
    const { app } = await makeApp({
      routes: (a, key, opts) => {
        a.get("/admin/write", async (c) => {
          await setSignedCookie(
            c,
            SESSION_COOKIE,
            JSON.stringify({
              u: { id: "u1", name: "User" },
              csrf: "token",
              iat: NOW,
              pending: { id: "u1", name: "User", next: "/", exp: NOW + 300, attempts: 0 },
            }),
            key,
            cookieAttrs(c, opts.prefix, null),
          );
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });

    const pair = cookiePair(await app.request("http://localhost/admin/write"));
    expect((await read(app, "/admin/read", pair)).body).toBeNull();
  });

  it("sets Path, HttpOnly and SameSite, and Secure only over https", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(c, opts, session());
          return c.text("ok");
        });
      },
    });

    const http = await app.request("http://localhost/admin/write");
    const httpHeader = http.headers.get("set-cookie") ?? "";
    expect(httpHeader).toContain("Path=/admin");
    expect(httpHeader).toContain("HttpOnly");
    expect(httpHeader).toContain("SameSite=Lax");
    expect(httpHeader).not.toContain("Secure");

    const https = await app.request("https://localhost/admin/write");
    expect(https.headers.get("set-cookie")).toContain("Secure");
  });

  it("never marks the cookie Secure when publicOrigin is http, even over https", async () => {
    const { app } = await makeApp({
      publicOrigin: "http://admin.example",
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(c, opts, session());
          return c.text("ok");
        });
      },
    });
    const res = await app.request("https://localhost/admin/write");
    expect(res.headers.get("set-cookie")).not.toContain("Secure");
  });

  it("rejects an expired session", async () => {
    const { app } = await makeApp({
      maxAgeSec: 60,
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(c, opts, newSession(null, NOW - 61));
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });
    const pair = cookiePair(await app.request("http://localhost/admin/write"));
    expect((await read(app, "/admin/read", pair)).body).toBeNull();
  });

  it("rejects an issue time too far in the future", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/write", async (c) => {
          await writeSession(c, opts, newSession(null, NOW + 61));
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });
    const pair = cookiePair(await app.request("http://localhost/admin/write"));
    expect((await read(app, "/admin/read", pair)).body).toBeNull();
  });

  it("rejects a tampered value", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });
    const res = await app.request("http://localhost/admin/read", {
      headers: { cookie: `${SESSION_COOKIE}=eyJ1IjpudWxsfQ.forged` },
    });
    expect(await res.json()).toBeNull();
  });

  it("rejects a cookie signed for a different prefix", async () => {
    const other = await makeApp({
      prefix: "/other",
      routes: (a, _key, opts) => {
        a.get("/other/write", async (c) => {
          await writeSession(c, opts, session());
          return c.text("ok");
        });
      },
    });
    const pair = cookiePair(await other.app.request("http://localhost/other/write"));

    const mine = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });
    expect((await read(mine.app, "/admin/read", pair)).body).toBeNull();
  });

  it("rejects a correctly signed cookie whose payload is not a session", async () => {
    const { app } = await makeApp({
      routes: (a, key, opts) => {
        a.get("/admin/write", async (c) => {
          await setSignedCookie(
            c,
            SESSION_COOKIE,
            "not json",
            key,
            cookieAttrs(c, opts.prefix, null),
          );
          return c.text("ok");
        });
        a.get("/admin/read", async (c) => c.json(await readSession(c, opts, NOW)));
      },
    });
    const pair = cookiePair(await app.request("http://localhost/admin/write"));
    expect((await read(app, "/admin/read", pair)).body).toBeNull();
  });

  it("deletes the cookie with the same attributes", async () => {
    const { app } = await makeApp({
      routes: (a, _key, opts) => {
        a.get("/admin/clear", (c) => {
          clearSession(c, opts);
          return c.text("ok");
        });
      },
    });
    const header =
      (await app.request("http://localhost/admin/clear")).headers.get("set-cookie") ?? "";
    expect(header).toContain("Max-Age=0");
    expect(header).toContain("Path=/admin");
    expect(header).toContain("HttpOnly");
  });

  it("uses / as the cookie path when the admin is mounted at the root", async () => {
    const { app } = await makeApp({
      prefix: "",
      routes: (a, _key, opts) => {
        a.get("/write", async (c) => {
          await writeSession(c, opts, session());
          return c.text("ok");
        });
      },
    });
    expect((await app.request("http://localhost/write")).headers.get("set-cookie")).toContain(
      "Path=/;",
    );
  });
});
