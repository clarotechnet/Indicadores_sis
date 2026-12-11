import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGatilhoLinkTechnicians, saveManualGatilhoMapping } from '@/lib/gatilhosQueries';

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: mocks }));

const row = { id_externo: '501', titular: 'PESSOA A', cidade: 'NATAL/PARNAMIRIM', login_tecnico: 'Z123', supervisor: null } as const;
const saved = { salvos: 1, cadastros_localizados: 1, pendentes: 0, preservados: 0 };

const current = (data: { cadastro_nome: string | null } | null) => mocks.from.mockReturnValue({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
});

beforeEach(() => vi.resetAllMocks());

describe('manual Gatilho links', () => {
  it('loads the active city directory and excludes invalid or ambiguous logins', async () => {
    const candidate = { login: 'z123', nome: 'PESSOA A', supervisor: 'SUPERVISOR A' };
    const builder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockResolvedValue({ data: [
        candidate,
        { ...candidate, login: 'Z456' },
        { ...candidate, login: 'z456' },
        { ...candidate, login: '-' },
      ], error: null }),
    };
    mocks.from.mockReturnValue(builder);
    await expect(fetchGatilhoLinkTechnicians(row.cidade, new AbortController().signal))
      .resolves.toEqual([{ ...candidate, login: 'Z123' }]);
    expect(mocks.from).toHaveBeenCalledWith('dados_tecnicos');
    expect(builder.eq.mock.calls).toEqual([['cidade', row.cidade], ['ativo', true]]);
  });

  it('uses the existing administrator validation for just the selected ID', async () => {
    current(null);
    mocks.rpc.mockResolvedValue({ data: saved, error: null });
    await expect(saveManualGatilhoMapping(row)).resolves.toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith('import_indicadores_gatilhos_vinculos', { p_rows: [row] });
  });

  it('does not submit a replacement when an existing validated link is found', async () => {
    current({ cadastro_nome: 'PESSOA EXISTENTE' });
    await expect(saveManualGatilhoMapping(row)).rejects.toThrow(/j. possui um v.nculo validado/);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('does not report success if the directory no longer validates the selected login', async () => {
    current({ cadastro_nome: null });
    mocks.rpc.mockResolvedValue({ data: { ...saved, cadastros_localizados: 0, pendentes: 1 }, error: null });
    await expect(saveManualGatilhoMapping(row)).rejects.toThrow(/n.o foi validado/);
  });
});
