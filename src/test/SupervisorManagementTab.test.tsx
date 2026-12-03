import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SupervisorManagementTab from '@/components/admin/SupervisorManagementTab';
import type { GatilhoVinculoTecnico } from '@/lib/gatilhosQueries';
import type { DadoTecnico } from '@/types/database';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  fetchMappings: vi.fn(),
  from: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mocks.auth }));
vi.mock('@/contexts/CityContext', () => ({ useCity: () => ({ selectedCity: 'NATAL/PARNAMIRIM' }) }));
vi.mock('@/lib/gatilhosQueries', () => ({ fetchGatilhoMappings: mocks.fetchMappings }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }));

const cidade = 'NATAL/PARNAMIRIM';
const first: DadoTecnico = { login: 'Z900001', nome: 'PESSOA A', cidade, supervisor: 'EQUIPE A', ativo: true };
const sameName: DadoTecnico = { ...first, login: 'Z900002', nome: 'PESSOA A COMPLETA' };
const mapping: GatilhoVinculoTecnico = {
  id_externo: '47001',
  titular: 'PESSOA A COMPLETA',
  login_tecnico: 'Z900001',
  cidade,
  cadastro_nome: 'PESSOA A',
};

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SupervisorManagementTab />
    </QueryClientProvider>,
  );
}

const table = () => within(screen.getByRole('table'));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockReturnValue({ profile: { id: 'admin-fixture', role: 'admin', status_aprovacao: 'aprovado' } });
  mocks.from.mockImplementation((name: string) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: name === 'dados_tecnicos' ? [first, sameName] : [], error: null }),
  }));
  mocks.fetchMappings.mockResolvedValue([
    mapping,
    { ...mapping, id_externo: '47002', cidade: 'RECIFE' },
    { ...mapping, id_externo: '47003', cadastro_nome: null },
  ]);
});

describe('ID Imperium no cadastro de t\u00e9cnicos', () => {
  it('associates every ID by login and city, not the name, and shows the imported titular', async () => {
    show();
    const linked = within(await screen.findByRole('row', { name: /Z900001/ }));
    const button = await linked.findByRole('button', { name: 'Conferir v\u00ednculo do ID 47001' });
    expect(linked.getByRole('button', { name: 'Conferir v\u00ednculo do ID 47003' })).toBeVisible();
    expect(table().queryByText('47002')).not.toBeInTheDocument();
    expect(within(table().getByRole('row', { name: /Z900002/ })).getByText('Sem v\u00ednculo')).toBeVisible();
    expect(mocks.fetchMappings).toHaveBeenCalledWith(cidade, expect.any(AbortSignal));

    fireEvent.click(button);
    const detail = within(await screen.findByRole('dialog', { name: 'V\u00ednculo do ID 47001' }));
    expect(detail.getByText('PESSOA A COMPLETA')).toBeVisible();
    expect(detail.getByText('Associado ao cadastro')).toBeVisible();
  });

  it('finds technicians by an imported ID and distinguishes a pending link', async () => {
    show();
    await tableReady();
    fireEvent.change(screen.getByRole('textbox', { name: /Buscar t.cnico/ }), { target: { value: '47003' } });
    expect(table().queryByRole('row', { name: /Z900002/ })).not.toBeInTheDocument();
    fireEvent.click(table().getByRole('button', { name: 'Conferir v\u00ednculo do ID 47003' }));
    const detail = within(await screen.findByRole('dialog', { name: 'V\u00ednculo do ID 47003' }));
    expect(detail.getByText('Cadastro pendente')).toBeVisible();
  });

  it('keeps the technician table available when links cannot be loaded', async () => {
    mocks.fetchMappings.mockRejectedValue(new Error('IDs indispon\u00edveis'));
    show();
    expect(await screen.findByText('IDs indispon\u00edveis')).toBeVisible();
    const row = within(await screen.findByRole('row', { name: /Z900001/ }));
    expect(row.getByText('Indispon\u00edvel')).toBeVisible();
    expect(row.queryByText('Sem v\u00ednculo')).not.toBeInTheDocument();
  });

  it('does not request links when an approved admin is not present', async () => {
    mocks.auth.mockReturnValue({ profile: { id: 'tech-fixture', role: 'tecnico', status_aprovacao: 'aprovado' } });
    show();
    const row = within(await screen.findByRole('row', { name: /Z900001/ }));
    expect(row.getByText('Indispon\u00edvel')).toBeVisible();
    expect(mocks.fetchMappings).not.toHaveBeenCalled();
  });
});

async function tableReady() {
  const view = within(await screen.findByRole('table'));
  await view.findByRole('button', { name: 'Conferir v\u00ednculo do ID 47001' });
}
