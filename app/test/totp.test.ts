import { describe, expect, it } from "vitest";
import { generateTotpCode, generateTotpSecret, totpUri, verifyTotp } from "../src/totp.js";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const SECRET = "JBSWY3DPEHPK3PXP";

describe("generateTotpSecret", () => {
  it("returns 20 random bytes as unpadded uppercase base32", () => {
    const a = generateTotpSecret();
    const b = generateTotpSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(b).toMatch(/^[A-Z2-7]{32}$/);
    expect(a).not.toBe(b);
  });
});

describe("generateTotpCode", () => {
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("matches the RFC 6238 SHA-1 vector at %i", async (now, expected) => {
    expect(await generateTotpCode(RFC_SECRET, { now, digits: 8 })).toBe(expected);
  });

  it("defaults to 6 digits and a 30 second period", async () => {
    expect(await generateTotpCode(RFC_SECRET, { now: 59 })).toBe("287082");
    expect(await generateTotpCode(RFC_SECRET, { now: 59 })).toBe("287082");
    expect(await generateTotpCode(RFC_SECRET, { now: 89 })).not.toBe("287082");
  });

  it("accepts lowercase and spaced secrets", async () => {
    const spaced = "gezd gnbv gy3t qojq gezd gnbv gy3t qojq";
    expect(await generateTotpCode(spaced, { now: 59, digits: 8 })).toBe("94287082");
  });

  it("rejects an invalid secret", async () => {
    await expect(generateTotpCode("not-base32!", { now: 59 })).rejects.toThrow(
      /^auto-drizzle-admin: invalid TOTP secret$/,
    );
  });

  it.each([
    ["digits", { digits: 5 }],
    ["period", { period: 0 }],
    ["window", { window: -1 }],
    ["now", { now: -1 }],
  ])("rejects invalid %s options", async (_name, opts) => {
    await expect(generateTotpCode(SECRET, opts)).rejects.toThrow(/^auto-drizzle-admin: totp /);
  });
});

describe("verifyTotp", () => {
  const now = 1_700_000_000;
  const counter = Math.floor(now / 30);

  it("accepts the current counter and reports it", async () => {
    const code = await generateTotpCode(SECRET, { now });
    expect(await verifyTotp(SECRET, code, { now })).toBe(counter);
  });

  it("accepts codes from one step before and after", async () => {
    const prev = await generateTotpCode(SECRET, { now: (counter - 1) * 30 });
    const next = await generateTotpCode(SECRET, { now: (counter + 1) * 30 });
    expect(await verifyTotp(SECRET, prev, { now })).toBe(counter - 1);
    expect(await verifyTotp(SECRET, next, { now })).toBe(counter + 1);
  });

  it("rejects codes two steps away", async () => {
    const old = await generateTotpCode(SECRET, { now: (counter - 2) * 30 });
    const future = await generateTotpCode(SECRET, { now: (counter + 2) * 30 });
    expect(await verifyTotp(SECRET, old, { now })).toBeNull();
    expect(await verifyTotp(SECRET, future, { now })).toBeNull();
  });

  it("honors window: 0", async () => {
    const prev = await generateTotpCode(SECRET, { now: (counter - 1) * 30 });
    expect(await verifyTotp(SECRET, prev, { now, window: 0 })).toBeNull();
  });

  it("trims surrounding whitespace and requires the exact digit count", async () => {
    const code = await generateTotpCode(SECRET, { now });
    expect(await verifyTotp(SECRET, ` ${code} `, { now })).toBe(counter);
    expect(await verifyTotp(SECRET, `0${code}`, { now })).toBeNull();
    expect(await verifyTotp(SECRET, `${code}0`, { now })).toBeNull();
  });

  it("rejects wrong codes, non-digits and invalid secrets", async () => {
    const code = await generateTotpCode(SECRET, { now });
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await verifyTotp(SECRET, wrong, { now })).toBeNull();
    expect(await verifyTotp(SECRET, "abcdef", { now })).toBeNull();
    expect(await verifyTotp("not-base32!", code, { now })).toBeNull();
  });

  it("verifies codes generated from a fresh secret", async () => {
    const secret = generateTotpSecret();
    const code = await generateTotpCode(secret, { now });
    expect(await verifyTotp(secret, code, { now })).toBe(counter);
  });
});

describe("totpUri", () => {
  it("builds an otpauth URI with issuer and parameters", () => {
    expect(
      totpUri({
        secret: "jbswy3dpehpk3pxp",
        accountName: "alice@example.com",
        issuer: "Example App",
      }),
    ).toBe(
      "otpauth://totp/Example%20App:alice%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Example%20App&algorithm=SHA1&digits=6&period=30",
    );
  });

  it("omits issuer when absent and honors custom digits and period", () => {
    expect(
      totpUri({
        secret: SECRET,
        accountName: "alice",
        digits: 8,
        period: 60,
      }),
    ).toBe(`otpauth://totp/alice?secret=${SECRET}&algorithm=SHA1&digits=8&period=60`);
  });

  it("rejects invalid secrets, empty account names and bad options", () => {
    expect(() => totpUri({ secret: "bad!", accountName: "alice" })).toThrow(
      /^auto-drizzle-admin: invalid TOTP secret$/,
    );
    expect(() => totpUri({ secret: SECRET, accountName: "" })).toThrow(
      /^auto-drizzle-admin: totp accountName must be non-empty$/,
    );
    expect(() => totpUri({ secret: SECRET, accountName: "alice", period: 0 })).toThrow(
      /^auto-drizzle-admin: totp period must be a positive integer$/,
    );
  });
});
