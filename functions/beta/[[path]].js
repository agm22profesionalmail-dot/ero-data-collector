const COOKIE = "odc_beta";
const TTL = 3600;
const PROGRAMS = ["raiders"];

const TYPES = {
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  woff2: "font/woff2",
};

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

async function sign(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function readCookie(request) {
  const raw = request.headers.get("Cookie") || "";
  const hit = raw.split(";").map((s) => s.trim()).find((s) => s.startsWith(COOKIE + "="));
  return hit ? hit.slice(COOKIE.length + 1) : "";
}

async function validCookie(request, env) {
  const [exp, mac] = readCookie(request).split(".");
  if (!exp || !mac || Number(exp) < Date.now() / 1000) return false;
  const good = await sign(env.BETA_COOKIE_SECRET, exp);
  return good.length === mac.length && good === mac;
}

// Pregunta a Supabase con el token de la persona: la lista de betatesters nunca sale del servidor
async function isBeta(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_beta_tester`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ p_program: "raiders" }),
  });
  return r.ok && (await r.json()) === true;
}

async function openSession(request, env) {
  if (!(await isBeta(request, env))) return notFound();
  const exp = String(Math.floor(Date.now() / 1000) + TTL);
  const value = `${exp}.${await sign(env.BETA_COOKIE_SECRET, exp)}`;
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Set-Cookie": `${COOKIE}=${value}; Max-Age=${TTL}; Path=/beta; HttpOnly; Secure; SameSite=Strict`,
    },
  });
}

async function serve(request, env, parts) {
  if (!(await validCookie(request, env))) return notFound();
  if (!parts.length || !PROGRAMS.includes(parts[0]) || parts.some((p) => !p || p === "." || p === "..")) return notFound();
  const key = parts.join("/");
  const object = await env.BETA_BUCKET.get(key);
  if (!object) return notFound();
  const ext = key.split(".").pop().toLowerCase();
  return new Response(object.body, {
    headers: {
      "Content-Type": TYPES[ext] || "application/octet-stream",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function onRequest({ request, env, params }) {
  if (!env.BETA_BUCKET || !env.BETA_COOKIE_SECRET || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return notFound();
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  if (request.method === "POST" && parts.join("/") === "session") return openSession(request, env);
  if (request.method !== "GET") return notFound();
  return serve(request, env, parts);
}
