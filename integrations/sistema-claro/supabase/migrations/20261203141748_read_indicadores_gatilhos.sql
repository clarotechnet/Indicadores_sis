-- Minimal read-only projection of the official open results or the frozen closing.
create function public.read_indicadores_gatilhos(p_inicio date, p_ids text[])
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with periodos as (
    select r.periodo_inicio as inicio, max(r.periodo_fim) as fim,
      null::timestamptz as fechado_em, null::integer as total_ids
    from public.gatilhos_resultados r
    where (p_ids is null or r.id_externo = any(p_ids))
      and not exists (
        select 1 from public.gatilhos_fechamentos f where f.periodo_inicio = r.periodo_inicio
      )
    group by r.periodo_inicio
    union all
    select f.periodo_inicio, f.periodo_fim, f.fechado_em, f.total_ids
    from public.gatilhos_fechamentos f
    where p_ids is null or exists (
      select 1 from public.gatilhos_resultados_fechados r
      where r.periodo_inicio = f.periodo_inicio and r.id_externo = any(p_ids)
    )
  ),
  periodo as (
    select * from periodos
    where p_inicio is null or inicio = p_inicio
    order by inicio desc limit 1
  ),
  resultados as (
    select r.id_externo, equipe.titular, equipe.cidade, equipe.tipo,
      s.pontuacao, r.valor_instalador, r.valor_auxiliar, r.valor_deslocamento,
      atual.nivel as nivel_atual, proxima.nivel as proximo_nivel,
      proxima.pontos as proxima_meta, coalesce(atual.premio, 0) as premio
    from periodo p
    join public.gatilhos_resultados r on r.periodo_inicio = p.inicio
    cross join lateral (select coalesce(r.valor_ajustado, r.valor) as pontuacao) s
    left join lateral (
      select
        case when count(*) filter (where v.papel = 'INSTALADOR') = 1
          then min(c.nome) filter (where v.papel = 'INSTALADOR') end as titular,
        (array_agg(v.cidade order by (v.papel = 'INSTALADOR') desc, v.id))[1] as cidade,
        (array_agg(v.tipo order by (v.papel = 'INSTALADOR') desc, v.id))[1] as tipo
      from public.gatilhos_vinculos v
      join public.colaboradores_cadastrados c on c.id = v.colaborador_id
      where v.id_externo = r.id_externo
    ) equipe on true
    left join lateral (
      select f.nivel, f.premio from public.gatilhos_faixas f
      where f.tipo = equipe.tipo and f.pontos <= s.pontuacao
      order by f.pontos desc limit 1
    ) atual on true
    left join lateral (
      select f.nivel, f.pontos from public.gatilhos_faixas f
      where f.tipo = equipe.tipo and f.pontos > s.pontuacao
      order by f.pontos limit 1
    ) proxima on true
    where p.fechado_em is null and (p_ids is null or r.id_externo = any(p_ids))
    union all
    select r.id_externo, equipe.titular, r.resultado->>'cidade', r.resultado->>'tipo',
      (r.resultado->>'pontuacao')::numeric,
      (r.resultado->>'valor_instalador')::numeric,
      (r.resultado->>'valor_auxiliar')::numeric,
      (r.resultado->>'valor_deslocamento')::numeric,
      (r.resultado#>>'{faixa_atual,nivel}')::smallint,
      (r.resultado#>>'{proxima_faixa,nivel}')::smallint,
      (r.resultado#>>'{proxima_faixa,pontos}')::numeric,
      (r.resultado->>'premio')::numeric
    from periodo p
    join public.gatilhos_resultados_fechados r on r.periodo_inicio = p.inicio
    left join lateral (
      select case when count(*) = 1 then min(v#>>'{colaborador,nome}') end as titular
      from jsonb_array_elements(r.vinculos) v
      where v->>'papel' = 'INSTALADOR'
    ) equipe on true
    where p.fechado_em is not null and (p_ids is null or r.id_externo = any(p_ids))
  )
  select jsonb_build_object(
    'periodos', coalesce((
      select jsonb_agg(to_jsonb(p) - 'total_ids' order by p.inicio desc) from periodos p
    ), '[]'::jsonb),
    'periodo', (select to_jsonb(p) - 'total_ids' from periodo p),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.id_externo) from resultados r
    ), '[]'::jsonb),
    'completo', not exists (
      select 1 from periodo p
      where p.total_ids <> (
        select count(*) from public.gatilhos_resultados_fechados r where r.periodo_inicio = p.inicio
      )
    )
  );
$$;

revoke all on function public.read_indicadores_gatilhos(date, text[]) from public, anon, authenticated;
grant execute on function public.read_indicadores_gatilhos(date, text[]) to service_role;
grant select (id_externo, periodo_inicio, periodo_fim, valor, valor_ajustado,
  valor_instalador, valor_auxiliar, valor_deslocamento) on public.gatilhos_resultados to service_role;
grant select (id, id_externo, colaborador_id, cidade, tipo, papel) on public.gatilhos_vinculos to service_role;
grant select (id, nome) on public.colaboradores_cadastrados to service_role;
grant select (tipo, nivel, pontos, premio) on public.gatilhos_faixas to service_role;
grant select (periodo_inicio, periodo_fim, fechado_em, total_ids) on public.gatilhos_fechamentos to service_role;
grant select (periodo_inicio, id_externo, resultado, vinculos) on public.gatilhos_resultados_fechados to service_role;

