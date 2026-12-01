import { state } from './fixtures/supabase-schedules.ts';

type Handler = (request: Request) => Response | Promise<Response>;
const handlers: Handler[] = [];
const originalServe = Deno.serve;
Deno.serve = ((handler: Handler) => { handlers.push(handler); return {}; }) as unknown as typeof Deno.serve;
try {
  await import('../functions/sync-escalas/index.ts');
  await import('../../integrations/supervisores/supabase/functions/read-indicadores-schedules/index.ts');
} finally { Deno.serve = originalServe; }

const [sync, source] = handlers;
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const request = (body: unknown = { month: '2026-12' }, headers: Record<string, string> = { authorization: 'Bearer example' }) => new Request('https://example.invalid', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const prepare = () => {
  state.userValid = true;
  state.profile = { role: 'admin', status_aprovacao: 'aprovado' };
  state.directoryCount = 1;
  state.sourceCount = 1;
  state.rpcError = null;
  state.rpcCalls.length = 0;
  state.tables.length = 0;
  for (const [key, value] of Object.entries({ SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'example', SUPABASE_SERVICE_ROLE_KEY: 'example', SUPERVISORES_SCHEDULES_URL: 'https://source.invalid', INDICADORES_SCHEDULES_TOKEN: 'example-secret' })) Deno.env.set(key, value);
};
const withSource = async (result: unknown, callback: () => Promise<void>) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(Response.json(result))) as typeof fetch;
  try { await callback(); } finally { globalThis.fetch = originalFetch; }
};

Deno.test('sync rejects missing and invalid sessions', async () => {
  prepare();
  assert((await sync(request(undefined, {}))).status === 401, 'Missing token accepted');
  state.userValid = false;
  assert((await sync(request())).status === 401, 'Invalid session accepted');
});
Deno.test('sync denies technicians, standard users and revoked admins', async () => {
  for (const profile of [{ role: 'tecnico', status_aprovacao: 'aprovado' }, { role: 'user', status_aprovacao: 'aprovado' }, { role: 'admin', status_aprovacao: 'rejeitado' }]) {
    prepare(); state.profile = profile;
    assert((await sync(request())).status === 403, 'Unapproved manager accepted');
    assert(state.rpcCalls.length === 0, 'Unauthorized write attempted');
  }
});
Deno.test('sync validates the month before contacting the source', async () => {
  prepare(); assert((await sync(request({ month: '2026-13' }))).status === 400, 'Invalid month accepted');
});
Deno.test('sync writes only a complete validated published month', async () => {
  prepare();
  await withSource({ schedules: state.schedules }, async () => {
    const response = await sync(request());
    assert(response.status === 200, 'Valid snapshot rejected');
    assert((await response.json()).status === 'updated', 'Wrong sync result');
    const call = state.rpcCalls[0] as { p_month: string; p_people: { login_tecnico: string }[]; p_expected_revision: number };
    assert(call.p_month === '2026-12-01' && call.p_people[0].login_tecnico === 'Z123' && call.p_expected_revision === 1, 'Wrong snapshot scope');
  });
});
Deno.test('empty or malformed source does not write over the cached month', async () => {
  for (const value of [[], [{ ...state.schedules[0], schedule_month: '2026-11-01' }], null]) {
    prepare();
    await withSource({ schedules: value }, async () => {
      const response = await sync(request());
      assert(response.status === (Array.isArray(value) && !value.length ? 200 : 502), 'Wrong response for invalid source');
      assert(state.rpcCalls.length === 0, 'Invalid source attempted to replace cached data');
    });
  }
});
Deno.test('incomplete directory is rejected before binding any technician', async () => {
  prepare(); state.directoryCount = 1001;
  await withSource({ schedules: state.schedules }, async () => {
    assert((await sync(request())).status === 503, 'Incomplete directory accepted');
    assert(state.rpcCalls.length === 0, 'Partial directory was saved');
  });
});
Deno.test('stale revision returns a conflict without claiming success', async () => {
  prepare(); state.rpcError = { code: '40001' };
  await withSource({ schedules: state.schedules }, async () => { assert((await sync(request())).status === 409, 'Concurrency conflict ignored'); });
});
Deno.test('source export requires its own token and reads only schedule_uploads', async () => {
  prepare();
  assert((await source(request())).status === 403, 'Source accepted JWT in place of bridge token');
  const response = await source(request(undefined, { 'x-indicadores-schedule-token': 'example-secret' }));
  assert(response.status === 200, 'Source rejected its bridge token');
  assert(state.tables.length === 1 && state.tables[0] === 'schedule_uploads', 'Source read a draft or another table');
});
Deno.test('source refuses a truncated result', async () => {
  prepare(); state.sourceCount = 1001;
  assert((await source(request(undefined, { 'x-indicadores-schedule-token': 'example-secret' }))).status === 502, 'Partial published month exported');
});
