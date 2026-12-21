-- Palavra-chave do dono definida com código de configuração de uso único
-- (o código é gerado fora do app; só o hash SHA-256 fica no banco).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.setup_codes (
  code_hash text primary key,
  expires_at timestamptz not null,
  attempts_left integer not null default 5
);

create or replace function public.set_owner_passphrase(p_code text, p_pass text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_hash text := encode(extensions.digest(coalesce(p_code, ''), 'sha256'), 'hex');
        v_owner uuid;
begin
  delete from private.setup_codes where expires_at < now() or attempts_left <= 0;
  if not exists (select 1 from private.setup_codes where code_hash = v_hash) then
    update private.setup_codes set attempts_left = attempts_left - 1 where true;
    return false;
  end if;
  if length(coalesce(p_pass, '')) < 6 then
    raise exception 'passphrase_too_short' using errcode = '22023';
  end if;
  select user_id into v_owner from public.allowed_users order by created_at limit 1;
  update auth.users
     set encrypted_password = extensions.crypt(p_pass, extensions.gen_salt('bf', 10)),
         updated_at = now()
   where id = v_owner;
  delete from private.setup_codes where true;
  return true;
end;
$$;
revoke all on function public.set_owner_passphrase(text, text) from public;
grant execute on function public.set_owner_passphrase(text, text) to anon, authenticated;
