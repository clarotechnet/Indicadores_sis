import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { addMonths, format, parseISO } from 'date-fns';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  fetch: vi.fn(),
  fetchSupervisors: vi.fn(),
  sync: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mocks.auth }));
vi.mock('@/contexts/CityContext', () => ({
  useCity: () => ({ selectedCity: 'NATAL/PARNAMIRIM' }),
}));
vi.mock('@/components/DashboardHeader', () => ({ default: () => <header>Painel</header> }));
vi.mock('@/lib/escalasQueries', () => ({
  fetchScheduleMonth: mocks.fetch,
  fetchScheduleSupervisorAssignments: mocks.fetchSupervisors,
  syncSchedules: mocks.sync,
}));

import Escalas from '@/pages/Escalas';

const month = format(new Date(), 'yyyy-MM');
const rows = [
  {
    id: 1,
    mes: `${month}-01`,
    nome: 'MEU TECNICO',
    login_origem: 'Z123',
    login_tecnico: 'Z123',
    pessoa_chave: 'own',
    cidade: 'NATAL/PARNAMIRIM',
    setor: 'vt',
    dias: { [`${month}-01`]: 'M. 1' },
    cargo: 'Técnico',
    folga_fixa: 'Quarta',
    ciclo: '5×2',
    vinculo_status: 'vinculado',
  },
  {
    id: 2,
    mes: `${month}-01`,
    nome: 'OUTRO TECNICO',
    login_origem: 'Z456',
    login_tecnico: 'Z456',
    pessoa_chave: 'other',
    cidade: 'NATAL/PARNAMIRIM',
    setor: 'vt',
    dias: { [`${month}-01`]: 'Folga' },
    cargo: 'Técnico',
    folga_fixa: 'Terça',
    ciclo: '5×2',
    vinculo_status: 'vinculado',
  },
];
const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Escalas />
    </QueryClientProvider>,
  );

const choose = async (filter: string, value: string) => {
  const trigger = screen.getByRole('combobox', { name: filter, exact: true });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.keyDown(await screen.findByRole('option', { name: value, exact: true }), {
    key: 'Enter',
  });
};

const dayButton = (day = '01') =>
  screen.findByRole('button', {
    name: new RegExp(`^${format(parseISO(`${month}-${day}`), 'dd/MM/yyyy')}:`),
  });

const openDay = async (day = '01') => {
  fireEvent.click(await dayButton(day));
  return screen.findByRole('dialog');
};

const closeDay = async () => {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  vi.clearAllMocks();
  mocks.auth.mockReturnValue({
    profile: {
      id: 'example',
      role: 'admin',
      status_aprovacao: 'aprovado',
      nome: 'EXEMPLO',
      login_tecnico: null,
    },
  });
  mocks.fetch.mockResolvedValue({
    rows,
    snapshot: { mes: `${month}-01`, revisao: 1, atualizado_em: `${month}-01T10:00:00Z` },
  });
  mocks.fetchSupervisors.mockResolvedValue([
    { login: 'Z123', cidade: 'NATAL/PARNAMIRIM', supervisor: 'SUPERVISOR A' },
    { login: 'Z456', cidade: 'NATAL/PARNAMIRIM', supervisor: 'SUPERVISOR B' },
    { login: 'Z456', cidade: 'RECIFE', supervisor: 'SUPERVISOR RECIFE' },
  ]);
});

describe('monthly schedule page', () => {
  it('shows only the linked technician and hides team filters', async () => {
    mocks.auth.mockReturnValue({
      profile: {
        id: 'technician',
        role: 'tecnico',
        status_aprovacao: 'aprovado',
        nome: 'EXEMPLO',
        login_tecnico: 'z123',
      },
    });
    show();
    await dayButton();
    expect(screen.queryByRole('tab', { name: 'Equipe' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Pessoa', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Supervisor', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atualizar escalas' })).not.toBeInTheDocument();
    const details = within(await openDay());
    expect(details.getByText('MEU TECNICO', { exact: true })).toBeInTheDocument();
    expect(details.queryByText('OUTRO TECNICO', { exact: true })).not.toBeInTheDocument();
    expect(details.getByRole('tab', { name: 'Trabalhando 1' })).toBeInTheDocument();
    expect(mocks.fetchSupervisors).not.toHaveBeenCalled();
  });
  it('shows work and rest counts and opens the roster for the activated day', async () => {
    show();
    const first = await dayButton();
    const second = await dayButton('02');
    expect(within(first).getByText('trabalhando', { exact: true })).toBeInTheDocument();
    expect(first).toHaveAccessibleName(/1 trabalhando; 1 de folga/);
    expect(second).toHaveAccessibleName(/0 trabalhando; 0 de folga/);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(second).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const details = within(await openDay());
    expect(details.getByRole('tab', { name: 'Trabalhando 1' })).toBeInTheDocument();
    const off = details.getByRole('tab', { name: 'De folga 1' });
    fireEvent.keyDown(off, { key: 'Enter' });
    expect(details.getByText('OUTRO TECNICO')).toBeInTheDocument();
    expect(details.queryByText('MEU TECNICO')).not.toBeInTheDocument();

    await closeDay();
    await waitFor(() => expect(first).toHaveFocus());
    const nextDetails = within(await openDay('02'));
    expect(nextDetails.getByRole('tab', { name: 'Trabalhando 0' })).toBeInTheDocument();
    expect(nextDetails.getByRole('tab', { name: 'De folga 0' })).toBeInTheDocument();
    expect(nextDetails.getByRole('tab', { name: 'Outros 2' })).toBeInTheDocument();
  });
  it('filters the daily details, team table and person options by supervisor', async () => {
    show();
    await dayButton();
    await choose('Supervisor', 'SUPERVISOR A');

    const details = within(await openDay());
    expect(details.getByText('MEU TECNICO')).toBeInTheDocument();
    expect(details.queryByText('OUTRO TECNICO')).not.toBeInTheDocument();
    await closeDay();
    const person = screen.getByRole('combobox', { name: 'Pessoa', exact: true });
    fireEvent.keyDown(person, { key: 'Enter' });
    expect(await screen.findByRole('option', { name: /MEU TECNICO/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /OUTRO TECNICO/ })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Equipe' }), { key: 'Enter' });
    const team = await screen.findByRole('table');
    expect(within(team).getAllByRole('row')).toHaveLength(2);
    expect(within(team).getByText('MEU TECNICO')).toBeInTheDocument();
    await choose('Supervisor', 'Todos');
    expect(within(team).getAllByRole('row')).toHaveLength(3);
  });
  it('keeps unresolved assignments visible under Sem supervisor', async () => {
    mocks.fetch.mockResolvedValueOnce({
      rows: [
        ...rows,
        {
          ...rows[0],
          id: 3,
          nome: 'AUXILIAR',
          login_tecnico: null,
          vinculo_status: 'ambiguo',
          pessoa_chave: 'assistant',
        },
      ],
      snapshot: null,
    });
    show();
    await dayButton();
    await choose('Supervisor', 'Sem supervisor');
    const details = within(await openDay());
    expect(details.getByText('AUXILIAR')).toBeInTheDocument();
    expect(details.queryByText('MEU TECNICO')).not.toBeInTheDocument();
  });
  it('keeps the calendar usable when the supervisor directory is unavailable', async () => {
    mocks.fetchSupervisors.mockRejectedValueOnce(new Error('Network error'));
    show();
    await dayButton();
    expect(screen.getByRole('combobox', { name: 'Supervisor' })).toBeDisabled();
    expect(screen.getByRole('tab', { name: 'Calendário' })).toBeInTheDocument();
  });
  it('allows administrators to see the team and recover from a search with no results', async () => {
    show();
    await dayButton();
    fireEvent.change(screen.getByLabelText('Buscar pessoa'), {
      target: { value: 'does not exist' },
    });
    expect(screen.getByText('Nenhuma escala encontrada')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar pessoa'), { target: { value: '' } });
    expect(await dayButton()).toHaveAccessibleName(/1 trabalhando; 1 de folga/);
    expect(screen.getByRole('tab', { name: 'Equipe' })).toBeInTheDocument();
  });
  it('changes the month requested when navigating the calendar', async () => {
    show();
    await dayButton();
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await waitFor(() =>
      expect(mocks.fetch).toHaveBeenLastCalledWith(
        format(addMonths(new Date(), -1), 'yyyy-MM'),
        expect.any(AbortSignal),
      ),
    );
  });
  it('does not query schedules for the standard role', () => {
    mocks.auth.mockReturnValue({
      profile: { id: 'standard', role: 'user', status_aprovacao: 'aprovado' },
    });
    show();
    expect(
      screen.getByText('A consulta de escalas está disponível para administradores e técnicos.'),
    ).toBeInTheDocument();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.fetchSupervisors).not.toHaveBeenCalled();
  });
  it('does not query all schedules when the technician has no linked login', () => {
    mocks.auth.mockReturnValue({
      profile: {
        id: 'missing',
        role: 'tecnico',
        status_aprovacao: 'aprovado',
        login_tecnico: null,
      },
    });
    show();
    expect(
      screen.getByText(/Seu perfil ainda não tem login técnico vinculado/),
    ).toBeInTheDocument();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
