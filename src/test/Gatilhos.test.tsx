import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GatilhoResultado } from '../../supabase/functions/_shared/gatilhos';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), fetch: vi.fn(), fetchTechnicians: vi.fn(), saveManual: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mocks.auth }));
vi.mock('@/contexts/CityContext', () => ({ useCity: () => ({ selectedCity: 'NATAL/PARNAMIRIM' }) }));
vi.mock('@/components/DashboardHeader', () => ({ default: () => <header>Painel</header> }));
vi.mock('@/lib/gatilhosQueries', () => ({
  fetchGatilhos: mocks.fetch,
  saveGatilhoMappings: vi.fn(),
  fetchGatilhoLinkTechnicians: mocks.fetchTechnicians,
  saveManualGatilhoMapping: mocks.saveManual,
}));

import Gatilhos from '@/pages/Gatilhos';

const aberto = { inicio: '2026-11-01', fim: '2026-11-30', fechado_em: null };
const fechado = { inicio: '2026-10-01', fim: '2026-10-31', fechado_em: '2026-11-01T17:00:00Z' };
const result: GatilhoResultado = {
  id_externo: '501', titular: 'PESSOA A', cidade: 'NATAL/PARNAMIRIM', tipo: 'INDIVIDUAL_CARRO',
  pontuacao: 5095.53,
  nivel_atual: null, proximo_nivel: 1, proxima_meta: 7000, premio: 0, login_tecnico: 'Z1234',
  supervisor: 'SUPERVISOR A', vinculo: 'confirmado',
};
const payload = (rows: GatilhoResultado[]) => ({
  periodo: aberto, periodos: [aberto, fechado], rows, possui_vinculo: true,
});

function show(role: string) {
  mocks.auth.mockReturnValue({
    profile: { id: role, role, status_aprovacao: 'aprovado', login_tecnico: role === 'tecnico' ? 'Z1234' : null },
  });
  render(<QueryClientProvider client={new QueryClient()}><Gatilhos /></QueryClientProvider>);
}

async function choose(label: string, option: string) {
  const trigger = screen.getByRole('combobox', { name: label });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.keyDown(await screen.findByRole('option', { name: option, exact: true }), { key: 'Enter' });
}

function expectKpi(label: string, value: string) {
  const summary = screen.getByRole('region', { name: 'Resumo dos Gatilhos' });
  const tile = within(summary).getByText(label, { exact: true }).closest('dt')?.parentElement;
  expect(tile).not.toBeNull();
  expect(within(tile!).getByText(value, { exact: true })).toBeVisible();
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.clearAllMocks();
  mocks.fetchTechnicians.mockResolvedValue([
    { login: 'Z1234', nome: 'PESSOA A CADASTRADA', supervisor: 'SUPERVISOR A' },
    { login: 'Z5678', nome: 'PESSOA B CADASTRADA', supervisor: 'SUPERVISOR B' },
  ]);
  mocks.saveManual.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('Gatilhos page', () => {
  it('shows the individual result without administrative controls', async () => {
    mocks.fetch.mockResolvedValue(payload([result]));
    show('tecnico');
    expect(await screen.findByText('5.095,53 pts')).toBeVisible();
    expect(screen.getByText('Faltam 1.904,47 pts')).toBeVisible();
    expect(screen.getByText('Premia\u00e7\u00e3o estimada')).toBeVisible();
    expect(screen.queryByText('Composi\u00e7\u00e3o')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Vincular/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Cidade' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Resumo dos Gatilhos' })).not.toBeInTheDocument();
  });

  it('shows the five remaining table columns without the breakdown', async () => {
    mocks.fetch.mockResolvedValue(payload([result]));
    show('admin');
    const table = within(await screen.findByRole('table', { name: 'Resultados dos Gatilhos' }));
    expect(table.getAllByRole('columnheader').map((head) => head.textContent)).toEqual([
      'Titular / ID', 'Cidade / Tipo', 'Pontua\u00e7\u00e3o', 'Gatilho', 'Premia\u00e7\u00e3o estimada',
    ]);
    expect(table.getByText('5.095,53')).toBeVisible();
    expect(table.getByText('Faltam 1.904,47 pts')).toBeVisible();
  });

  it('links an unlinked ID to the selected login and refreshes the results', async () => {
    const unlinked = { ...result, vinculo: 'ausente' as const, login_tecnico: null, supervisor: null };
    mocks.fetch.mockResolvedValueOnce(payload([unlinked])).mockResolvedValue(payload([result]));
    show('admin');
    const action = await screen.findByRole('button', { name: 'Vincular t\u00e9cnico ao ID 501' });
    expect(mocks.fetchTechnicians).not.toHaveBeenCalled();
    fireEvent.click(action);

    const dialog = within(await screen.findByRole('dialog', { name: 'Vincular t\u00e9cnico' }));
    expect(dialog.getByText('ID Imperium 501 \u00b7 NATAL/PARNAMIRIM')).toBeVisible();
    expect(dialog.getByText('PESSOA A', { exact: true })).toBeVisible();
    await dialog.findByRole('radio', { name: /Z1234/ });
    expect(mocks.fetchTechnicians).toHaveBeenCalledWith('NATAL/PARNAMIRIM', expect.any(AbortSignal));
    const save = dialog.getByRole('button', { name: 'Salvar v\u00ednculo' });
    expect(save).toBeDisabled();
    fireEvent.change(dialog.getByRole('textbox', { name: 'Buscar no cadastro' }), { target: { value: 'z1234' } });
    expect(dialog.queryByRole('radio', { name: /Z5678/ })).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole('radio', { name: /Z1234/ }));
    fireEvent.click(save);

    expect(mocks.saveManual).toHaveBeenCalledWith({
      id_externo: '501', titular: 'PESSOA A', cidade: 'NATAL/PARNAMIRIM', login_tecnico: 'Z1234', supervisor: null,
    });
    expect(await screen.findByText('ID 501 \u00b7 Z1234')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Vincular/ })).not.toBeInTheDocument();
  });

  it('keeps the selection open when a pending link cannot be saved', async () => {
    mocks.fetch.mockResolvedValue(payload([{ ...result, vinculo: 'pendente', login_tecnico: null }]));
    mocks.saveManual.mockRejectedValue(new Error('Cadastro indisponivel'));
    show('admin');
    fireEvent.click(await screen.findByRole('button', { name: /Vincular t.cnico ao ID 501/ }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.click(await dialog.findByRole('radio', { name: /Z1234/ }));
    fireEvent.click(dialog.getByRole('button', { name: /Salvar v.nculo/ }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Cadastro indisponivel');
    expect(dialog.getByRole('radio', { name: /Z1234/ })).toBeChecked();
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it('summarizes only the rows shown to admin and excludes results without a tier from the rate', async () => {
    mocks.fetch.mockResolvedValue(payload([
      result,
      { ...result, id_externo: '502', titular: 'PESSOA B', pontuacao: 7200, nivel_atual: 1, proximo_nivel: null, proxima_meta: null, premio: 300 },
      { ...result, id_externo: '503', titular: 'PESSOA C', pontuacao: 0, tipo: null, proximo_nivel: null, proxima_meta: null },
      { ...result, id_externo: '504', titular: 'PESSOA D', pontuacao: 8800, supervisor: 'SUPERVISOR B', nivel_atual: 2 },
      { ...result, id_externo: '505', titular: 'PESSOA E', pontuacao: 7600, cidade: 'RECIFE', nivel_atual: 1, premio: 450 },
    ]));
    show('admin');
    await screen.findByRole('region', { name: 'Resumo dos Gatilhos' });
    expectKpi('Atingiram o gatilho', '2');
    expectKpi('Taxa de atingimento', '66,7%');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '5.273,88 pts');

    await choose('Supervisor', 'SUPERVISOR A');
    expectKpi('Atingiram o gatilho', '1');
    expectKpi('N\u00e3o atingiram', '1');
    expectKpi('Taxa de atingimento', '50,0%');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '4.098,51 pts');
    expect(screen.getByText('2 avaliados \u00b7 1 sem faixa')).toBeVisible();

    const search = screen.getByRole('textbox', { name: 'Buscar t\u00e9cnico' });
    fireEvent.change(search, { target: { value: '503' } });
    expectKpi('N\u00e3o atingiram', '0');
    expectKpi('Taxa de atingimento', '\u2014');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '0,00 pts');
    expect(screen.getByText('0 avaliados \u00b7 1 sem faixa')).toBeVisible();

    fireEvent.change(search, { target: { value: '' } });
    await choose('Cidade', 'RECIFE');
    expectKpi('Atingiram o gatilho', '1');
    expectKpi('Taxa de atingimento', '100,0%');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '7.600,00 pts');
  });

  it('preserves the selected supervisor when the closed period has no rows for them', async () => {
    const previous = {
      ...result, id_externo: '502', titular: 'PESSOA B', supervisor: 'SUPERVISOR B', pontuacao: 8000, nivel_atual: 1, premio: 600,
    };
    mocks.fetch.mockImplementation((inicio: string | null) => Promise.resolve(
      inicio === fechado.inicio ? { ...payload([previous]), periodo: fechado } : payload([result]),
    ));
    show('admin');
    await screen.findByRole('region', { name: 'Resumo dos Gatilhos' });
    await choose('Supervisor', 'SUPERVISOR A');
    await choose('Per\u00edodo', '01/10/2026 a 31/10/2026');
    expect(await screen.findByText('Nenhum resultado para os filtros selecionados.')).toBeVisible();
    expectKpi('Atingiram o gatilho', '0');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '\u2014');

    await choose('Supervisor', 'SUPERVISOR B');
    expectKpi('Atingiram o gatilho', '1');
    expectKpi('Pontua\u00e7\u00e3o m\u00e9dia', '8.000,00 pts');
    expect(screen.getByRole('columnheader', { name: 'Premia\u00e7\u00e3o apurada' })).toBeVisible();
  });

  it('lets admin return to the latest period if a closing cannot be retrieved', async () => {
    mocks.fetch.mockImplementation((inicio: string | null) =>
      inicio === fechado.inicio ? Promise.reject(new Error('Fechamento incompleto')) : Promise.resolve(payload([result])),
    );
    show('admin');
    expect(await screen.findByText('PESSOA A')).toBeVisible();
    await choose('Per\u00edodo', '01/10/2026 a 31/10/2026');
    expect(await screen.findByText('Fechamento incompleto')).toBeVisible();
    expect(screen.queryByText('PESSOA A')).not.toBeInTheDocument();
    await choose('Per\u00edodo', '\u00daltimo per\u00edodo');
    expect(await screen.findByText('PESSOA A')).toBeVisible();
    expect(screen.getByRole('button', { name: /Importar/ })).toBeVisible();
  });

  it('does not fetch results for the standard role', async () => {
    show('user');
    expect(await screen.findByText(/Seu perfil n.o tem acesso aos Gatilhos/)).toBeVisible();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
