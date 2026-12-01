import { supabase } from '@/lib/supabase';
import type { EscalaCompetencia, EscalaTecnico } from '@/types/database';
import { fetchDashboardPages } from '@/lib/dashboardQueries';
import { isScheduleMonth, type ScheduleSupervisorAssignment } from '@/lib/escalas';

const checkError = (error: { code?: string; message: string } | null) => {
  if (!error) return;
  if (['42P01', 'PGRST205', 'PGRST202'].includes(error.code ?? ''))
    throw new Error('A integração de escalas ainda precisa ser instalada no Supabase do painel.');
  throw new Error(`Não foi possível consultar as escalas: ${error.message}`);
};

export const fetchScheduleMonth = async (month: string, signal?: AbortSignal) => {
  if (!isScheduleMonth(month)) throw new Error('Informe um mês válido.');
  let query = supabase.rpc('read_indicadores_schedules', { p_month: `${month}-01` });
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  checkError(error);
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.rows)) {
    throw new Error('A consulta retornou uma escala inválida.');
  }
  return data as unknown as {
    rows: EscalaTecnico[];
    snapshot: Pick<EscalaCompetencia, 'mes' | 'revisao' | 'atualizado_em'> | null;
  };
};

export const fetchScheduleSupervisorAssignments = (signal?: AbortSignal) =>
  fetchDashboardPages<ScheduleSupervisorAssignment>(async (from, to) => {
    let query = supabase
      .from('dados_tecnicos')
      .select('cidade,login,supervisor')
      .eq('ativo', true)
      .order('cidade')
      .order('login')
      .range(from, to);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw new Error('Não foi possível consultar os supervisores cadastrados.');
    return data ?? [];
  });

export const syncSchedules = async (
  month: string,
): Promise<'updated' | 'unchanged' | 'missing'> => {
  if (!isScheduleMonth(month)) throw new Error('Informe um mês válido.');
  const { data, error } = await supabase.functions.invoke('sync-escalas', { body: { month } });
  if (error) {
    const response: unknown = error.context;
    if (response instanceof Response) {
      if (response.status === 404)
        throw new Error('A função de atualização de escalas ainda precisa ser publicada.');
      const payload = await response
        .clone()
        .json()
        .catch(() => null);
      if (typeof payload?.error === 'string') throw new Error(payload.error);
    }
    throw new Error('Não foi possível atualizar as escalas.');
  }
  if (['updated', 'unchanged', 'missing'].includes(data?.status)) return data.status;
  throw new Error('A atualização retornou uma resposta inesperada.');
};
