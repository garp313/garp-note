-- Histórico: no máximo 1 versão a cada 30 min, mantendo as 15 mais recentes
-- (o caderno passa de ~5 MB com as notas da faculdade; limite do plano gratuito é 500 MB).
create or replace function public.note_state_keep_history()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.note_state_history h
    where h.user_id = old.user_id and h.saved_at > now() - interval '30 minutes'
  ) then
    insert into public.note_state_history(user_id, data, version) values (old.user_id, old.data, old.version);
    delete from public.note_state_history
    where user_id = old.user_id
      and id not in (select id from public.note_state_history where user_id = old.user_id order by id desc limit 15);
  end if;
  return new;
end;
$$;
