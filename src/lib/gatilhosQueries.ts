import type {
  GatilhosResponse,
  GatilhoVinculo,
  GatilhoVinculoCadastrado,
} from '../../supabase/functions/_shared/gatilhos';
import { fetchDashboardPages } from '@/lib/dashboardQueries';
import { supabase } from '@/lib/supabase';
import type { Cidade, DadoTecnico } from '@/types/database';

export type GatilhoVinculoTecnico = Pick<
  GatilhoVinculoCadastrado, 'id_externo' | 'titular' | 'login_tecnico' | 'cidade' | 'cadastro_nome'
>;

export const fetchGatilhoMappings = (cidade: Cidade, signal?: AbortSignal) =>
  fetchDashboardPages<GatilhoVinculoTecnico>(async (from, to) => {
    let query = supabase
      .from('gatilhos_indicadores_vinculos')
      .select('id_externo,titular,login_tecnico,cidade,cadastro_nome')
      .eq('cidade', cidade)
      .not('login_tecnico', 'is', null)
      .order('id_externo')
      .range(from, to);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw new Error('N\u00e3o foi poss\u00edvel carregar os IDs Imperium desta cidade.');
    return data ?? [];
  });

type GatilhoLinkTechnician = Pick<DadoTecnico, 'login' | 'nome' | 'supervisor'>;

export async function fetchGatilhoLinkTechnicians(cidade: Cidade, signal?: AbortSignal) {
  const rows = await fetchDashboardPages<GatilhoLinkTechnician>(async (from, to) => {
    let query = supabase
      .from('dados_tecnicos')
      .select('login,nome,supervisor')
      .eq('cidade', cidade)
      .eq('ativo', true)
      .order('nome')
      .order('login')
      .range(from, to);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw new Error('N\u00e3o foi poss\u00edvel carregar os t\u00e9cnicos da cidade.');
    return data ?? [];
  });

  const byLogin = new Map<string, GatilhoLinkTechnician | null>();
  for (const row of rows) {
    const login = row.login.toUpperCase();
    if (/^[A-Z]{1,4}[0-9]{1,18}$/.test(login)) {
      byLogin.set(login, byLogin.has(login) || !row.nome.trim() ? null : { ...row, login });
    }
  }
  return [...byLogin.values()].filter((row): row is GatilhoLinkTechnician => row !== null);
}

export async function fetchGatilhos(inicio: string | null, signal?: AbortSignal) {
  const { data, error } = await supabase.functions.invoke<GatilhosResponse>('consultar-gatilhos', {
    body: { inicio }, signal,
  });
  if (error) {
    if (error.context instanceof Response) {
      if (error.context.status === 404)
        throw new Error('A consulta dos Gatilhos ainda n\u00e3o foi publicada.');
      const payload = await error.context.clone().json().catch(() => null);
      if (typeof payload?.error === 'string') throw new Error(payload.error);
    }
    throw new Error('N\u00e3o foi poss\u00edvel carregar os Gatilhos.');
  }
  if (!data || !Array.isArray(data.periodos) || !Array.isArray(data.rows))
    throw new Error('A consulta retornou uma resposta inesperada.');
  return data;
}

export async function saveGatilhoMappings(rows: GatilhoVinculo[]) {
  const { data, error } = await supabase.rpc('import_indicadores_gatilhos_vinculos', { p_rows: rows });
  if (error || !data) throw new Error('N\u00e3o foi poss\u00edvel salvar os v\u00ednculos.');
  return data;
}

export async function saveManualGatilhoMapping(row: GatilhoVinculo) {
  const { data: existing, error } = await supabase
    .from('gatilhos_indicadores_vinculos')
    .select('cadastro_nome')
    .eq('id_externo', row.id_externo)
    .maybeSingle();
  if (error) throw new Error('N\u00e3o foi poss\u00edvel conferir o v\u00ednculo atual deste ID.');
  if (existing?.cadastro_nome)
    throw new Error('Este ID j\u00e1 possui um v\u00ednculo validado. Atualize a lista para conferir.');

  const result = await saveGatilhoMappings([row]);
  if (result.salvos !== 1 || result.cadastros_localizados !== 1)
    throw new Error('O login n\u00e3o foi validado. Confira se o cadastro ainda est\u00e1 ativo e sem duplicidade nesta cidade.');
}
