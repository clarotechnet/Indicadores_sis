-- Run only on an empty, disposable PostgreSQL database.
\set ON_ERROR_STOP on
begin;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated;
create table public.profiles (
  id uuid primary key, role text, status_aprovacao text, login_tecnico text, cidade_permitida text
);
create table public.dados_tecnicos (login text, nome text, cidade text, ativo boolean, supervisor text);
create function public.current_profile_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and status_aprovacao = 'aprovado'
$$;
create function public.current_profile_login_tecnico() returns text language sql stable security definer set search_path = '' as $$
  select upper(btrim(login_tecnico)) from public.profiles where id = auth.uid() and status_aprovacao = 'aprovado'
$$;
alter table public.profiles enable row level security;
alter table public.dados_tecnicos enable row level security;
grant select on public.profiles, public.dados_tecnicos to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.current_profile_role()) = 'admin');
create policy technicians_read on public.dados_tecnicos for select to authenticated
  using ((select public.current_profile_role()) = 'admin' or upper(login) = (select public.current_profile_login_tecnico()));

\ir ../migrations/20261203141743_add_gatilhos_indicadores_vinculos.sql

insert into public.profiles values
  ('00000000-0000-0000-0000-000000000001','admin','aprovado',null,null),
  ('00000000-0000-0000-0000-000000000002','tecnico','aprovado','z123','NATAL/PARNAMIRIM'),
  ('00000000-0000-0000-0000-000000000003','tecnico','aprovado','Z123',null),
  ('00000000-0000-0000-0000-000000000004','tecnico','aprovado','Z456',null),
  ('00000000-0000-0000-0000-000000000005','user','aprovado','Z456',null),
  ('00000000-0000-0000-0000-000000000006','tecnico','rejeitado','Z456',null);
insert into public.dados_tecnicos values
  ('Z123',' PESSOA  A ','NATAL/PARNAMIRIM',true,'SUPERVISOR A'),
  ('Z123','PESSOA B','FORTALEZA',true,'SUPERVISOR B'),
  ('Z456','PESSOA C','NATAL/PARNAMIRIM',true,'SUPERVISOR A');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare outcome jsonb;
begin
  outcome := public.import_indicadores_gatilhos_vinculos('[
    {"id_externo":"501","titular":"PESSOA A COMPLETA","login_tecnico":"Z123","cidade":"NATAL/PARNAMIRIM"},
    {"id_externo":"502","titular":"PESSOA B","login_tecnico":"Z123","cidade":"FORTALEZA"},
    {"id_externo":"503","titular":"PESSOA C","login_tecnico":"Z456","cidade":"NATAL/PARNAMIRIM"},
    {"id_externo":"504","titular":"PESSOA D","login_tecnico":"Z123"},
    {"id_externo":"505","titular":"PESSOA E","login_tecnico":"Z987","cidade":"NATAL/PARNAMIRIM","cadastro_nome":"NAO CONFIAR"}
  ]');
  if outcome is distinct from '{"salvos":5,"cadastros_localizados":3,"pendentes":2,"preservados":0}'::jsonb
    then raise exception 'Unexpected import outcome: %', outcome; end if;
  outcome := public.import_indicadores_gatilhos_vinculos('[{"id_externo":"501","titular":"PESSOA A COMPLETA","cidade":"NATAL/PARNAMIRIM"}]');
  if (outcome->>'preservados')::int <> 1 then raise exception 'A pending reimport overwrote an active link'; end if;
  if (select count(*) from public.gatilhos_indicadores_vinculos) <> 5 then raise exception 'Admin cannot see all mappings'; end if;
  if (select supervisor from public.gatilhos_indicadores_vinculos where id_externo = '501') is distinct from 'SUPERVISOR A'
    then raise exception 'Missing workbook supervisor did not use the active directory'; end if;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin
  if (select array_agg(id_externo order by id_externo) from public.gatilhos_indicadores_vinculos) is distinct from array['501']
    then raise exception 'Technician can read an unrelated ID or cannot read their own city'; end if;
  update public.gatilhos_indicadores_vinculos set titular = 'OTHER';
  if found then raise exception 'Technician can update a mapping'; end if;
  begin
    perform public.import_indicadores_gatilhos_vinculos('[]');
    raise exception 'Technician can import';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin
  if exists(select 1 from public.gatilhos_indicadores_vinculos) then raise exception 'Ambiguous city can read mappings'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$ begin
  if (select array_agg(id_externo) from public.gatilhos_indicadores_vinculos) is distinct from array['503']
    then raise exception 'Unique directory city did not resolve'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $$ begin
  if exists(select 1 from public.gatilhos_indicadores_vinculos) then raise exception 'Standard profile can see mappings'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
do $$ begin
  if exists(select 1 from public.gatilhos_indicadores_vinculos) then raise exception 'Rejected profile can see mappings'; end if;
end $$;
reset role;
update public.dados_tecnicos set nome = 'NEW PERSON' where login = 'Z123' and cidade = 'NATAL/PARNAMIRIM';
update public.dados_tecnicos set ativo = false where login = 'Z456';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin
  if exists(select 1 from public.gatilhos_indicadores_vinculos) then raise exception 'Reused login can see old mapping'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$ begin
  if exists(select 1 from public.gatilhos_indicadores_vinculos) then raise exception 'Inactive technician can see mapping'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform count(*) from public.gatilhos_indicadores_vinculos;
    raise exception 'Anonymous table read accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'PASS: Gatilhos admin import, approved login/city scope, pending links, and revoked access'
