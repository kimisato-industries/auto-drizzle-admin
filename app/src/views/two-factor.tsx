import { Layout, type PageChrome } from "./layout.js";

export interface TwoFactorPageProps {
  error?: string;
}

export function TwoFactorPage(props: PageChrome & TwoFactorPageProps) {
  const { t, prefix, csrfToken, error } = props;
  return (
    <Layout {...props}>
      <h1>{props.title}</h1>
      <p>{t.twoFactorPrompt}</p>
      <form id="two-factor-form" method="post" action={`${prefix}/login/2fa/`}>
        <input type="hidden" name="_csrf" value={csrfToken} />
        {error === undefined ? null : <p class="errornote">{error}</p>}
        <div class="form-row">
          <label for="id_code">{t.twoFactorCode}</label>
          <input
            type="text"
            id="id_code"
            name="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            required
          />
        </div>
        <div class="submit-row">
          <button type="submit">{t.verify}</button>
        </div>
      </form>
    </Layout>
  );
}
