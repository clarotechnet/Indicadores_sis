-- Empty, disposable PostgreSQL database only. The whole fixture rolls back.
\set ON_ERROR_STOP on
begin;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create table public.profiles (id uuid primary key references auth.users, status_aprovacao text not null);
create table public.solicitacoes_acesso (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users,
  nome text not null,
  email text not null,
  role_solicitado text not null check (role_solicitado in ('user', 'tecnico', 'admin')),
  login_tecnico text,
  status text not null check (status in ('pendente', 'aprovado', 'rejeitado')),
  created_at timestamptz not null default now(),
  check (role_solicitado <> 'tecnico' or nullif(btrim(login_tecnico), '') is not null)
);
alter table public.profiles enable row level security;
alter table public.solicitacoes_acesso enable row level security;

\ir ../migrations/20261210185828_allow_technician_request_resubmission.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'rejected@example.invalid', '{"nome":"PESSOA A"}'),
  ('00000000-0000-0000-0000-000000000002', 'no-request@example.invalid', '{"nome":"PESSOA B"}'),
  ('00000000-0000-0000-0000-000000000003', 'pending@example.invalid', '{"nome":"PESSOA C"}'),
  ('00000000-0000-0000-0000-000000000004', 'revoked@example.invalid', '{"nome":"PESSOA D"}'),
  ('00000000-0000-0000-0000-000000000005', 'approved@example.invalid', '{"nome":"PESSOA E"}');

insert into public.solicitacoes_acesso (user_id, nome, email, role_solicitado, status, created_at) values
  ('00000000-0000-0000-0000-000000000001', 'PESSOA A', 'rejected@example.invalid', 'user', 'rejeitado', '2026-01-01'),
  ('00000000-0000-0000-0000-000000000003', 'PESSOA C', 'pending@example.invalid', 'user', 'pendente', '2026-01-01');

insert into public.profiles values
  ('00000000-0000-0000-0000-000000000004', 'rejeitado'),
  ('00000000-0000-0000-0000-000000000005', 'aprovado');

set local role anon;
do $$
begin
  begin
    perform public.reenviar_solicitacao_tecnico('Z000001');
    raise exception 'Anonymous requester could submit';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
  begin
    perform public.reenviar_solicitacao_tecnico('   ');
    raise exception 'Blank login was accepted';
  exception when invalid_parameter_value then null;
  end;
  if public.reenviar_solicitacao_tecnico(' z000001 ') is distinct from true then
    raise exception 'Rejected request could not be resubmitted';
  end if;
  begin
    perform public.reenviar_solicitacao_tecnico('Z999999');
    raise exception 'Pending technician request was replaced';
  exception when object_not_in_prerequisite_state then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
  if public.reenviar_solicitacao_tecnico('Z000002') is distinct from true then
    raise exception 'Existing Auth user without a request could not submit';
  end if;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
  if public.reenviar_solicitacao_tecnico('Z000003') is distinct from true then
    raise exception 'Pending standard request could not submit as technician';
  end if;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
  begin
    perform public.reenviar_solicitacao_tecnico('Z000004');
    raise exception 'Revoked profile could resubmit';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', true);
  begin
    perform public.reenviar_solicitacao_tecnico('Z000005');
    raise exception 'Approved profile could resubmit';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

do $$
begin
  if (select count(*) from public.solicitacoes_acesso) <> 3
     or (select count(*) from public.solicitacoes_acesso where status = 'pendente' and role_solicitado = 'tecnico') <> 3
     or (select count(*) from public.profiles) <> 2
     or (select count(*) from auth.users) <> 5
     or not exists (
       select 1 from public.solicitacoes_acesso where user_id = '00000000-0000-0000-0000-000000000001'
         and email = 'rejected@example.invalid' and login_tecnico = 'Z000001' and created_at > '2026-01-01'
     ) then
    raise exception 'Resubmission changed unexpected records or permissions';
  end if;
end;
$$;

rollback;
\echo 'PASS: only eligible authenticated accounts can resubmit a pending technician request'
