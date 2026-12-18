import type { Child } from "hono/jsx";
import { LOCALE_NAMES, LOCALES, type Locale, type Messages } from "../messages.js";
import type { FlashMessage } from "../request/flash.js";
import { ADMIN_CSS_VERSION } from "../static/admin-css.js";
import type { AdminUser } from "../types.js";
import { FLASH_ICONS, Icon } from "./icons.js";

export interface NavItem {
  label: string;
  href: string;
  current: boolean;
}

export interface PageChrome {
  locale: Locale;
  t: Messages;
  siteTitle: string;
  prefix: string;
  title: string;
  user: AdminUser | null;
  /** 組み込みログインで、ログイン済みのときだけ true。 */
  showLogout: boolean;
  csrfToken: string;
  /** このページの生のパス+クエリ。切替フォームの next。null なら切替を出さない。 */
  currentUrl: string | null;
  flash: FlashMessage[];
  /** 先頭は常に Home -> `${prefix}/`。 */
  breadcrumbs: { label: string; href?: string }[];
  /** サイドメニュー。空なら描かない (ログイン画面や最小限のエラー画面)。 */
  nav: NavItem[];
  /** 一覧のように横幅を使いたいページで true。`#content` の max-width を外す。 */
  wide?: boolean;
}

export function Layout(props: PageChrome & { children?: Child }) {
  const {
    locale,
    t,
    siteTitle,
    prefix,
    title,
    user,
    showLogout,
    csrfToken,
    currentUrl,
    flash,
    breadcrumbs,
  } = props;
  return (
    <html lang={locale}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>
          {title} | {siteTitle}
        </title>
        <link rel="stylesheet" href={`${prefix}/static/admin.css?v=${ADMIN_CSS_VERSION}`} />
      </head>
      <body>
        <header id="header">
          <a class="site-title" href={`${prefix}/`}>
            {siteTitle}
          </a>
          <div class="header-tools">
            {currentUrl === null ? null : (
              <form
                class="lang-switch"
                method="post"
                action={`${prefix}/_lang/`}
                aria-label={t.language}
              >
                <input type="hidden" name="_csrf" value={csrfToken} />
                <input type="hidden" name="next" value={currentUrl} />
                {LOCALES.map((l, i) => (
                  <>
                    {i > 0 ? " / " : null}
                    <button
                      type="submit"
                      name="lang"
                      value={l}
                      lang={l}
                      aria-current={l === locale ? "true" : undefined}
                    >
                      {LOCALE_NAMES[l]}
                    </button>
                  </>
                ))}
              </form>
            )}
            {user ? (
              <div class="user-tools">
                <span class="user-name">{user.name}</span>
                {showLogout ? (
                  <form method="post" action={`${prefix}/logout/`}>
                    <input type="hidden" name="_csrf" value={csrfToken} />
                    <button type="submit">
                      <Icon name="logout" />
                      {t.logout}
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>
        <nav class="breadcrumbs">
          {breadcrumbs.map((item, i) => (
            <>
              {i > 0 ? " › " : null}
              {item.href === undefined ? (
                <span>{item.label}</span>
              ) : (
                <a href={item.href}>{item.label}</a>
              )}
            </>
          ))}
        </nav>
        {flash.length > 0 ? (
          <ul class="messagelist">
            {flash.map((m) => (
              <li class={m.level}>
                <Icon name={FLASH_ICONS[m.level]} />
                {m.text}
              </li>
            ))}
          </ul>
        ) : null}
        <div class="admin-layout">
          {props.nav.length > 0 ? (
            <nav id="sidebar" aria-label={t.navigation}>
              <ul>
                {props.nav.map((item) => (
                  <li class={item.current ? "current" : undefined}>
                    <a href={item.href} aria-current={item.current ? "page" : undefined}>
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <main id="content" class={props.wide ? "wide" : undefined}>
            {props.children}
          </main>
        </div>
      </body>
    </html>
  );
}
