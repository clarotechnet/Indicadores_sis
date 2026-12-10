import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import Cadastro from '@/pages/Cadastro';

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: mocks.signUp,
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    from: () => ({ upsert: mocks.upsert }),
  },
}));

const email = 'conta@example.invalid';
const password = 'senha-teste';
const name = 'Pessoa de teste';

function showCadastro() {
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider><Cadastro /></AuthProvider>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Senha', { exact: true }), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: password } });
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mocks.signUp.mockResolvedValue({ data: { user: { id: 'fixture-user' } }, error: null });
  mocks.upsert.mockResolvedValue({ error: null });
});

describe('Cadastro', () => {
  it('requires the technician login before submission and saves its normalized value', async () => {
    showCadastro();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Tipo de acesso' }), { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('option', { name: 'T\u00e9cnico' }), { key: 'Enter' });

    const input = screen.getByRole('textbox', { name: 'Login do t\u00e9cnico' });
    const submit = screen.getByRole('button', { name: 'Cadastrar' });
    expect(input).toBeRequired();
    expect(screen.getByText('Obrigat\u00f3rio')).toBeVisible();
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: '   ' } });
    expect(submit).toBeDisabled();
    expect(mocks.signUp).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '  z000123  ' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(await screen.findByText('Cadastro realizado!')).toBeVisible();
    expect(mocks.signUp).toHaveBeenCalledOnce();
    expect(mocks.signUp).toHaveBeenCalledWith(expect.objectContaining({
      email,
      options: expect.objectContaining({
        data: { nome: name, role_solicitado: 'tecnico', login_tecnico: 'Z000123' },
      }),
    }));
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ role_solicitado: 'tecnico', login_tecnico: 'Z000123', status: 'pendente' }),
      expect.anything(),
    );
  });

  it('does not call Supabase Auth for a technician signup without a login', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      const { error } = await result.current.signUp(email, password, name, { roleSolicitado: 'tecnico', loginTecnico: ' ' });
      expect(error?.message).toContain('Informe o login do t\u00e9cnico');
    });
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('keeps the standard signup available without a technician login', async () => {
    showCadastro();
    expect(screen.queryByRole('textbox', { name: 'Login do t\u00e9cnico' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));

    expect(await screen.findByText('Cadastro realizado!')).toBeVisible();
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ role_solicitado: 'user', login_tecnico: null, status: 'pendente' }),
      expect.anything(),
    );
  });
});
