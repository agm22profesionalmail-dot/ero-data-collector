import { t } from "./i18n.js";
import { el, clear } from "./ui.js";
import { signUpWithPassword, signInWithPassword, USERNAME_RE, PASSWORD_MIN } from "./auth.js";
import { CAPTCHA_SITE_KEY, INACTIVE_DAYS } from "./config.js";
import { mountCaptcha } from "./captcha.js";
const PASSWORD_MAX_BYTES = 72;
export const isAccountRoute = () => new URLSearchParams(window.location.search).has("account");
export function goAccount() {
  if (isAccountRoute())
    return false;
  history.pushState(null, "", window.location.pathname + "?account");
  return true;
}
export function leaveAccount() {
  if (!isAccountRoute())
    return false;
  history.pushState(null, "", window.location.pathname);
  return true;
}
let captcha = null;
let generation = 0;
let active = null;
export function dropCaptcha() {
  generation++;
  if (captcha) {
    captcha.remove();
    captcha = null;
  }
}
function errorKey(e) {
  const code = (e?.code || "").toLowerCase();
  if (code === "invalid_credentials")
    return "pw_err_bad";
  if (code === "user_already_exists" || code === "email_exists" || code === "user_exists")
    return "pw_err_taken";
  if (code === "weak_password")
    return "pw_err_weak";
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit")
    return "pw_err_rate";
  if (code === "captcha_failed")
    return "pw_err_captcha";
  if (code === "email_provider_disabled" || code === "signup_disabled" || code === "not_configured")
    return "pw_err_off";
  console.warn("password auth:", e);
  return "pw_err_generic";
}
export function renderAccount(container, { actions }) {
  let tab = "signup";
  let carry = null;
  const instance = {
    showLogin(c) {
      if (!card.isConnected)
        return;
      carry = c;
      tab = "login";
      paint("pass");
    }
  };
  active = instance;
  const card = el("div", { class: "edc-card" });
  clear(container);
  container.append(el("div", { class: "edc-apply edc-acct" }, card));
  const paint = (focus) => {
    dropCaptcha();
    clear(card);
    const gen = generation;
    const signup = tab === "signup";
    let captchaToken = "";
    const input = (id, type, extra = {}) => el("input", { class: "edc-input", id, type, required: "required", ...extra });
    const user = input("acctUser", "text", { autocomplete: "username", autocapitalize: "none", spellcheck: "false" });
    const pass = input("acctPass", "password", { autocomplete: signup ? "new-password" : "current-password" });
    const pass2 = signup ? input("acctPass2", "password", { autocomplete: "new-password" }) : null;
    const age = signup ? el("input", { id: "acctAge", type: "checkbox", required: "required" }) : null;
    const err = el("p", { class: "edc-banner-err", role: "alert" });
    const status = el("p", { class: "edc-acct-notice", role: "status" });
    let notice = "";
    if (carry) {
      user.value = carry.username;
      notice = carry.notice;
      carry = null;
    }
    const submit = el("button", { class: "edc-btn edc-btn-primary edc-acct-submit", type: "submit" }, t(signup ? "pw_submit_signup" : "pw_submit_login"));
    const captchaBox = CAPTCHA_SITE_KEY ? el("div", { class: "edc-acct-captcha" }) : null;
    const invalidField = { pw_err_user: user, pw_err_taken: user, pw_err_short: pass, pw_err_long: pass, pw_err_weak: pass, pw_err_match: pass2, pw_err_age: age };
    const fail = (key) => {
      err.textContent = t(key).replace("{n}", PASSWORD_MIN);
      invalidField[key]?.setAttribute("aria-invalid", "true");
    };
    const freshCaptchaToken = async () => {
      if (!CAPTCHA_SITE_KEY)
        return "";
      if (!card.isConnected)
        throw Object.assign(new Error("gone"), { code: "gone" });
      captcha?.reset();
      for (let i = 0; i < 60 && !captchaToken; i++)
        await new Promise((r) => setTimeout(r, 250));
      if (!captchaToken)
        throw Object.assign(new Error("captcha"), { code: "captcha_failed" });
      return captchaToken;
    };
    const tabButton = (id, key) => el("button", {
      class: "edc-btn edc-btn-sm edc-seg-btn",
      type: "button",
      "aria-pressed": String(tab === id),
      onClick: () => {
        if (submit.disabled)
          return;
        tab = id;
        paint("tab");
      }
    }, t(key));
    const field = (id, label, control, hint) => {
      if (hint)
        control.setAttribute("aria-describedby", id + "Hint");
      return [
        el("label", { class: "edc-label", for: id }, label),
        control,
        hint ? el("span", { class: "edc-fb-hint", id: id + "Hint" }, hint) : null
      ];
    };
    const onSubmit = async (ev) => {
      ev.preventDefault();
      err.textContent = "";
      status.textContent = "";
      for (const c of [user, pass, pass2, age])
        c?.removeAttribute("aria-invalid");
      const username = user.value.trim().toLowerCase();
      const password = pass.value;
      if (!USERNAME_RE.test(username))
        return fail("pw_err_user");
      if (signup) {
        if (password.length < PASSWORD_MIN)
          return fail("pw_err_short");
        if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES)
          return fail("pw_err_long");
        if (password !== pass2.value)
          return fail("pw_err_match");
        if (!age.checked)
          return fail("pw_err_age");
      }
      if (CAPTCHA_SITE_KEY && !captchaToken)
        return fail("pw_err_captcha");
      submit.disabled = true;
      let created = false;
      try {
        if (signup) {
          await signUpWithPassword(username, password, captchaToken);
          created = true;
          captchaToken = await freshCaptchaToken();
        }
        await signInWithPassword(username, password, captchaToken);
      } catch (e) {
        if (created) {
          active?.showLogin({ username, notice: t("pw_created_login") });
          return;
        }
        fail(errorKey(e));
        if (card.isConnected)
          captcha?.reset();
      } finally {
        submit.disabled = false;
      }
    };
    const form = el(
      "form",
      { class: "edc-acct-form", novalidate: "novalidate", onSubmit },
      ...field("acctUser", t("pw_user"), user, signup ? t("pw_user_hint") : null),
      ...field("acctPass", t("pw_pass"), pass, signup ? t("pw_pass_hint") : null),
      ...signup ? field("acctPass2", t("pw_pass2"), pass2) : [],
      captchaBox,
      signup && el("label", { class: "edc-acct-check", for: "acctAge" }, age, el("span", {}, t("pw_age"))),
      signup && el("ul", { class: "edc-acct-notes" }, ...[4, 1, 2, 3].map((n) => el("li", {}, t("acct_note_" + n).replace("{n}", INACTIVE_DAYS)))),
      status,
      err,
      submit
    );
    card.append(
      el("h2", { class: "edc-section-title" }, t("acct_title")),
      el("p", { class: "edc-apply-intro" }, t("acct_intro")),
      el("div", { class: "edc-seg", role: "group", "aria-label": t("acct_title") }, tabButton("signup", "pw_tab_signup"), tabButton("login", "pw_tab_login")),
      form,
      el("p", { class: "edc-acct-alt" }, t("acct_alt")),
      el("button", { class: "edc-btn-link", type: "button", onClick: actions.back }, t("apply_back_home"))
    );
    if (notice)
      setTimeout(() => {
        status.textContent = notice;
      }, 0);
    if (focus === "tab")
      card.querySelector('.edc-seg-btn[aria-pressed="true"]')?.focus();
    else if (focus === "pass")
      pass.focus();
    if (captchaBox)
      mountCaptcha(captchaBox, (tok) => {
        captchaToken = tok;
      }).then((c) => {
        if (gen !== generation)
          c.remove();
        else
          captcha = c;
      }).catch(() => {
        if (gen === generation)
          fail("pw_err_captcha_load");
      });
  };
  paint();
}
