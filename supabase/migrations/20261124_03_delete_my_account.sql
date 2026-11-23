-- Permite a una cuenta de usuario y contraseña borrarse a sí misma.
-- Las fichas caen en cascada; los banners y renders los limpia el proceso de purga de huérfanos.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  delete from auth.users u
   where u.id = v_uid
     and u.email like '%@users.odc.invalid';

  if not found then
    raise exception 'only username accounts can be deleted here';
  end if;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
