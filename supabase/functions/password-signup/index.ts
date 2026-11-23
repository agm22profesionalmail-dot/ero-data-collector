import { serviceKey } from "../_shared/keys.ts";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_ROLE_KEY = serviceKey();
const TURNSTILE_SECRET = Deno.env.get("TURNSTILE_SECRET") ?? "";
const EMAIL_DOMAIN = "users.odc.invalid";

const SITE_ORIGIN = "https://eroplayerdata.pages.dev";
// Origen extra solo para pruebas locales; en producción no debe existir
const EXTRA_ORIGIN = Deno.env.get("EXTRA_ALLOWED_ORIGIN") ?? "";
const ALLOWED_ORIGINS = [SITE_ORIGIN, EXTRA_ORIGIN].filter(Boolean);

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 72;
const RESERVED = new Set([
  "admin", "administrator", "root", "support", "moderator", "mod", "staff", "system",
  "zerosplat", "zero", "ero", "eros", "odc", "discord", "twitter", "splatoon", "nintendo",
]);

type ErrCode = "bad_request" | "captcha_failed" | "user_exists" | "weak_password" | "not_configured" | "server";

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : SITE_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

const reply = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(req) },
  });

const fail = (req: Request, error: ErrCode, status = 400) => reply(req, status, { error });

// Turnstile da un token de un solo uso; el hostname evita tokens de otros sitios
async function captchaOk(req: Request, token: string): Promise<boolean> {
  const form = new URLSearchParams({ secret: TURNSTILE_SECRET, response: token });
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const data = await res.json();
    const hosts = ALLOWED_ORIGINS.map((o) => new URL(o).hostname);
    return data?.success === true && hosts.includes(String(data.hostname ?? ""));
  } catch (err) {
    console.error("siteverify failed:", err instanceof Error ? err.message : String(err));
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, "bad_request", 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !TURNSTILE_SECRET) {
    console.error("password-signup not configured");
    return fail(req, "not_configured", 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail(req, "bad_request");
  }

  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const captchaToken = typeof body.captchaToken === "string" ? body.captchaToken : "";

  if (!USERNAME_RE.test(username)) return fail(req, "bad_request");
  if (RESERVED.has(username)) return fail(req, "user_exists", 409);
  if (password.length < PASSWORD_MIN || new TextEncoder().encode(password).length > PASSWORD_MAX) {
    return fail(req, "bad_request");
  }
  if (!captchaToken || captchaToken.length > 2048) return fail(req, "captcha_failed");
  if (!(await captchaOk(req, captchaToken))) return fail(req, "captcha_failed");

  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: `${username}@${EMAIL_DOMAIN}`,
      password,
      email_confirm: true,
      user_metadata: { username },
      // El trigger de auth.users solo admite altas por email con esta marca; el registro público no puede ponerla
      app_metadata: { odc_server: true },
    }),
  });

  if (res.ok) return reply(req, 200, { ok: true });

  const data = await res.json().catch(() => ({}));
  if (res.status === 422 && (data?.error_code === "email_exists" || data?.error_code === "user_already_exists")) {
    return fail(req, "user_exists", 409);
  }
  if (data?.error_code === "weak_password") return fail(req, "weak_password");
  console.error("createUser failed:", res.status, String(data?.error_code ?? ""));
  return fail(req, "server", 502);
});
