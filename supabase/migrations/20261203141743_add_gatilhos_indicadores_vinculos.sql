create table public.gatilhos_indicadores_vinculos (
  id_externo text primary key check (id_externo ~ '^[0-9]{1,20}$'),
  titular text not null check (length(btrim(titular)) between 1 and 200),
  login_tecnico text check (login_tecnico ~ '^[A-Z]{1,4}[0-9]{1,18}$'),
  cidade text check (cidade in ('NATAL/PARNAMIRIM', 'FORTALEZA', U&'MOSSOR\00D3', 'RECIFE')),
  supervisor text check (length(supervisor) <= 160),
  cadastro_nome text,
  atualizado_em timestamptz not null default now()
);

create index gatilhos_indicadores_vinculos_login_idx
  on public.gatilhos_indicadores_vinculos (login_tecnico);

alter table public.gatilhos_indicadores_vinculos enable row level security;
revoke all on public.gatilhos_indicadores_vinculos from public, anon, authenticated;
grant select, insert, update on public.gatilhos_indicadores_vinculos to authenticated;

create policy gatilhos_vinculos_admin
  on public.gatilhos_indicadores_vinculos
  for all to authenticated
  using ((select public.current_profile_role()) = 'admin')
  with check ((select public.current_profile_role()) = 'admin');


create policy gatilhos_vinculos_proprio_tecnico
  on public.gatilhos_indicadores_vinculos
  for select to authenticated
  using (
    (select public.current_profile_role()) = 'tecnico'
    and login_tecnico = (select public.current_profile_login_tecnico())
    and cadastro_nome is not null
    and exists (
      select 1
      from public.profiles p
      cross join lateral (
        select
          min(t.cidade) as cidade,
          min(upper(btrim(regexp_replace(t.nome, '[[:space:]]+', ' ', 'g')))) as nome
        from public.dados_tecnicos t
        where upper(t.login) = (select public.current_profile_login_tecnico())
          and t.ativo is true
          and (nullif(btrim(p.cidade_permitida), '') is null or t.cidade = p.cidade_permitida)
        having count(*) = 1
      ) cadastro
      where p.id = (select auth.uid())
        and cadastro.cidade = gatilhos_indicadores_vinculos.cidade
        and cadastro.nome = gatilhos_indicadores_vinculos.cadastro_nome
    )
  );

create function public.import_indicadores_gatilhos_vinculos(p_rows jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if public.current_profile_role() is distinct from 'admin' then
    raise exception 'Apenas administradores podem importar os vinculos.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Envie uma lista de vinculos.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'Envie de 1 a 1000 vinculos por arquivo.' using errcode = '22023';
  end if;

  with importados as (
    insert into public.gatilhos_indicadores_vinculos (
      id_externo, titular, login_tecnico, cidade, supervisor, cadastro_nome
    )
    select btrim(r.id_externo), btrim(r.titular), n.login, r.cidade,
      coalesce(nullif(btrim(r.supervisor), ''), cadastro.supervisor), cadastro.nome
    from jsonb_to_recordset(p_rows) as r (
      id_externo text, titular text, login_tecnico text, cidade text, supervisor text
    )
    cross join lateral (select nullif(upper(btrim(r.login_tecnico)), '') as login) n
    left join lateral (
      select
        nullif(min(upper(btrim(regexp_replace(t.nome, '[[:space:]]+', ' ', 'g')))), '') as nome,
        nullif(btrim(min(t.supervisor)), '') as supervisor
      from public.dados_tecnicos t
      where upper(t.login) = n.login and t.cidade = r.cidade and t.ativo is true
      having count(*) = 1
    ) cadastro on true
    on conflict (id_externo) do update set
      titular = excluded.titular,
      login_tecnico = excluded.login_tecnico,
      cidade = excluded.cidade,
      supervisor = excluded.supervisor,
      cadastro_nome = excluded.cadastro_nome,
      atualizado_em = now()
    where excluded.cadastro_nome is not null
      or gatilhos_indicadores_vinculos.cadastro_nome is null
    returning cadastro_nome
  )
  select jsonb_build_object(
    'salvos', count(*),
    'cadastros_localizados', count(cadastro_nome),
    'pendentes', count(*) - count(cadastro_nome),
    'preservados', jsonb_array_length(p_rows) - count(*)
  )
  into v_result from importados;
  return v_result;
end;
$$;

revoke all on function public.import_indicadores_gatilhos_vinculos(jsonb) from public, anon, authenticated;
grant execute on function public.import_indicadores_gatilhos_vinculos(jsonb) to authenticated;
