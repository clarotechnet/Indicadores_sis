import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.114.0';
import { timingSafeEqual } from 'node:crypto';

const encoder = new TextEncoder();
const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9]{1,20}$/.test(value);
const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^[1-9][0-9]{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

Deno.serve(async (request) => {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return reply({ error: 'Metodo nao permitido.' }, 405);

  const secret = Deno.env.get('INDICADORES_GATILHOS_TOKEN');
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || !url || !key) return reply({ error: 'Integracao nao configurada.' }, 503);

  const supplied = encoder.encode(request.headers.get('x-indicadores-gatilhos-token') ?? '');
  const expected = encoder.encode(secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return reply({ error: 'Acesso negado.' }, 401);

  const input = await request.json().catch(() => null);
  const inicio: unknown = input?.inicio;
  const ids: unknown = input?.ids;
  if (
    (inicio !== null && !isDate(inicio)) ||
    (ids !== null && (!Array.isArray(ids) || ids.length > 1000 || !ids.every(isId)))
  ) return reply({ error: 'Consulta invalida.' }, 400);

  const server = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await server
    .rpc('read_indicadores_gatilhos', { p_inicio: inicio, p_ids: ids })
    .abortSignal(AbortSignal.timeout(11000));
  if (error || !data) {
    console.error('read_indicadores_gatilhos', error?.code ?? 'empty');
    return reply({ error: 'Falha ao consultar resultados oficiais.' }, 502);
  }
  return reply(data);
});
