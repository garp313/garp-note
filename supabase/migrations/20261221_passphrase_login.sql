-- Login só com palavra-chave (sem 2FA): o acesso passa a depender de
-- estar logado (senha) e constar em allowed_users.
create or replace function public.is_allowed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null
     and exists (select 1 from public.allowed_users a where a.user_id = auth.uid());
$$;
