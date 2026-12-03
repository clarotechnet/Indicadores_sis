-- Run only on an empty, disposable PostgreSQL database.
\set ON_ERROR_STOP on
begin;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.colaboradores_cadastrados (id uuid primary key, nome text, cpf text);
create table public.gatilhos_resultados (
  periodo_inicio date, periodo_fim date, id_externo text,
  valor numeric, valor_ajustado numeric, valor_instalador numeric, valor_auxiliar numeric, valor_deslocamento numeric,
  primary key (periodo_inicio, id_externo)
);
create table public.gatilhos_vinculos (id uuid primary key, id_externo text, colaborador_id uuid, cidade text, tipo text, papel text);
create table public.gatilhos_faixas (tipo text, nivel smallint, pontos numeric, premio numeric);
create table public.gatilhos_fechamentos (periodo_inicio date primary key, periodo_fim date, fechado_em timestamptz, total_ids integer);
create table public.gatilhos_resultados_fechados (
  periodo_inicio date, id_externo text, resultado jsonb, vinculos jsonb,
  primary key (periodo_inicio, id_externo)
);

\ir ../migrations/20261203141748_read_indicadores_gatilhos.sql

insert into public.colaboradores_cadastrados values
  ('00000000-0000-0000-0000-000000000001','PESSOA A', 'Do not export'),
  ('00000000-0000-0000-0000-000000000002','PESSOA B AUXILIAR', 'Do not export');
insert into public.gatilhos_vinculos values
  ('00000000-0000-0000-0000-000000000002','501','00000000-0000-0000-0000-000000000001','NATAL/PARNAMIRIM','INDIVIDUAL_CARRO','INSTALADOR'),
  ('00000000-0000-0000-0000-000000000001','501','00000000-0000-0000-0000-000000000002','NATAL/PARNAMIRIM','DUPLA','AUXILIAR');
insert into public.gatilhos_faixas values
  ('INDIVIDUAL_CARRO',1,7000,300), ('INDIVIDUAL_CARRO',2,8000,400), ('DUPLA',1,4000,999);
insert into public.gatilhos_resultados values
  ('2026-11-01','2026-11-30','501',8000,5095.53,437,172,0),
  ('2026-11-01','2026-11-30','502',6000,0,200,50,100),
  ('2026-10-01','2026-10-31','501',8500,null,400,0,0);
insert into public.gatilhos_fechamentos values ('2026-10-01','2026-10-31','2026-11-02T13:00Z',1);
insert into public.gatilhos_resultados_fechados values (
  '2026-10-01','501',
  '{"pontuacao":9100,"valor_instalador":450,"valor_auxiliar":200,"valor_deslocamento":0,
    "cidade":"RECIFE","tipo":"DUPLA","faixa_atual":{"nivel":2,"pontos":9000},"proxima_faixa":{"nivel":3,"pontos":10000},"premio":500,
    "ajuste_motivo":"Do not export"}',
  '[{"papel":"INSTALADOR","colaborador":{"nome":"TITULAR NO FECHAMENTO","cpf":"Do not export"}},
    {"papel":"AUXILIAR","colaborador":{"nome":"AUXILIAR NO FECHAMENTO","cpf":"Do not export"}}]'
);

set local role service_role;
do $$
declare payload jsonb; item jsonb;
begin
  payload := public.read_indicadores_gatilhos(null,null);
  if payload->>'completo' is distinct from 'true' or payload#>>'{periodo,inicio}' is distinct from '2026-11-01'
     or jsonb_array_length(payload->'rows') is distinct from 2
    then raise exception 'Admin did not receive the latest complete period'; end if;
  item := payload#>'{rows,0}';
  if item->>'titular' is distinct from 'PESSOA A' or item->>'tipo' is distinct from 'INDIVIDUAL_CARRO'
     or (item->>'pontuacao')::numeric is distinct from 5095.53
     or (item->>'proxima_meta')::numeric is distinct from 7000 or (item->>'premio')::numeric is distinct from 0
     or item->>'nivel_atual' is not null or (payload#>>'{rows,1,pontuacao}')::numeric is distinct from 0
    then raise exception 'Live projection does not match authoritative points/thresholds: %', item; end if;
  payload := public.read_indicadores_gatilhos('2026-10-01',array['501']);
  item := payload#>'{rows,0}';
  if item->>'titular' is distinct from 'TITULAR NO FECHAMENTO' or item->>'cidade' is distinct from 'RECIFE'
     or (item->>'pontuacao')::numeric is distinct from 9100 or (item->>'premio')::numeric is distinct from 500
     or (item->>'proxima_meta')::numeric is distinct from 10000
    then raise exception 'Closing did not preserve the original snapshot'; end if;
  if payload::text ~ '(Do not export|cpf|vinculos|AUXILIAR NO FECHAMENTO)' then raise exception 'Private source fields were exported'; end if;
  if jsonb_array_length(public.read_indicadores_gatilhos(null,array['502'])->'rows') <> 1
     or jsonb_array_length(public.read_indicadores_gatilhos(null,array[]::text[])->'rows') <> 0
    then raise exception 'Optional ID scope was lost'; end if;
end $$;
reset role;

update public.gatilhos_fechamentos set total_ids = 2;
set local role service_role;
do $$ begin
  if public.read_indicadores_gatilhos('2026-10-01',array['501'])->>'completo' is distinct from 'false'
    then raise exception 'Incomplete closing was marked complete'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin perform public.read_indicadores_gatilhos(null,null);
    raise exception 'Non-server role was granted access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'PASS: official live/closed awards, restricted IDs, and minimal service-role projection'
