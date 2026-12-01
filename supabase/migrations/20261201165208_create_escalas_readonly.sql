create table public.escalas_competencias (
  mes date primary key check (extract(day from mes) = 1),
  revisao integer not null default 1 check (revisao > 0),
  conteudo_hash text not null,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.profiles(id) on delete set null
);

create table public.escalas_tecnicos (
  id bigint generated always as identity primary key,
  mes date not null references public.escalas_competencias(mes) on delete cascade,
  cidade text not null,
  setor text not null,
  pessoa_chave text not null,
  nome text not null,
  login_origem text not null default '',
  login_tecnico text,
  cargo text not null default '',
  folga_fixa text not null default '',
  ciclo text,
  dias jsonb not null check (jsonb_typeof(dias) = 'object'),
  vinculo_status text not null check (vinculo_status in ('vinculado', 'sem_login', 'nao_cadastrado', 'ambiguo')),
  unique (mes, cidade, setor, pessoa_chave),
  check ((vinculo_status = 'vinculado' and nullif(login_tecnico, '') is not null) or (vinculo_status <> 'vinculado' and login_tecnico is null))
);
create index escalas_tecnicos_login_mes_idx on public.escalas_tecnicos (login_tecnico, mes);

alter table public.escalas_competencias enable row level security;
alter table public.escalas_tecnicos enable row level security;
revoke all on public.escalas_competencias, public.escalas_tecnicos from public, anon, authenticated;
grant select on public.escalas_competencias, public.escalas_tecnicos to authenticated;
grant select, insert, update, delete on public.escalas_competencias, public.escalas_tecnicos to service_role;
grant usage, select on sequence public.escalas_tecnicos_id_seq to service_role;

create policy escalas_competencias_read on public.escalas_competencias for select to authenticated
  using ((select public.current_profile_role()) in ('admin', 'tecnico'));

create policy escalas_tecnicos_read on public.escalas_tecnicos for select to authenticated
  using (
    (select public.current_profile_role()) = 'admin'
    or (
      (select public.current_profile_role()) = 'tecnico'
      and login_tecnico = (select public.current_profile_login_tecnico())
      and exists (
        select 1 from public.dados_tecnicos as tecnico
        where upper(btrim(tecnico.login)) = escalas_tecnicos.login_tecnico
          and upper(btrim(tecnico.cidade)) = escalas_tecnicos.cidade
          and tecnico.ativo
      )
    )
  );

create function public.save_indicadores_schedules(
  p_month date, p_people jsonb, p_hash text, p_actor uuid, p_expected_revision integer
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare previous public.escalas_competencias;
begin
  if not exists (
    select 1 from public.profiles where id = p_actor and role = 'admin' and status_aprovacao = 'aprovado'
  ) then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_month is null or extract(day from p_month) <> 1 or p_expected_revision is null
     or p_expected_revision < 0 or jsonb_typeof(p_people) is distinct from 'array'
     or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Dados da escala invalidos';
  end if;
  if jsonb_array_length(p_people) = 0 then raise exception 'A competencia esta sem escalas'; end if;

  perform pg_advisory_xact_lock(hashtext('indicadores_escalas'), p_month - date '2000-01-01');
  select * into previous from public.escalas_competencias where mes = p_month;
  if previous.conteudo_hash = p_hash then return false; end if;
  if coalesce(previous.revisao, 0) <> p_expected_revision then
    raise exception 'Outra consulta ja atualizou esta competencia' using errcode = '40001';
  end if;

  insert into public.escalas_competencias (mes, conteudo_hash, atualizado_por)
  values (p_month, p_hash, p_actor)
  on conflict (mes) do update set conteudo_hash = excluded.conteudo_hash,
    revisao = public.escalas_competencias.revisao + 1, atualizado_em = now(), atualizado_por = excluded.atualizado_por;

  delete from public.escalas_tecnicos where mes = p_month;
  insert into public.escalas_tecnicos (
    mes, cidade, setor, pessoa_chave, nome, login_origem, login_tecnico, cargo, folga_fixa, ciclo, dias, vinculo_status
  ) select p_month, p.cidade, p.setor, p.pessoa_chave, p.nome, p.login_origem, p.login_tecnico,
    p.cargo, p.folga_fixa, p.ciclo, p.dias, p.vinculo_status
    from jsonb_to_recordset(p_people) as p(
      cidade text, setor text, pessoa_chave text, nome text, login_origem text, login_tecnico text,
      cargo text, folga_fixa text, ciclo text, dias jsonb, vinculo_status text
    );
  return true;
end;
$$;
revoke all on function public.save_indicadores_schedules(date, jsonb, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.save_indicadores_schedules(date, jsonb, text, uuid, integer) to service_role;

-- One database snapshot prevents mixing old people rows with a new revision during synchronization.
create function public.read_indicadores_schedules(p_month date)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
begin
  if (select public.current_profile_role()) is null
     or (select public.current_profile_role()) not in ('admin', 'tecnico') then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Mes invalido'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(e) order by e.nome, e.id) from public.escalas_tecnicos e where e.mes = p_month), '[]'::jsonb),
    'snapshot', (select jsonb_build_object('mes', c.mes, 'revisao', c.revisao, 'atualizado_em', c.atualizado_em)
      from public.escalas_competencias c where c.mes = p_month)
  );
end;
$$;
revoke all on function public.read_indicadores_schedules(date) from public, anon;
grant execute on function public.read_indicadores_schedules(date) to authenticated;
notify pgrst, 'reload schema';
