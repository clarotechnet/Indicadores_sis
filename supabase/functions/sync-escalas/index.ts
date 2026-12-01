import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.114.0';
import { canSyncSchedules, isScheduleMonth, readOfficialSchedules } from '../_shared/escalas.ts';

const authOptions = { persistSession: false, autoRefreshToken: false };
const origins = new Set([
  'https://indicadores-tec.clarotechnet.com.br',
  'http://localhost:8080',
  'http://localhost:8081',
  'http://localhost:8082',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8081',
  'http://127.0.0.1:8082',
]);

Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin') ?? '';
  const headers = {
    'Access-Control-Allow-Origin': origins.has(origin)
      ? origin
      : 'https://indicadores-tec.clarotechnet.com.br',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return reply({ error: 'Método não permitido.' }, 405);
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply({ error: 'Sessão inválida.' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service)
    return reply({ error: 'Integração de escalas indisponível.' }, 503);
  const auth = createClient(url, anon, { auth: authOptions });
  const {
    data: { user },
    error: authError,
  } = await auth.auth.getUser(token);
  if (authError || !user) return reply({ error: 'Sessão inválida.' }, 401);
  const admin = createClient(url, service, { auth: authOptions });
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role,status_aprovacao')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError || !canSyncSchedules(profile))
    return reply({ error: 'Apenas administradores aprovados podem atualizar as escalas.' }, 403);
  const body = await request.json().catch(() => null);
  const month: unknown = body?.month;
  if (!isScheduleMonth(month)) return reply({ error: 'Informe um mês válido.' }, 400);
  const sourceUrl = Deno.env.get('SUPERVISORES_SCHEDULES_URL')?.trim();
  const sourceToken = Deno.env.get('INDICADORES_SCHEDULES_TOKEN');
  if (!sourceUrl?.startsWith('https://') || !sourceToken)
    return reply(
      { error: 'A conexão de escalas com Supervisores ainda precisa ser configurada.' },
      503,
    );
  const { data: snapshot, error: snapshotError } = await admin
    .from('escalas_competencias')
    .select('revisao')
    .eq('mes', `${month}-01`)
    .maybeSingle();
  if (snapshotError)
    return reply({ error: 'A tabela de escalas ainda precisa ser instalada no painel.' }, 503);

  try {
    const response = await fetch(sourceUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-indicadores-schedule-token': sourceToken },
      body: JSON.stringify({ month }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      return reply(
        { error: 'Não foi possível consultar as escalas oficiais de Supervisores.' },
        502,
      );
    const result = await response.json();
    const {
      data: technicians,
      error: techniciansError,
      count,
    } = await admin
      .from('dados_tecnicos')
      .select('login,nome,cidade,ativo', { count: 'exact' })
      .eq('ativo', true);
    if (techniciansError || !technicians || count !== technicians.length)
      return reply(
        { error: 'Não foi possível ler o cadastro completo para vincular os logins dos técnicos.' },
        503,
      );
    const people = readOfficialSchedules(result?.schedules, month, technicians ?? []);
    if (!people.length) return reply({ status: 'missing' });
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(people)),
    );
    const hash = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    const { data: changed, error } = await admin.rpc('save_indicadores_schedules', {
      p_month: `${month}-01`,
      p_people: people,
      p_hash: hash,
      p_actor: user.id,
      p_expected_revision: snapshot?.revisao ?? 0,
    });
    if (error?.code === '40001')
      return reply(
        { error: 'Outra atualização concluiu este mês. Recarregue a competência.' },
        409,
      );
    if (error || typeof changed !== 'boolean')
      return reply({ error: 'Não foi possível salvar a cópia mensal das escalas.' }, 503);
    return reply({ status: changed ? 'updated' : 'unchanged' });
  } catch (error) {
    const message =
      error instanceof Error && error.message.startsWith('A origem')
        ? error.message
        : 'Não foi possível receber as escalas de Supervisores.';
    return reply({ error: message }, 502);
  }
});
