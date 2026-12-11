import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import DashboardHeader from '@/components/DashboardHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SupervisorManagementTab from '@/components/admin/SupervisorManagementTab';
import { CheckCircle, XCircle, Clock, Users, Loader2, ArrowLeft, UserPlus, ShieldCheck, Settings, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { Profile, StatusAprovacao, SolicitacaoAcesso, UserRole } from '@/types/database';
import { USER_ROLE_LABELS } from '@/types/database';

const statusConfig: Record<StatusAprovacao, { label: string; variant: 'default' | 'destructive' | 'secondary' | 'outline' }> = {
  pendente: { label: 'Pendente', variant: 'secondary' },
  aprovado: { label: 'Aprovado', variant: 'default' },
  rejeitado: { label: 'Rejeitado', variant: 'destructive' },
};

const ROLE_ORDER = ['admin', 'tecnico', 'user'];
const nameKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

const getRoleLabel = (role: string) =>
  USER_ROLE_LABELS[role as UserRole] ??
  role
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const Admin = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<Profile[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoAcesso[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSolicitacoes, setLoadingSolicitacoes] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, UserRole>>({});
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userNameSearch, setUserNameSearch] = useState('');

  const userRoleStats = React.useMemo(() => {
    const counts = new Map<string, number>();

    users.forEach((user) => {
      const role = String(user.role || 'outros');
      counts.set(role, (counts.get(role) || 0) + 1);
    });

    return [...counts.entries()]
      .map(([role, count]) => ({ role, count, label: getRoleLabel(role) }))
      .sort((a, b) => {
        const aIndex = ROLE_ORDER.indexOf(a.role);
        const bIndex = ROLE_ORDER.indexOf(b.role);
        if (aIndex !== -1 || bIndex !== -1) {
          return (aIndex === -1 ? ROLE_ORDER.length : aIndex) - (bIndex === -1 ? ROLE_ORDER.length : bIndex);
        }
        return a.label.localeCompare(b.label, 'pt-BR');
      });
  }, [users]);

  const filteredUsers = React.useMemo(() => {
    const name = nameKey(userNameSearch);
    return users.filter((user) =>
      (userRoleFilter === 'all' || String(user.role) === userRoleFilter) && nameKey(user.nome).includes(name),
    );
  }, [userNameSearch, userRoleFilter, users]);

  useEffect(() => {
    if (profile?.role !== 'admin') {
      navigate('/selecionar-cidade');
      return;
    }

    void fetchUsers();
    void fetchSolicitacoes();
  }, [profile, navigate]);

  const fetchUsers = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('status_aprovacao', 'aprovado')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Erro ao carregar usuários:', error);
      toast.error('Não foi possível carregar os usuários aprovados.');
      setUsers([]);
    } else {
      setUsers((data as Profile[]) || []);
    }
    setLoading(false);
  };

  const fetchSolicitacoes = async () => {
    setLoadingSolicitacoes(true);
    const { data, error } = await supabase
      .from('solicitacoes_acesso')
      .select('*')
      .eq('status', 'pendente')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Erro ao carregar solicitações:', error);
      toast.error('Não foi possível carregar as solicitações de acesso.');
      setSolicitacoes([]);
      setSelectedRoles({});
      setLoadingSolicitacoes(false);
      return;
    }
    const items = (data as SolicitacaoAcesso[]) || [];
    setSolicitacoes(items);
    const roles: Record<string, UserRole> = {};
    items.forEach((s) => { roles[s.id] = s.role_solicitado ?? 'user'; });
    setSelectedRoles(roles);
    setLoadingSolicitacoes(false);
  };

  const aprovarSolicitacao = async (solicitacao: SolicitacaoAcesso) => {
    setUpdating(solicitacao.id);
    const role = selectedRoles[solicitacao.id] || 'user';
    const loginTecnico = solicitacao.login_tecnico?.trim().toUpperCase() || null;

    if (role === 'tecnico' && !loginTecnico) {
      toast.error('Informe o login do técnico antes de aprovar este perfil.');
      setUpdating(null);
      return;
    }

    const { error: insertError } = await supabase.from('profiles').upsert(
      {
        id: solicitacao.user_id,
        nome: solicitacao.nome,
        email: solicitacao.email,
        status_aprovacao: 'aprovado',
        cidade_permitida: null,
        role,
        login_tecnico: role === 'tecnico' ? loginTecnico : null,
      },
      { onConflict: 'id' }
    );
    if (insertError) {
      toast.error(`Falha ao aprovar usuário: ${insertError.message}`);
      setUpdating(null);
      return;
    }
    const { error: deleteError } = await supabase.from('solicitacoes_acesso').delete().eq('id', solicitacao.id);
    if (deleteError) toast.error(`Usuário aprovado, mas falhou ao remover solicitação: ${deleteError.message}`);
    await fetchUsers();
    await fetchSolicitacoes();
    toast.success('Solicitação aprovada com sucesso.');
    setUpdating(null);
  };

  const rejeitarSolicitacao = async (solicitacao: SolicitacaoAcesso) => {
    setUpdating(solicitacao.id);
    const { error } = await supabase.from('solicitacoes_acesso').update({ status: 'rejeitado' }).eq('id', solicitacao.id);
    if (error) {
      toast.error(`Falha ao rejeitar solicitação: ${error.message}`);
      setUpdating(null);
      return;
    }
    await fetchSolicitacoes();
    toast.success('Solicitação rejeitada.');
    setUpdating(null);
  };

  const updateUserRole = async (user: Profile, role: UserRole) => {
    if (role === 'tecnico' && !user.login_tecnico?.trim()) {
      toast.error('Este usuário não tem login técnico vinculado. Atualize o banco com o login antes de mudar para Técnico.');
      return;
    }

    const userId = user.id;
    setUpdating(userId);
    const { error } = await supabase.from('profiles').update({ role }).eq('id', userId);
    if (error) {
      toast.error(`Falha ao atualizar nível de acesso: ${error.message}`);
      setUpdating(null);
      return;
    }
    await fetchUsers();
    toast.success('Nível de acesso atualizado.');
    setUpdating(null);
  };

  const revogarAcesso = async (user: Profile) => {
    setUpdating(user.id);

    const { data, error } = await supabase
      .from('profiles')
      .update({ status_aprovacao: 'rejeitado' })
      .eq('id', user.id)
      .select('id')
      .maybeSingle();

    if (error || !data) {
      toast.error(`Falha ao revogar acesso: ${error?.message || 'usuário não encontrado.'}`);
      setUpdating(null);
      return;
    }

    setUsers((current) => current.filter((item) => item.id !== user.id));
    toast.success('Acesso revogado com sucesso.');
    setUpdating(null);
  };

  const pendentes = solicitacoes.filter((s) => s.status === 'pendente').length;

  // Mobile card view for solicitações
  const SolicitacaoCard = ({ sol }: { sol: SolicitacaoAcesso }) => (
    <div className="border border-border rounded-lg p-3 space-y-2">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="font-medium text-sm text-foreground truncate">{sol.nome}</p>
          <p className="text-xs text-muted-foreground truncate">{sol.email}</p>
          {sol.login_tecnico && (
            <p className="text-xs text-muted-foreground truncate">Login técnico: {sol.login_tecnico}</p>
          )}
        </div>
        <Badge
          variant={sol.status === 'pendente' ? 'secondary' : sol.status === 'aprovado' ? 'default' : 'destructive'}
          className="shrink-0 ml-2"
        >
          {sol.status === 'pendente' && <Clock className="h-3 w-3 mr-1" />}
          {sol.status.charAt(0).toUpperCase() + sol.status.slice(1)}
        </Badge>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{new Date(sol.created_at).toLocaleDateString('pt-BR')}</span>
        {sol.status === 'pendente' && (
          <Select
            value={selectedRoles[sol.id] || 'user'}
            onValueChange={(val) => setSelectedRoles((prev) => ({ ...prev, [sol.id]: val as UserRole }))}
          >
            <SelectTrigger className="h-7 w-28 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">Padrão</SelectItem>
              <SelectItem value="tecnico">Técnico</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
      {sol.status === 'pendente' && (
        <div className="flex gap-2">
          {updating === sol.id ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => aprovarSolicitacao(sol)}>
                <CheckCircle className="h-3 w-3" /> Aprovar
              </Button>
              <Button size="sm" variant="outline" className="flex-1 h-8 text-xs" onClick={() => rejeitarSolicitacao(sol)}>
                <XCircle className="h-3 w-3" /> Rejeitar
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );

  // Mobile card view for users
  const UserCard = ({ user }: { user: Profile }) => (
    <div className="border border-border rounded-lg p-3 space-y-2">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="font-medium text-sm text-foreground truncate">{user.nome}</p>
          <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          {user.login_tecnico && (
            <p className="text-xs text-muted-foreground truncate">Login técnico: {user.login_tecnico}</p>
          )}
        </div>
        <Badge variant={statusConfig[user.status_aprovacao].variant} className="shrink-0 ml-2">
          {statusConfig[user.status_aprovacao].label}
        </Badge>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{new Date(user.created_at).toLocaleDateString('pt-BR')}</span>
        {updating === user.id ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Select value={user.role} onValueChange={(val) => updateUserRole(user, val as UserRole)}>
            <SelectTrigger className="h-7 w-28 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">Padrão</SelectItem>
              <SelectItem value="tecnico">Técnico</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
      {user.status_aprovacao !== 'rejeitado' && user.id !== profile?.id && (
        <Button
          size="sm"
          variant="outline"
          className="w-full h-8 text-xs"
          disabled={updating === user.id}
          onClick={() => void revogarAcesso(user)}
        >
          <XCircle className="h-3 w-3" /> Revogar Acesso
        </Button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader />
      <main className="dashboard-container flex flex-col gap-4 sm:gap-5">
        <div className="flex items-center gap-2 sm:gap-4 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Voltar</span>
          </Button>
          <h2 className="text-lg sm:text-2xl font-display font-bold text-foreground flex items-center gap-2">
            <Settings className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
            Configurações
          </h2>
          {pendentes > 0 && (
            <Badge variant="destructive" className="text-xs sm:text-sm">
              {pendentes} pendente{pendentes > 1 ? 's' : ''}
            </Badge>
          )}
        </div>

        <Tabs defaultValue="solicitacoes">
          <TabsList>
            <TabsTrigger value="solicitacoes" className="gap-1 text-xs sm:text-sm">
              <UserPlus className="h-4 w-4" />
              <span className="hidden sm:inline">Solicitações</span>
              <span className="sm:hidden">Solic.</span>
              {pendentes > 0 && (
                <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                  {pendentes}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="usuarios" className="gap-1 text-xs sm:text-sm">
              <ShieldCheck className="h-4 w-4" />
              <span className="hidden sm:inline">Usuários Aprovados</span>
              <span className="sm:hidden">Aprovados</span>
            </TabsTrigger>
            <TabsTrigger value="tecnicos" className="gap-1 text-xs sm:text-sm">
              <Users className="h-4 w-4" />
              <span>Técnicos</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="solicitacoes">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-base sm:text-lg">Solicitações de Acesso</CardTitle>
              </CardHeader>
              <CardContent>
                {loadingSolicitacoes ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : solicitacoes.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    Nenhuma solicitação pendente.
                  </div>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="space-y-3 sm:hidden">
                      {solicitacoes.map((sol) => <SolicitacaoCard key={sol.id} sol={sol} />)}
                    </div>
                    {/* Desktop table */}
                    <div className="hidden sm:block overflow-x-auto -mx-6">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Nome</TableHead>
                            <TableHead>E-mail</TableHead>
                            <TableHead>Login técnico</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Tipo de Acesso</TableHead>
                            <TableHead>Data</TableHead>
                            <TableHead className="text-right">Ações</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {solicitacoes.map((sol) => (
                            <TableRow key={sol.id}>
                              <TableCell className="font-medium">{sol.nome}</TableCell>
                              <TableCell className="text-muted-foreground">{sol.email}</TableCell>
                              <TableCell className="text-muted-foreground text-sm">{sol.login_tecnico || '-'}</TableCell>
                              <TableCell>
                                <Badge variant={sol.status === 'pendente' ? 'secondary' : sol.status === 'aprovado' ? 'default' : 'destructive'}>
                                  {sol.status === 'pendente' && <Clock className="h-3 w-3 mr-1" />}
                                  {sol.status === 'aprovado' && <CheckCircle className="h-3 w-3 mr-1" />}
                                  {sol.status === 'rejeitado' && <XCircle className="h-3 w-3 mr-1" />}
                                  {sol.status.charAt(0).toUpperCase() + sol.status.slice(1)}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {sol.status === 'pendente' ? (
                                  <Select
                                    value={selectedRoles[sol.id] || 'user'}
                                    onValueChange={(val) => setSelectedRoles((prev) => ({ ...prev, [sol.id]: val as UserRole }))}
                                  >
                                    <SelectTrigger className="w-32 h-8"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="user">Padrão</SelectItem>
                                      <SelectItem value="tecnico">Técnico</SelectItem>
                                      <SelectItem value="admin">Admin</SelectItem>
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <span>{USER_ROLE_LABELS[sol.role_solicitado] ?? 'Padrão'}</span>
                                )}
                              </TableCell>
                              <TableCell className="text-muted-foreground text-sm">{new Date(sol.created_at).toLocaleDateString('pt-BR')}</TableCell>
                              <TableCell className="text-right space-x-2">
                                {updating === sol.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin inline" />
                                ) : sol.status === 'pendente' ? (
                                  <>
                                    <Button size="sm" variant="outline" onClick={() => aprovarSolicitacao(sol)}>
                                      <CheckCircle className="h-3 w-3" /> Aprovar
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => rejeitarSolicitacao(sol)}>
                                      <XCircle className="h-3 w-3" /> Rejeitar
                                    </Button>
                                  </>
                                ) : (
                                  <span className="text-sm text-muted-foreground">—</span>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="usuarios">
            <Card className="shadow-sm">
              <CardHeader className="gap-3">
                <CardTitle className="text-base sm:text-lg">Usuários com Acesso</CardTitle>
                {!loading && (
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary">Todos: {users.length}</Badge>
                    {userRoleStats.map((item) => (
                      <Badge key={item.role} variant="outline">
                        {item.label}: {item.count}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : (
                  <>
                    <div className="mb-4 grid max-w-2xl gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(11rem,14rem)]">
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-user-name">Buscar por nome</Label>
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="admin-user-name" type="search" className="pl-9" placeholder="Nome do usuário"
                            value={userNameSearch} onChange={(event) => setUserNameSearch(event.currentTarget.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-user-role">Tipo de acesso</Label>
                        <Select value={userRoleFilter} onValueChange={setUserRoleFilter}>
                          <SelectTrigger id="admin-user-role">
                            <SelectValue placeholder="Todos os tipos" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Todos ({users.length})</SelectItem>
                            {userRoleStats.map((item) => (
                              <SelectItem key={item.role} value={item.role}>
                                {item.label} ({item.count})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {filteredUsers.length === 0 ? (
                      <div className="py-12 text-center text-muted-foreground">
                        Nenhum usuário aprovado para os filtros selecionados.
                      </div>
                    ) : (
                      <>
                        {/* Mobile cards */}
                        <div className="space-y-3 sm:hidden">
                          {filteredUsers.map((user) => <UserCard key={user.id} user={user} />)}
                        </div>
                        {/* Desktop table */}
                        <div className="hidden sm:block overflow-x-auto -mx-6">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Nome</TableHead>
                                <TableHead>E-mail</TableHead>
                                <TableHead>Login técnico</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Tipo</TableHead>
                                <TableHead>Data</TableHead>
                                <TableHead className="text-right">Ações</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {filteredUsers.map((user) => (
                                <TableRow key={user.id}>
                                  <TableCell className="font-medium">{user.nome}</TableCell>
                                  <TableCell className="text-muted-foreground">{user.email}</TableCell>
                                  <TableCell className="text-muted-foreground text-sm">{user.login_tecnico || '-'}</TableCell>
                                  <TableCell>
                                    <Badge variant={statusConfig[user.status_aprovacao].variant}>
                                      {user.status_aprovacao === 'pendente' && <Clock className="h-3 w-3 mr-1" />}
                                      {user.status_aprovacao === 'aprovado' && <CheckCircle className="h-3 w-3 mr-1" />}
                                      {user.status_aprovacao === 'rejeitado' && <XCircle className="h-3 w-3 mr-1" />}
                                      {statusConfig[user.status_aprovacao].label}
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    {updating === user.id ? (
                                      <Loader2 className="h-4 w-4 animate-spin inline" />
                                    ) : (
                                      <Select value={user.role} onValueChange={(val) => updateUserRole(user, val as UserRole)}>
                                        <SelectTrigger className="w-32 h-8"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="user">Padrão</SelectItem>
                                          <SelectItem value="tecnico">Técnico</SelectItem>
                                          <SelectItem value="admin">Admin</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-muted-foreground text-sm">{new Date(user.created_at).toLocaleDateString('pt-BR')}</TableCell>
                                  <TableCell className="text-right space-x-2">
                                    {user.status_aprovacao !== 'rejeitado' && user.id !== profile?.id && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={updating === user.id}
                                        onClick={() => void revogarAcesso(user)}
                                      >
                                        <XCircle className="h-3 w-3" /> Revogar
                                      </Button>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="tecnicos">
            <SupervisorManagementTab />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default Admin;
