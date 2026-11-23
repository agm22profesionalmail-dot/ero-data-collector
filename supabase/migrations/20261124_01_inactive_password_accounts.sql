-- Cuentas con usuario y contraseña, sin Discord ni X, con mucho tiempo sin actividad.
-- Solo lista candidatas; el borrado lo hace un proceso aparte con la clave de servicio.

create or replace function public.inactive_password_accounts(p_days int default 180)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_days is null or p_days < 30 then
    raise exception 'p_days must be at least 30';
  end if;

  return query
  select u.id
    from auth.users u
   where u.email like '%@users.odc.invalid'
     and exists (select 1 from auth.identities i
                  where i.user_id = u.id and i.provider = 'email')
     and not exists (select 1 from auth.identities i
                      where i.user_id = u.id
                        and i.provider in ('discord', 'x', 'twitter'))
     and greatest(
           u.created_at,
           u.last_sign_in_at,
           (select max(s.refreshed_at) from auth.sessions s where s.user_id = u.id),
           (select max(p.updated_at) from public.players p where p.user_id = u.id)
         ) < now() - make_interval(days => p_days);
end;
$$;

revoke execute on function public.inactive_password_accounts(int) from public, anon, authenticated;
grant execute on function public.inactive_password_accounts(int) to service_role;
