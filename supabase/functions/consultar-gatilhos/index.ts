import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.114.0';
import {
  canReadGatilhos,
  isGatilhoDate,
  isImperiumId,
  readGatilhosOficiais,
  scopeGatilhos,
  type GatilhosResponse,
  type GatilhoVinculoCadastrado,
} from '../_shared/gatilhos.ts';

const site = 'https://indicadores-tec.clarotechnet.com.br';
const mappingColumns = 'id_externo,titular,login_tecnico,cidade,supervisor,cadastro_nome';

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? '';
  const allowed = origin === site || /^http:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}$/.test(origin);
  const headers = {
    'Access-Control-Allow-Origin': allowed ? origin : site,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  if (request.method !== 'POST') return reply({ error: 'M\u00e9todo n\u00e3o permitido.' }, 405);
  const auth = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i);
  if (!auth) return reply({ error: 'Sess\u00e3o inv\u00e1lida.' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon) return reply({ error: 'Consulta indispon\u00edvel.' }, 503);
  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: auth[0] } },
  });
  const { data: { user }, error: authError } = await client.auth.getUser(auth[1]);
  if (authError || !user) return reply({ error: 'Sess\u00e3o inv\u00e1lida.' }, 401);
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('role,status_aprovacao,login_tecnico')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError || !canReadGatilhos(profile))
    return reply({ error: 'Perfil sem acesso aos Gatilhos.' }, 403);

  const input = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return reply({ error: 'Consulta inv\u00e1lida.' }, 400);
  const inicio: unknown = input.inicio ?? null;
  if (inicio !== null && !isGatilhoDate(inicio))
    return reply({ error: 'Selecione um per\u00edodo v\u00e1lido.' }, 400);

  const isAdmin = profile?.role === 'admin';
  const login = profile?.login_tecnico?.trim().toUpperCase() ?? '';
  const vinculos: GatilhoVinculoCadastrado[] = [];
  if (!isAdmin) {
    if (login) {
      const { data, error, count } = await client
        .from('gatilhos_indicadores_vinculos')
        .select(mappingColumns, { count: 'exact' })
        .eq('login_tecnico', login)
        .not('cadastro_nome', 'is', null);
      if (error || !data || data.length !== count)
        return reply({ error: 'N\u00e3o foi poss\u00edvel consultar o v\u00ednculo do seu login.' }, 503);
      vinculos.push(...data as GatilhoVinculoCadastrado[]);
    }
    if (!vinculos.length) return reply({
      periodos: [], periodo: null, rows: [], possui_vinculo: false,
    } satisfies GatilhosResponse);
  }

  const sourceUrl = Deno.env.get('SISTEMA_CLARO_GATILHOS_URL')?.trim();
  const sourceToken = Deno.env.get('INDICADORES_GATILHOS_TOKEN');
  if (!sourceUrl?.startsWith('https://') || !sourceToken)
    return reply({ error: 'A conex\u00e3o com os Gatilhos do Sistema Claro ainda n\u00e3o foi configurada.' }, 503);

  try {
    const response = await fetch(sourceUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-indicadores-gatilhos-token': sourceToken },
      body: JSON.stringify({ inicio, ids: isAdmin ? null : vinculos.map((v) => v.id_externo) }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error('read-indicadores-gatilhos status', response.status);
      return reply({ error: 'N\u00e3o foi poss\u00edvel consultar os resultados do Sistema Claro.' }, 502);
    }
    const official = readGatilhosOficiais(await response.json(), inicio);
    if (isAdmin) {
      const ids = official.rows.map((row) => row.id_externo).filter(isImperiumId);
      // Bound each PostgREST URL even when the official period covers every city.
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await client
          .from('gatilhos_indicadores_vinculos')
          .select(mappingColumns)
          .in('id_externo', ids.slice(i, i + 150));
        if (error || !data)
          return reply({ error: 'N\u00e3o foi poss\u00edvel consultar os v\u00ednculos cadastrados.' }, 503);
        vinculos.push(...data as GatilhoVinculoCadastrado[]);
      }
    }

    return reply({
      periodos: official.periodos,
      periodo: official.periodo,
      rows: scopeGatilhos(official.rows, vinculos, isAdmin ? { role: 'admin' } : { role: 'tecnico', login }),
      possui_vinculo: true,
    } satisfies GatilhosResponse);
  } catch (error) {
    console.error('consultar-gatilhos', error instanceof Error ? error.name : 'unknown');
    return reply({ error: 'O Sistema Claro n\u00e3o retornou um resultado completo. Tente novamente.' }, 502);
  }
});
