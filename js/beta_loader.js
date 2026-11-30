let pending = null;

// Devuelve el modulo de la beta solo si la persona es betatester; para el resto no hace nada ni pide nada mas
export function loadBeta(supabase) {
  pending ||= start(supabase).catch(() => null);
  return pending;
}

async function start(supabase) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token)
    return null;
  const { data: ok, error } = await supabase.rpc("is_beta_tester", { p_program: "raiders" });
  if (error || ok !== true)
    return null;
  const res = await fetch("/beta/session", { method: "POST", headers: { Authorization: `Bearer ${token}` }, credentials: "same-origin" });
  if (!res.ok)
    return null;
  return import("/beta/raiders/app.js");
}
