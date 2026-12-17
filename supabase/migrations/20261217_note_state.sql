-- Usuários autorizados (preenchido manualmente com o user_id do dono)
create table if not exists public.allowed_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from anon, authenticated;

create or replace function public.is_allowed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
     and exists (select 1 from public.allowed_users a where a.user_id = auth.uid());
$$;
revoke all on function public.is_allowed() from public, anon;
grant execute on function public.is_allowed() to authenticated;

-- Estado do caderno (uma linha por usuário)
create table if not exists public.note_state (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.note_state enable row level security;
revoke all on public.note_state from anon;
grant select, insert, update on public.note_state to authenticated;

create policy note_state_select on public.note_state for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_allowed()));
create policy note_state_insert on public.note_state for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_allowed()));
create policy note_state_update on public.note_state for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_allowed()))
  with check (user_id = (select auth.uid()) and (select public.is_allowed()));

-- Histórico de versões (guarda a versão anterior a cada salvamento)
create table if not exists public.note_state_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  version integer not null,
  saved_at timestamptz not null default now()
);
create index if not exists note_state_history_user_idx on public.note_state_history(user_id, id desc);
alter table public.note_state_history enable row level security;
revoke all on public.note_state_history from anon;
grant select on public.note_state_history to authenticated;
create policy note_state_history_select on public.note_state_history for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_allowed()));

create or replace function public.note_state_keep_history()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- no máximo 1 snapshot a cada 10 minutos, mantendo os 100 mais recentes
  if not exists (
    select 1 from public.note_state_history h
    where h.user_id = old.user_id and h.saved_at > now() - interval '10 minutes'
  ) then
    insert into public.note_state_history(user_id, data, version) values (old.user_id, old.data, old.version);
    delete from public.note_state_history
    where user_id = old.user_id
      and id not in (select id from public.note_state_history where user_id = old.user_id order by id desc limit 100);
  end if;
  return new;
end;
$$;
revoke all on function public.note_state_keep_history() from public, anon, authenticated;
create trigger note_state_history_trg before update on public.note_state
  for each row execute function public.note_state_keep_history();

-- Salvamento com controle de versão (evita uma aba sobrescrever a outra)
create or replace function public.save_note_state(p_expected_version integer, p_data jsonb)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare v_new integer;
begin
  if not public.is_allowed() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_expected_version = 0 then
    insert into public.note_state(user_id, data, version) values (auth.uid(), p_data, 1)
    on conflict (user_id) do nothing
    returning version into v_new;
  else
    update public.note_state
       set data = p_data, version = version + 1, updated_at = now()
     where user_id = auth.uid() and version = p_expected_version
    returning version into v_new;
  end if;
  if v_new is null then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  return v_new;
end;
$$;
revoke all on function public.save_note_state(integer, jsonb) from public, anon;
grant execute on function public.save_note_state(integer, jsonb) to authenticated;

-- Tabelas de backup: sem acesso pela API
revoke all on public.garp_note_backup, public.garp_note_pages from anon, authenticated;

-- Salvar por cima depois de um conflito: guarda antes a versão atual no histórico
create or replace function public.force_save_note_state(p_data jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_new integer;
begin
  if auth.uid() is null or not public.is_allowed() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.note_state_history(user_id, data, version)
    select user_id, data, version from public.note_state where user_id = auth.uid();
  insert into public.note_state(user_id, data, version) values (auth.uid(), p_data, 1)
  on conflict (user_id) do update set data = excluded.data, version = public.note_state.version + 1, updated_at = now()
  returning version into v_new;
  return v_new;
end;
$$;
revoke all on function public.force_save_note_state(jsonb) from public, anon;
grant execute on function public.force_save_note_state(jsonb) to authenticated;
