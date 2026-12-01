-- Disposable empty PostgreSQL database only. All fixtures and roles are rolled back.
\set ON_ERROR_STOP on
begin;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;
grant usage on schema public to authenticated, service_role;
create table public.profiles (id uuid primary key, role text, status_aprovacao text, login_tecnico text);
create table public.dados_tecnicos (login text, nome text, cidade text, ativo boolean);
create function public.current_profile_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and status_aprovacao = 'aprovado'
$$;
create function public.current_profile_login_tecnico() returns text language sql stable security definer set search_path = '' as $$
  select upper(btrim(login_tecnico)) from public.profiles where id = auth.uid() and status_aprovacao = 'aprovado'
$$;
alter table public.profiles enable row level security;
alter table public.dados_tecnicos enable row level security;
grant select on public.profiles, public.dados_tecnicos to authenticated, service_role;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.current_profile_role() = 'admin');
create policy technicians_read on public.dados_tecnicos for select to authenticated using (
  public.current_profile_role() in ('admin', 'user') or upper(btrim(login)) = public.current_profile_login_tecnico()
);

\ir ../migrations/20261201165208_create_escalas_readonly.sql

insert into public.profiles values
  ('00000000-0000-0000-0000-000000000001','admin','aprovado',null),
  ('00000000-0000-0000-0000-000000000002','tecnico','aprovado','z123'),
  ('00000000-0000-0000-0000-000000000003','tecnico','aprovado','Z456'),
  ('00000000-0000-0000-0000-000000000004','user','aprovado',null),
  ('00000000-0000-0000-0000-000000000005','tecnico','rejeitado','Z123'),
  ('00000000-0000-0000-0000-000000000006','tecnico','aprovado',null);
insert into public.dados_tecnicos values ('Z123','PESSOA A','NATAL/PARNAMIRIM',true),('Z456','PESSOA B','NATAL/PARNAMIRIM',true);

set local role service_role;
do $$
declare people jsonb;
begin
  select jsonb_agg(jsonb_build_object(
    'cidade','NATAL/PARNAMIRIM','setor','vt','pessoa_chave',v.name,'nome',v.name,
    'login_origem',v.source_login,'login_tecnico',v.linked_login,'cargo','Tecnico','folga_fixa','Quarta',
    'ciclo','5x2','dias',jsonb_build_object('2026-12-01','M. 1'),'vinculo_status',v.status
  )) into people from (values
    ('PESSOA A','Z123','Z123','vinculado'),('PESSOA B','Z456','Z456','vinculado'),('AUXILIAR A','Z123',null,'ambiguo')
  ) v(name,source_login,linked_login,status);
  if not public.save_indicadores_schedules('2026-12-01',people,repeat('a',64),'00000000-0000-0000-0000-000000000001',0) then raise exception 'Initial snapshot not saved'; end if;
  if public.save_indicadores_schedules('2026-12-01',people,repeat('a',64),'00000000-0000-0000-0000-000000000001',1) then raise exception 'Unchanged content created a revision'; end if;
  begin
    perform public.save_indicadores_schedules('2026-12-01',people,repeat('b',64),'00000000-0000-0000-0000-000000000001',0);
    raise exception 'Concurrent stale update was accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_indicadores_schedules('2026-12-01','[{"cidade":"INVALID"}]'::jsonb,repeat('b',64),'00000000-0000-0000-0000-000000000001',1);
    raise exception 'Malformed snapshot accepted';
  exception when integrity_constraint_violation then null; end;
  if (select count(*) from public.escalas_tecnicos) <> 3 or (select revisao from public.escalas_competencias) <> 1 then raise exception 'Failed update changed the previous snapshot'; end if;
  begin
    perform public.save_indicadores_schedules('2026-12-01',people,repeat('b',64),'00000000-0000-0000-0000-000000000004',1);
    raise exception 'Standard user was accepted as sync actor';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$ begin
  if (select count(*) from public.escalas_tecnicos) <> 3 or jsonb_array_length(public.read_indicadores_schedules('2026-12-01')->'rows') <> 3 then raise exception 'Admin cannot read the complete schedule'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin
  if (select count(*) from public.escalas_tecnicos) <> 1 then raise exception 'Technician must read exactly one own record'; end if;
  if exists(select 1 from public.escalas_tecnicos where login_tecnico = 'Z456' or nome = 'AUXILIAR A') then raise exception 'Technician can read another person'; end if;
  if jsonb_array_length(public.read_indicadores_schedules('2026-12-01')->'rows') <> 1 then raise exception 'RPC leaked other people'; end if;
  begin
    update public.escalas_tecnicos set nome = 'CHANGED'; raise exception 'Technician can write';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_indicadores_schedules('2026-12-01','[]',repeat('a',64),'00000000-0000-0000-0000-000000000001',1); raise exception 'Technician can call writer RPC';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from public.escalas_tecnicos where login_tecnico = 'Z456') <> 1 or (select count(*) from public.escalas_tecnicos) <> 1 then raise exception 'Second technician scope failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$ begin
  if exists(select 1 from public.escalas_tecnicos) then raise exception 'Standard role can read schedules'; end if;
  begin perform public.read_indicadores_schedules('2026-12-01'); raise exception 'Standard role can call reader'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $$ begin if exists(select 1 from public.escalas_tecnicos) then raise exception 'Rejected profile can read schedules'; end if; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
do $$ begin if exists(select 1 from public.escalas_tecnicos) then raise exception 'Unlinked profile can read schedules'; end if; end $$;
reset role;
update public.dados_tecnicos set ativo = false where login = 'Z123';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin if exists(select 1 from public.escalas_tecnicos) then raise exception 'Inactive technician can read schedules'; end if; end $$;
reset role;
set local role anon;
do $$ begin
  begin perform count(*) from public.escalas_tecnicos; raise exception 'Anonymous table read accepted'; exception when insufficient_privilege then null; end;
  begin perform public.read_indicadores_schedules('2026-12-01'); raise exception 'Anonymous RPC read accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'PASS: RLS, individual RPC, shared login isolation, write denial, concurrency and atomic snapshots'
