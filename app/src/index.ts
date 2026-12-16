// package.json の version と一致させる (test/version.test.ts が検査する)。
export const VERSION = "0.1.0";

export { createAdmin } from "./admin.js";
export {
  generateTotpCode,
  generateTotpSecret,
  type TotpOptions,
  type TotpUriOptions,
  totpUri,
  verifyTotp,
} from "./totp.js";
export type {
  Admin,
  AdminAction,
  AdminConfig,
  AdminUser,
  AuthConfig,
  ColumnKey,
  HookCtx,
  ModelAdminOptions,
  Row,
  SecondFactorConfig,
  WidgetType,
} from "./types.js";
