import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import Admin from '@/pages/Admin';

const mocks = vi.hoisted(() => {
  const profile = { id: 'admin-fixture', role: 'admin', status_aprovacao: 'aprovado' };
  return { auth: { profile }, from: vi.fn() };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/components/DashboardHeader', () => ({ default: () => <header>Painel</header> }));
vi.mock('@/components/admin/SupervisorManagementTab', () => ({ default: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: mocks.from } }));

it('filters approved users by name together with their role, ignoring accents and case', async () => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  const users = [
    { id: '1', nome: 'Jo\u00e3o T\u00e9cnico', role: 'tecnico' },
    { id: '2', nome: 'Jo\u00e3o Administrador', role: 'admin' },
    { id: '3', nome: 'Maria T\u00e9cnica', role: 'tecnico' },
  ].map((user) => ({ ...user, email: user.id + '@example.invalid', status_aprovacao: 'aprovado', created_at: '2026-12-01' }));
  mocks.from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({ data: table === 'profiles' ? users : [], error: null }),
  }));

  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Admin /></MemoryRouter>);
  fireEvent.keyDown(screen.getByRole('tab', { name: /Aprovados/ }), { key: 'Enter' });
  const search = await screen.findByRole('searchbox', { name: 'Buscar por nome' });
  fireEvent.change(search, { target: { value: ' JOAO ' } });
  const table = within(screen.getByRole('table'));
  expect(table.getByText('Jo\u00e3o T\u00e9cnico')).toBeVisible();
  expect(table.getByText('Jo\u00e3o Administrador')).toBeVisible();
  expect(table.queryByText('Maria T\u00e9cnica')).not.toBeInTheDocument();

  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Tipo de acesso' }), { key: 'Enter' });
  fireEvent.keyDown(await screen.findByRole('option', { name: 'T\u00e9cnico (2)' }), { key: 'Enter' });
  expect(table.getByText('Jo\u00e3o T\u00e9cnico')).toBeVisible();
  expect(table.queryByText('Jo\u00e3o Administrador')).not.toBeInTheDocument();
  expect(screen.getByText('Todos: 3')).toBeVisible();

  fireEvent.change(search, { target: { value: 'inexistente' } });
  expect(screen.getByText(/Nenhum usu.rio aprovado para os filtros selecionados/)).toBeVisible();
});
