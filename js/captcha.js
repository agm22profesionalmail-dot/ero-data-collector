import { CAPTCHA_SITE_KEY } from "./config.js";
let loading = null;
function loadTurnstile() {
  if (window.turnstile)
    return Promise.resolve(window.turnstile);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => {
      loading = null;
      reject(new Error("captcha_load"));
    };
    document.head.append(s);
  });
  return loading;
}
export async function mountCaptcha(container, onToken) {
  if (!CAPTCHA_SITE_KEY)
    return { reset() {
    }, remove() {
    } };
  const ts = await loadTurnstile();
  const id = ts.render(container, {
    sitekey: CAPTCHA_SITE_KEY,
    callback: onToken,
    "expired-callback": () => onToken(""),
    "error-callback": () => onToken("")
  });
  return {
    reset() {
      onToken("");
      ts.reset(id);
    },
    remove() {
      ts.remove(id);
    }
  };
}
