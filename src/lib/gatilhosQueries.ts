import type {
  GatilhosResponse,
  GatilhoVinculo,
  GatilhoVinculoCadastrado,
} from '../../supabase/functions/_shared/gatilhos';
import { fetchDashboardPages } from '@/lib/dashboardQueries';
import { supabase } from '@/lib/supabase';
import type { Cidade } from '@/types/database';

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
