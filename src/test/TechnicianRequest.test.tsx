import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TechnicianRequestDialog } from '@/components/TechnicianRequestDialog';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import type { SolicitacaoAcesso } from '@/types/database';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  profile: vi.fn(),
  request: vi.fn(),
  rpc: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: mocks.getSession, onAuthStateChange: mocks.onAuthStateChange },
    from: (table: string) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: table === 'profiles' ? mocks.profile : mocks.request,
      upsert: mocks.upsert,
    }),
    rpc: mocks.rpc,
  },
}));

const user = {
  id: 'fixture-requester',
  email: 'conta@example.invalid',
  user_metadata: { nome: 'Pessoa Exemplo', role_solicitado: 'tecnico', login_tecnico: null },
};
const rejected: SolicitacaoAcesso = {
  id: 'fixture-request',
  user_id: user.id,
  nome: user.user_metadata.nome,
  email: user.email,
  role_solicitado: 'user',
  login_tecnico: null,
  status: 'rejeitado',
  created_at: '2026-12-01T12:00:00Z',
};

function RequestGate() {
  const { canResubmitTechnicianRequest, loading, profile, profileLoading } = useAuth();
  if (loading || profileLoading) return null;
  return (
    <>
      <output aria-label="Estado do pedido">{profile?.status_aprovacao}</output>
      {canResubmitTechnicianRequest && <TechnicianRequestDialog rejected={profile?.status_aprovacao === 'rejeitado'} />}
    </>
  );
}

const show = () => render(<AuthProvider><RequestGate /></AuthProvider>);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mocks.getSession.mockResolvedValue({ data: { session: { user } }, error: null });
  mocks.profile.mockResolvedValue({ data: null, error: null });
  mocks.request.mockResolvedValue({ data: rejected, error: null });
});

describe('Reenvio de solicitacao de tecnico', () => {
  it('lets the authenticated requester enter a login and send a new pending request', async () => {
    mocks.rpc.mockImplementation(async () => {
      mocks.request.mockResolvedValue({
        data: { ...rejected, role_solicitado: 'tecnico', status: 'pendente', login_tecnico: 'Z000123' },
        error: null,
      });
      return { data: true, error: null };
    });

    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Reenviar como t\u00e9cnico' }));
    const dialog = within(screen.getByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'Enviar solicita\u00e7\u00e3o' });
    expect(submit).toBeDisabled();

    const login = dialog.getByRole('textbox', { name: 'Login do t\u00e9cnico' });
    expect(login).toBeRequired();
    fireEvent.change(login, { target: { value: ' z000123 ' } });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByRole('status', { name: 'Estado do pedido' })).toHaveTextContent('pendente'));
    expect(mocks.rpc).toHaveBeenCalledWith('reenviar_solicitacao_tecnico', { p_login_tecnico: 'Z000123' });
    expect(screen.queryByRole('button', { name: /como t.cnico/ })).not.toBeInTheDocument();
  });

  it('offers a new request when an old technician account has no login and no stored request', async () => {
    mocks.request.mockResolvedValue({ data: null, error: null });
    show();
    expect(await screen.findByRole('button', { name: 'Solicitar como t\u00e9cnico' })).toBeVisible();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('does not reopen a revoked profile', async () => {
    mocks.profile.mockResolvedValue({ data: { id: user.id, status_aprovacao: 'rejeitado', role: 'tecnico' }, error: null });
    show();
    expect(await screen.findByRole('status', { name: 'Estado do pedido' })).toHaveTextContent('rejeitado');
    expect(screen.queryByRole('button', { name: /como t.cnico/ })).not.toBeInTheDocument();
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('allows a requester with a pending standard request to send their missing technician login', async () => {
    mocks.request.mockResolvedValue({ data: { ...rejected, status: 'pendente' }, error: null });
    show();
    expect(await screen.findByRole('button', { name: 'Solicitar como t\u00e9cnico' })).toBeVisible();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
