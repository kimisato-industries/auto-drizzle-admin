const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export interface TotpOptions {
  now?: number;
  digits?: number;
  period?: number;
  window?: number;
}

export interface TotpUriOptions {
  secret: string;
  accountName: string;
  issuer?: string;
  digits?: number;
  period?: number;
}

function fail(message: string): never {
  throw new Error(`auto-drizzle-admin: ${message}`);
}

function checkDigits(digits: number): number {
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) {
    fail("totp digits must be an integer from 6 to 8");
  }
  return digits;
}

function checkPeriod(period: number): number {
  if (!Number.isInteger(period) || period <= 0) {
    fail("totp period must be a positive integer");
  }
  return period;
}

function resolveTotpOptions(opts: TotpOptions) {
  const digits = checkDigits(opts.digits ?? 6);
  const period = checkPeriod(opts.period ?? 30);
  const window = opts.window ?? 1;
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(window) || window < 0) {
    fail("totp window must be a non-negative integer");
  }
  if (!Number.isFinite(now) || now < 0) {
    fail("totp now must be a non-negative finite number");
  }
  return { now, digits, period, window };
}

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
      value &= (1 << bits) - 1;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(secret: string): Uint8Array<ArrayBuffer> | null {
  const normalized = secret.toUpperCase().replace(/[\s=]/g, "");
  if (normalized.length === 0) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of normalized) {
    const index = BASE32_ALPHABET.indexOf(ch);
    if (index < 0) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  if (bits >= 5 || value !== 0) return null;
  return new Uint8Array(bytes);
}

function counterBytes(counter: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(8);
  let n = counter;
  for (let i = 7; i >= 0; i--) {
    out[i] = n % 256;
    n = Math.floor(n / 256);
  }
  return out;
}

async function importHmacKey(secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
}

async function codeAt(key: CryptoKey, counter: number, digits: number): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBytes(counter)));
  const offset = (digest[19] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

function equalCode(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

export async function generateTotpCode(secret: string, opts: TotpOptions = {}): Promise<string> {
  const { now, digits, period } = resolveTotpOptions(opts);
  const bytes = base32Decode(secret);
  if (bytes === null) fail("invalid TOTP secret");
  const key = await importHmacKey(bytes);
  return codeAt(key, Math.floor(now / period), digits);
}

export async function verifyTotp(
  secret: string,
  code: string,
  opts: TotpOptions = {},
): Promise<number | null> {
  const { now, digits, period, window } = resolveTotpOptions(opts);
  const bytes = base32Decode(secret);
  if (bytes === null) return null;
  const candidate = code.trim();
  if (candidate.length !== digits || !/^\d+$/.test(candidate)) return null;
  const key = await importHmacKey(bytes);
  const current = Math.floor(now / period);
  for (let delta = -window; delta <= window; delta++) {
    const counter = current + delta;
    if (counter < 0) continue;
    const expected = await codeAt(key, counter, digits);
    if (equalCode(candidate, expected)) return counter;
  }
  return null;
}

export function totpUri(opts: TotpUriOptions): string {
  const digits = checkDigits(opts.digits ?? 6);
  const period = checkPeriod(opts.period ?? 30);
  const bytes = base32Decode(opts.secret);
  if (bytes === null) fail("invalid TOTP secret");
  if (opts.accountName === "") fail("totp accountName must be non-empty");
  const issuer = opts.issuer === "" ? undefined : opts.issuer;
  const label =
    issuer === undefined
      ? encodeURIComponent(opts.accountName)
      : `${encodeURIComponent(issuer)}:${encodeURIComponent(opts.accountName)}`;
  const params = [`secret=${encodeURIComponent(base32Encode(bytes))}`];
  if (issuer !== undefined) params.push(`issuer=${encodeURIComponent(issuer)}`);
  params.push("algorithm=SHA1", `digits=${digits}`, `period=${period}`);
  return `otpauth://totp/${label}?${params.join("&")}`;
}
