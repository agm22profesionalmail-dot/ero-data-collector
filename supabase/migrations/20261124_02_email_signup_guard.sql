-- Las altas por email solo valen para cuentas de usuario y contraseña (usuario@users.odc.invalid)
-- y solo las crea el servidor, que las marca en app_metadata y las confirma; el registro público de Supabase
-- queda cerrado. Esas cuentas no pueden cambiar su email, y nadie puede ponerse un email que no sea suyo:
-- solo se admite el de una cuenta de Discord o X vinculada. Sin esto, alguien podría poner el email
-- de otra persona y quedarse con su cuenta cuando esa persona entre por Discord o X con el mismo email.

create or replace function public.guard_email_signups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pat constant text := '^[a-z0-9_]{3,20}@users\.odc\.invalid$';
begin
  if tg_op = 'INSERT' then
    if coalesce(new.raw_app_meta_data ->> 'provider', '') = 'email' then
      if coalesce(new.email, '') !~ pat then
        raise exception 'email signups are limited to username accounts';
      end if;
    elsif coalesce(new.email, '') ~ pat then
      raise exception 'username emails are reserved for username accounts';
    end if;
    return new;
  end if;

  if new.email is not distinct from old.email then
    return new;
  end if;

  if coalesce(old.email, '') ~ pat then
    raise exception 'username accounts cannot change their email';
  end if;

  if coalesce(new.email, '') ~ pat then
    raise exception 'the email cannot become a username email';
  end if;

  if new.email is not null and not exists (
    select 1
      from auth.identities i
     where i.user_id = new.id
       and i.provider in ('discord', 'x', 'twitter')
       and lower(i.identity_data ->> 'email') = lower(new.email)
  ) then
    raise exception 'the email must match a linked social account';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_email_signups on auth.users;
create trigger guard_email_signups
  before insert or update of email on auth.users
  for each row execute function public.guard_email_signups();

-- El servicio de autenticación inserta la fila y le pone la marca y la confirmación después, en la misma
-- transacción: por eso se comprueba al terminarla y no al insertar.
create or replace function public.guard_email_commit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u record;
begin
  select u2.email_confirmed_at, u2.raw_app_meta_data
    into u
    from auth.users u2
   where u2.id = new.id;

  if found
     and coalesce(u.raw_app_meta_data ->> 'provider', '') = 'email'
     and (u.email_confirmed_at is null
          or coalesce(u.raw_app_meta_data ->> 'odc_server', '') <> 'true') then
    raise exception 'email accounts can only be created by the server';
  end if;

  return null;
end;
$$;

drop trigger if exists guard_email_commit on auth.users;
create constraint trigger guard_email_commit
  after insert on auth.users
  deferrable initially deferred
  for each row execute function public.guard_email_commit();
