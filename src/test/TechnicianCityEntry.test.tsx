import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import type { Profile } from '@/types/database';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn(), ilike: vi.fn(), abortSignal: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: mocks.auth,
}));
vi.mock('@/contexts/NotificationsContext', () => ({
  NotificationsProvider: ({ children }: { children: React.ReactNode }) => children,
  useNotifications: () => ({ unreadCount: 0 }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }));
vi.mock('@/pages/Dashboard', async () => {
  const { useCity } = await import('@/contexts/CityContext');
  const { default: DashboardHeader } = await import('@/components/DashboardHeader');
  return {
    default: function TestDashboard() {
      const { selectedCity } = useCity();
      return <><DashboardHeader /><h1>Painel: {selectedCity}</h1></>;
    },
  };
});

let nextId = 0;
function signIn(overrides: Partial<Profile> = {}) {
  const profile: Profile = {
    id: 'fixture-' + ++nextId, nome: 'Conta de teste', email: 'conta@example.invalid',
    status_aprovacao: 'aprovado', role: 'tecnico', login_tecnico: ' z000123 ',
    cidade_permitida: null, created_at: '2026-12-01', ...overrides,
  };
  mocks.auth.mockReturnValue({ user: { id: profile.id }, profile, loading: false, profileLoading: false, signOut: vi.fn() });
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/selecionar-cidade');
  mocks.ilike.mockReturnThis();
  mocks.from.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    ilike: mocks.ilike,
    abortSignal: mocks.abortSignal,
  });
});

describe('technician city entry', () => {
  it('waits for the active directory and opens the technician city instead of a previously selected city', async () => {
    let resolveDirectory!: (value: { data: { cidade: string }[]; error: null }) => void;
    mocks.abortSignal.mockReturnValue(new Promise((resolve) => { resolveDirectory = resolve; }));
    localStorage.setItem('technet_selected_city', 'RECIFE');
    signIn();
    render(<App />);

    expect(screen.queryByRole('heading', { name: 'Selecionar cidade' })).not.toBeInTheDocument();
    await act(async () => resolveDirectory({ data: [{ cidade: 'NATAL/PARNAMIRIM' }], error: null }));
    expect(await screen.findByRole('heading', { name: 'Painel: NATAL/PARNAMIRIM' })).toBeVisible();
    expect(location.pathname).toBe('/dashboard');
    expect(screen.queryByTitle('Trocar cidade')).not.toBeInTheDocument();
    expect(mocks.from).toHaveBeenCalledWith('dados_tecnicos');
    expect(mocks.ilike).toHaveBeenCalledWith('login', 'Z000123');
    expect(localStorage.getItem('technet_selected_city')).toBe('RECIFE');
  });

  it('uses an explicitly assigned city without querying the directory', async () => {
    signIn({ cidade_permitida: 'MOSSOR\u00d3' });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Painel: MOSSOR\u00d3' })).toBeVisible();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it.each([
    { data: [], error: null },
    { data: [{ cidade: 'RECIFE' }, { cidade: 'FORTALEZA' }], error: null },
    { data: null, error: { message: 'Unavailable' } },
  ])('keeps manual selection when there is no single confirmed city: %j', async (response) => {
    signIn();
    mocks.abortSignal.mockResolvedValue(response);
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Selecionar cidade' })).toBeVisible();
    expect(location.pathname).toBe('/selecionar-cidade');
  });

  it.each(['admin', 'user'] as const)('keeps city selection for the %s role', async (role) => {
    signIn({ role, cidade_permitida: 'RECIFE' });
    render(<App />);
    fireEvent.click(await screen.findByRole('heading', { name: 'FORTALEZA' }));
    expect(await screen.findByRole('heading', { name: 'Painel: FORTALEZA' })).toBeVisible();
    expect(screen.getByTitle('Trocar cidade')).toBeVisible();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('does not look up or open a city for a pending technician', async () => {
    signIn({ status_aprovacao: 'pendente', cidade_permitida: 'RECIFE' });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Acesso Pendente' })).toBeVisible();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
