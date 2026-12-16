import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { totpUri } from "../src/index.js";
import { createExampleApp } from "./app.js";
import { hostGuard } from "./host-guard.js";

const DEFAULT_PASSWORD = "admin";
const secret = process.env.ADMIN_SECRET ?? randomBytes(32).toString("hex");
const adminPassword = process.env.ADMIN_PASSWORD ?? DEFAULT_PASSWORD;
const totpSecret = process.env.ADMIN_TOTP_SECRET || undefined;
const port = Number(process.env.PORT ?? 3000);
// 既定はループバック: デモは既定パスワードを積んでいる (decision 038)。`??` ではなく `||` にして
// `HOST=""` でも既定に落とす。空の hostname は全インターフェース待ち受けになってしまう。
const hostname = process.env.HOST || "127.0.0.1";

if (process.env.ADMIN_PASSWORD === undefined) {
  console.warn(
    `Warning: ADMIN_PASSWORD is not set; using the default password "${DEFAULT_PASSWORD}".`,
  );
}
if (process.env.ADMIN_SECRET === undefined) {
  console.warn("Note: ADMIN_SECRET is not set; sessions will not survive a restart.");
}

const { app } = await createExampleApp({
  secret,
  adminPassword,
  ...(totpSecret === undefined ? {} : { totpSecret }),
});
const root = new Hono();
root.use("*", hostGuard(hostname, port));
root.route("/", app);
serve({ fetch: root.fetch, port, hostname }, () => {
  const host = hostname.includes(":") ? `[${hostname}]` : hostname;
  console.log(`auto-drizzle-admin demo: http://${host}:${port}/admin/`);
  console.log("Log in as admin (password from ADMIN_PASSWORD, default: admin).");
  if (totpSecret !== undefined) {
    console.log("Two-factor authentication is enabled. Add this URI to your authenticator app:");
    console.log(
      totpUri({ secret: totpSecret, accountName: "admin", issuer: "auto-drizzle-admin demo" }),
    );
  }
});
