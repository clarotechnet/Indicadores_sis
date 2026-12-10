create schema if not exists indicadores_access_private;
revoke all on schema indicadores_access_private from public, anon, authenticated;
grant usage on schema indicadores_access_private to authenticated;

create function indicadores_access_private.reenviar_solicitacao_tecnico(p_login_tecnico text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_login text := upper(btrim(coalesce(p_login_tecnico, '')));
  v_email text;
  v_nome text;
begin
  if v_user_id is null or exists (select 1 from public.profiles p where p.id = v_user_id) then
    raise exception 'Esta conta nao pode reenviar uma solicitacao.' using errcode = '42501';
  end if;
  if length(v_login) not between 1 and 100 or v_login ~ '[[:space:]]' then
    raise exception 'Informe um login tecnico valido.' using errcode = '22023';
  end if;

  select nullif(btrim(u.email), ''),
         coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), split_part(u.email, '@', 1))
  into v_email, v_nome
  from auth.users u
  where u.id = v_user_id;

  if v_email is null then
    raise exception 'Conta de acesso nao encontrada.' using errcode = '42501';
  end if;

  insert into public.solicitacoes_acesso as s (
    user_id, nome, email, role_solicitado, login_tecnico, status
  ) values (v_user_id, v_nome, v_email, 'tecnico', v_login, 'pendente')
  on conflict (user_id) do update
  set nome = excluded.nome,
      email = excluded.email,
      role_solicitado = excluded.role_solicitado,
      login_tecnico = excluded.login_tecnico,
      status = excluded.status,
      created_at = now()
  where s.status = 'rejeitado'
    or (
      s.status = 'pendente'
      and s.role_solicitado in ('user', 'tecnico')
      and coalesce(s.login_tecnico, '') !~ '[^[:space:]]'
    );

  if not found then
    raise exception 'Ja existe uma solicitacao que nao pode ser reenviada.' using errcode = '55000';
  end if;
  return true;
end;
$$;

revoke all on function indicadores_access_private.reenviar_solicitacao_tecnico(text) from public, anon, authenticated;
grant execute on function indicadores_access_private.reenviar_solicitacao_tecnico(text) to authenticated;

create function public.reenviar_solicitacao_tecnico(p_login_tecnico text)
returns boolean
language sql security invoker set search_path = ''
as $$
  select indicadores_access_private.reenviar_solicitacao_tecnico(p_login_tecnico);
$$;

revoke all on function public.reenviar_solicitacao_tecnico(text) from public, anon, authenticated;
grant execute on function public.reenviar_solicitacao_tecnico(text) to authenticated;
