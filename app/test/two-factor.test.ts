import { describe, expect, it, vi } from "vitest";
import type { AdminUser, SecondFactorConfig } from "../src/index.js";
import { csrfOf, form, makeAdmin, type TestAdmin } from "./helpers/app.js";

const ADMIN: AdminUser = { id: "1", name: "Admin" };

function makeTwoFactor(
  opts: {
    required?: (user: AdminUser) => boolean | Promise<boolean>;
    verify?: (user: AdminUser, code: string) => Promise<boolean>;
  } = {},
) {
  const calls: { user: AdminUser; code: string }[] = [];
  const secondFactor: SecondFactorConfig = {
    ...(opts.required === undefined ? {} : { required: opts.required }),
    verify: async (user, code) => {
      calls.push({ user, code });
      return opts.verify === undefined ? code === "123456" : opts.verify(user, code);
    },
  };
  const a = makeAdmin({
    auth: {
      verifyCredentials: async (username, password) =>
        username === "admin" && password === "pw" ? ADMIN : null,
      secondFactor,
    },
  });
  return { a, calls };
}

async function startLogin(a: TestAdmin, next = "") {
  const csrf = csrfOf(await (await a.fetch("/admin/login/")).text());
  const res = await a.fetch(
    "/admin/login/",
    form({ _csrf: csrf, username: "admin", password: "pw", next }),
  );
  return { csrf, res };
}

describe("two-factor login", () => {
  it("asks for the second factor after a correct password and stays anonymous", async () => {
    const { a, calls } = makeTwoFactor();
    const { res } = await startLogin(a);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/login/2fa/");
    expect(calls).toEqual([]);

    const home = await a.fetch("/admin/");
    expect(home.status).toBe(302);
    expect(home.headers.get("location")).toBe("/admin/login/?next=%2Fadmin%2F");

    const page = await a.fetch("/admin/login/2fa/");
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('name="code"');
    expect(html).toContain('autocomplete="one-time-code"');
    expect(html).toContain('name="_csrf"');
    expect(html).not.toContain('name="password"');
    a.close();
  });

  it("verifies the code, rotates the session and honors next", async () => {
    const { a, calls } = makeTwoFactor();
    const before = a.jar.get("da_session");
    const { csrf: firstCsrf, res } = await startLogin(a, "/admin/articles/?p=2");
    expect(res.status).toBe(303);
    const pendingSession = a.jar.get("da_session");
    expect(pendingSession).not.toBe(before);

    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    expect(csrf).not.toBe(firstCsrf);

    const oldToken = await a.fetch("/admin/login/2fa/", form({ _csrf: firstCsrf, code: "123456" }));
    expect(oldToken.status).toBe(403);
    expect(calls).toEqual([]);

    const done = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toBe("/admin/articles/?p=2");
    expect(a.jar.get("da_session")).not.toBe(pendingSession);
    expect(calls).toEqual([{ user: ADMIN, code: "123456" }]);

    expect((await a.fetch("/admin/articles/?p=2")).status).toBe(200);
    a.close();
  });

  it("trims the submitted code before passing it to verify", async () => {
    const { a, calls } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    const res = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: " 123456 " }));
    expect(res.status).toBe(303);
    expect(calls).toEqual([{ user: ADMIN, code: "123456" }]);
    a.close();
  });

  it("redirects a malicious next target to the dashboard after success", async () => {
    const { a } = makeTwoFactor();
    await startLogin(a, "https://evil.example/");
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    const res = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/");
    a.close();
  });

  it("rejects a wrong code with 400 and never redraws it", async () => {
    const { a, calls } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    const res = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "654321" }));
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("Please enter a correct authentication code.");
    expect(html).not.toContain("654321");
    expect(html).not.toContain('name="password"');
    expect(calls).toEqual([{ user: ADMIN, code: "654321" }]);

    const ok = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(ok.status).toBe(303);
    expect((await a.fetch("/admin/")).status).toBe(200);
    a.close();
  });

  it("does not call verify for an empty or oversized code", async () => {
    const { a, calls } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());

    const empty = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "   " }));
    expect(empty.status).toBe(400);
    await empty.text();
    expect(calls).toEqual([]);

    const huge = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "1".repeat(129) }));
    expect(huge.status).toBe(400);
    await huge.text();
    expect(calls).toEqual([]);

    const ok = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(ok.status).toBe(303);
    a.close();
  });

  it("requires the CSRF token on the second step", async () => {
    const { a, calls } = makeTwoFactor();
    await startLogin(a);
    const res = await a.fetch("/admin/login/2fa/", form({ code: "123456" }));
    expect(res.status).toBe(403);
    expect(calls).toEqual([]);
    expect((await a.fetch("/admin/login/2fa/")).status).toBe(200);
    a.close();
  });

  it("redirects to the password step when there is no pending login", async () => {
    const { a, calls } = makeTwoFactor();
    const get = await a.fetch("/admin/login/2fa/");
    expect(get.status).toBe(303);
    expect(get.headers.get("location")).toBe("/admin/login/");

    const csrf = csrfOf(await (await a.fetch("/admin/login/")).text());
    const post = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(post.status).toBe(303);
    expect(post.headers.get("location")).toBe("/admin/login/");
    expect(calls).toEqual([]);
    a.close();
  });

  it("sends an already signed-in user to the dashboard", async () => {
    const { a } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    const res = await a.fetch("/admin/login/2fa/");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/");
    a.close();
  });

  it("skips the second factor when required returns false", async () => {
    const seen: AdminUser[] = [];
    const { a, calls } = makeTwoFactor({
      required: (user) => {
        seen.push(user);
        return false;
      },
    });
    const { res } = await startLogin(a);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/");
    expect(seen).toEqual([ADMIN]);
    expect(calls).toEqual([]);
    expect((await a.fetch("/admin/")).status).toBe(200);
    a.close();
  });

  it("expires a pending login after five minutes", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-17T00:00:00Z"));
      const { a, calls } = makeTwoFactor();
      await startLogin(a);
      const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());

      vi.advanceTimersByTime(300_000);
      const res = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("/admin/login/");
      expect(calls).toEqual([]);

      const login = await (await a.fetch("/admin/login/")).text();
      expect(login).toContain("Your authentication session has expired.");
      expect((await a.fetch("/admin/login/2fa/")).status).toBe(303);
      a.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("expires a pending login on GET and clears it", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-17T00:00:00Z"));
      const { a } = makeTwoFactor();
      await startLogin(a);
      vi.advanceTimersByTime(300_000);
      const res = await a.fetch("/admin/login/2fa/");
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("/admin/login/");
      const login = await (await a.fetch("/admin/login/")).text();
      expect(login).toContain("Your authentication session has expired.");
      expect((await a.fetch("/admin/login/2fa/")).status).toBe(303);
      a.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("discards the pending login after too many wrong codes", async () => {
    const { a, calls } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    const wrong = form({ _csrf: csrf, code: "654321" });

    for (let i = 0; i < 4; i++) {
      const res = await a.fetch("/admin/login/2fa/", wrong);
      expect(res.status).toBe(400);
      await res.text();
    }
    const last = await a.fetch("/admin/login/2fa/", wrong);
    expect(last.status).toBe(303);
    expect(last.headers.get("location")).toBe("/admin/login/");
    expect(calls).toHaveLength(5);

    const login = await (await a.fetch("/admin/login/")).text();
    expect(login).toContain("Too many incorrect codes. Please log in again.");
    expect((await a.fetch("/admin/login/2fa/")).status).toBe(303);
    a.close();
  });

  it("keeps the pending login across a language switch", async () => {
    const { a } = makeTwoFactor();
    await startLogin(a);
    const csrf = csrfOf(await (await a.fetch("/admin/login/2fa/")).text());
    const switched = await a.fetch(
      "/admin/_lang/",
      form({ _csrf: csrf, lang: "ja", next: "/admin/login/2fa/" }),
    );
    expect(switched.status).toBe(303);
    expect(switched.headers.get("location")).toBe("/admin/login/2fa/");

    const page = await (await a.fetch("/admin/login/2fa/")).text();
    expect(page).toContain("2要素認証");
    expect(page).toContain('name="code"');
    const done = await a.fetch("/admin/login/2fa/", form({ _csrf: csrf, code: "123456" }));
    expect(done.status).toBe(303);
    a.close();
  });

  it("has no 2FA route in external auth mode", async () => {
    const a = makeAdmin({ auth: { getUser: async () => ADMIN } });
    expect((await a.fetch("/admin/login/2fa/")).status).toBe(404);
    a.close();
  });
});
