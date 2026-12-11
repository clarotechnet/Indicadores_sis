import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, MapPin, Plus, RefreshCw, Search, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { TechnicianGatilhoIds, type GatilhoIdsState } from '@/components/admin/TechnicianGatilhoIds';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useCity } from '@/contexts/CityContext';
import { fetchGatilhoMappings, type GatilhoVinculoTecnico } from '@/lib/gatilhosQueries';
import { supabase } from '@/lib/supabase';
import { normalizeKmFront, TECHNICIAN_FRONT_OPTIONS } from '@/lib/kmFronts';
import { type DadoTecnico, type Supervisor } from '@/types/database';

const ALL_FILTER = '__all__';
const NO_FRONT = '__none__';

const normalize = (value: string) => value.trim().toLocaleUpperCase('pt-BR');
const getTechnicianKey = (tecnico: Pick<DadoTecnico, 'cidade' | 'login'>) =>
  normalize(tecnico.cidade) + ':' + normalize(tecnico.login);

type SupervisorAssignmentSelectProps = {
  tecnico: DadoTecnico;
  supervisores: Supervisor[];
  saving: boolean;
  onChange: (supervisor: string) => void;
};

type TechnicianStatusToggleProps = {
  tecnico: DadoTecnico;
  saving: boolean;
  onChange: (ativo: boolean) => void;
};

const TechnicianStatusToggle = ({ tecnico, saving, onChange }: TechnicianStatusToggleProps) => (
  <div className="flex items-center gap-2">
    <Switch
      checked={tecnico.ativo}
      onCheckedChange={onChange}
      disabled={saving}
      aria-label={`${tecnico.ativo ? 'Desativar' : 'Ativar'} ${tecnico.nome}`}
    />
    <span className={tecnico.ativo ? 'text-sm font-medium text-success' : 'text-sm text-muted-foreground'}>
      {tecnico.ativo ? 'Ativo' : 'Inativo'}
    </span>
    {saving && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Salvando status" />}
  </div>
);

type TechnicianFrontSelectProps = {
  name: string;
  value?: string | null;
  options: string[];
  saving: boolean;
  onChange: (frente: string | null) => void;
  id?: string;
};

const TechnicianFrontSelect = ({ name, value, options, saving, onChange, id }: TechnicianFrontSelectProps) => (
  <div className="flex items-center gap-2">
    <Select
      value={normalizeKmFront(value) || NO_FRONT}
      onValueChange={(frente) => onChange(frente === NO_FRONT ? null : frente)}
      disabled={saving}
    >
      <SelectTrigger id={id} aria-label={`Frente de ${name}`} className="w-full min-w-[190px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_FRONT}>Sem frente cadastrada</SelectItem>
        {options.map((frente) => <SelectItem key={frente} value={frente}>{frente}</SelectItem>)}
      </SelectContent>
    </Select>
    {saving && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Salvando frente" />}
  </div>
);

const SupervisorAssignmentSelect = ({
  tecnico,
  supervisores,
  saving,
  onChange,
}: SupervisorAssignmentSelectProps) => {
  const citySupervisors = supervisores.filter((supervisor) => supervisor.cidade === tecnico.cidade);
  const currentSupervisor = citySupervisors.find(
    (supervisor) => normalize(supervisor.nome) === normalize(tecnico.supervisor || ''),
  );
  const legacyValue = `legacy:${getTechnicianKey(tecnico)}`;
  const value = currentSupervisor ? String(currentSupervisor.id) : tecnico.supervisor ? legacyValue : undefined;

  return (
    <div className="flex items-center gap-2">
      <Select
        value={value}
        onValueChange={(selectedId) => {
          const supervisor = citySupervisors.find((item) => String(item.id) === selectedId);
          if (supervisor) onChange(supervisor.nome);
        }}
        disabled={saving || (citySupervisors.length === 0 && !tecnico.supervisor)}
      >
        <SelectTrigger aria-label={`Supervisor de ${tecnico.nome}`} className="w-full min-w-[190px]">
          <SelectValue placeholder="Selecionar supervisor" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Supervisores de {tecnico.cidade}</SelectLabel>
            {!currentSupervisor && tecnico.supervisor && (
              <SelectItem value={legacyValue}>{tecnico.supervisor} (não cadastrado)</SelectItem>
            )}
            {citySupervisors.map((supervisor) => (
              <SelectItem key={supervisor.id} value={String(supervisor.id)}>
                {supervisor.nome}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {saving && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Salvando supervisor" />}
    </div>
  );
};

const SupervisorManagementTab = () => {
  const { profile } = useAuth();
  const { selectedCity } = useCity();
  const queryClient = useQueryClient();
  const [tecnicos, setTecnicos] = useState<DadoTecnico[]>([]);
  const [supervisores, setSupervisores] = useState<Supervisor[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingTecnicoKey, setSavingTecnicoKey] = useState<string | null>(null);
  const [supervisorDialogOpen, setSupervisorDialogOpen] = useState(false);
  const [savingSupervisor, setSavingSupervisor] = useState(false);
  const [novoSupervisorNome, setNovoSupervisorNome] = useState('');
  const [technicianDialogOpen, setTechnicianDialogOpen] = useState(false);
  const [savingNewTechnician, setSavingNewTechnician] = useState(false);
  const [newTechnician, setNewTechnician] = useState({
    login: '',
    nome: '',
    supervisorId: '',
    frente: null as string | null,
  });
  const [search, setSearch] = useState('');
  const [supervisorFiltroId, setSupervisorFiltroId] = useState(ALL_FILTER);
  const [statusFiltro, setStatusFiltro] = useState(ALL_FILTER);

  const podeConsultarVinculos = Boolean(
    selectedCity && profile?.role === 'admin' && profile.status_aprovacao === 'aprovado',
  );
  const vinculosQuery = useQuery({
    queryKey: ['gatilhos', 'vinculos', profile?.id, selectedCity],
    queryFn: ({ signal }) => selectedCity ? fetchGatilhoMappings(selectedCity, signal) : [],
    enabled: podeConsultarVinculos,
    retry: false,
    staleTime: 30_000,
  });
  const estadoVinculos: GatilhoIdsState = !podeConsultarVinculos || vinculosQuery.isError
    ? 'unavailable' : vinculosQuery.isPending ? 'loading' : 'ready';
  const vinculosPorTecnico = useMemo(() => {
    const byTecnico = new Map<string, GatilhoVinculoTecnico[]>();
    if (estadoVinculos !== 'ready') return byTecnico;
    for (const vinculo of vinculosQuery.data ?? []) {
      if (!vinculo.login_tecnico || !vinculo.cidade) continue;
      const key = getTechnicianKey({ cidade: vinculo.cidade, login: vinculo.login_tecnico });
      const current = byTecnico.get(key);
      if (current) current.push(vinculo);
      else byTecnico.set(key, [vinculo]);
    }
    return byTecnico;
  }, [estadoVinculos, vinculosQuery.data]);

  const loadData = useCallback(async () => {
    if (!selectedCity) {
      setTecnicos([]);
      setSupervisores([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');

    const [tecnicosResult, supervisoresResult] = await Promise.all([
      supabase
        .from('dados_tecnicos')
        .select('*')
        .eq('cidade', selectedCity)
        .order('nome', { ascending: true }),
      supabase
        .from('supervisores')
        .select('*')
        .eq('ativo', true)
        .eq('cidade', selectedCity)
        .order('nome', { ascending: true }),
    ]);

    if (tecnicosResult.error || supervisoresResult.error) {
      setTecnicos([]);
      setSupervisores([]);
      setLoadError(tecnicosResult.error?.message ?? supervisoresResult.error?.message ?? 'Erro ao carregar técnicos.');
      setLoading(false);
      return;
    }

    setTecnicos((tecnicosResult.data as DadoTecnico[]) || []);
    setSupervisores((supervisoresResult.data as Supervisor[]) || []);
    setLoading(false);
  }, [selectedCity]);

  useEffect(() => {
    setSupervisorFiltroId(ALL_FILTER);
    void loadData();
  }, [loadData, selectedCity]);

  const supervisorSelecionado = useMemo(
    () => supervisores.find((supervisor) => String(supervisor.id) === supervisorFiltroId),
    [supervisorFiltroId, supervisores],
  );

  const tecnicosFiltrados = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');

    return tecnicos.filter((tecnico) => {
      const matchSupervisor = !supervisorSelecionado
        || normalize(tecnico.supervisor || '') === supervisorSelecionado.nome_normalizado;
      const matchId = vinculosPorTecnico.get(getTechnicianKey(tecnico))
        ?.some((vinculo) => vinculo.id_externo.includes(term));
      const matchBusca = !term || matchId || [tecnico.login, tecnico.nome, tecnico.supervisor, tecnico.cidade, tecnico.frente]
        .some((value) => value?.toLocaleLowerCase('pt-BR').includes(term));
      const matchStatus = statusFiltro === ALL_FILTER || tecnico.ativo === (statusFiltro === 'ativo');

      return matchSupervisor && matchBusca && matchStatus;
    });
  }, [search, statusFiltro, supervisorSelecionado, tecnicos, vinculosPorTecnico]);

  const totalTecnicosAtivos = useMemo(
    () => tecnicos.filter((tecnico) => tecnico.ativo).length,
    [tecnicos],
  );

  const frenteOptions = useMemo(() => [...new Set([
    ...TECHNICIAN_FRONT_OPTIONS,
    ...tecnicos.map((tecnico) => normalizeKmFront(tecnico.frente)).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [tecnicos]);

  const updateTechnicianFront = async (tecnico: DadoTecnico, frente: string | null) => {
    if (normalizeKmFront(tecnico.frente) === normalizeKmFront(frente)) return;

    setSavingTecnicoKey(getTechnicianKey(tecnico));
    try {
      const { data, error } = await supabase
        .from('dados_tecnicos')
        .update({ frente })
        .eq('login', tecnico.login)
        .eq('cidade', tecnico.cidade)
        .select('login,cidade,frente');

      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error('O cadastro não foi atualizado. Verifique a permissão de acesso.');

      setTecnicos((current) => current.map((item) => (
        getTechnicianKey(item) === getTechnicianKey(tecnico) ? { ...item, frente } : item
      )));
      await queryClient.invalidateQueries({ queryKey: ['dados-tecnicos-km'] });
      toast.success(`Frente de ${tecnico.nome} atualizada.`);
    } catch (error) {
      toast.error(`Não foi possível atualizar ${tecnico.nome}: ${error instanceof Error ? error.message : 'Erro ao salvar frente.'}`);
    } finally {
      setSavingTecnicoKey(null);
    }
  };

  const updateTechnicianSupervisor = async (tecnico: DadoTecnico, supervisor: string) => {
    if (normalize(tecnico.supervisor || '') === normalize(supervisor)) return;

    setSavingTecnicoKey(getTechnicianKey(tecnico));
    const { error } = await supabase
      .from('dados_tecnicos')
      .update({ supervisor })
      .eq('login', tecnico.login)
      .eq('cidade', tecnico.cidade);

    if (error) {
      toast.error(`Não foi possível atualizar ${tecnico.nome}: ${error.message}`);
      setSavingTecnicoKey(null);
      return;
    }

    setTecnicos((current) => current.map((item) => (
      getTechnicianKey(item) === getTechnicianKey(tecnico) ? { ...item, supervisor } : item
    )));
    setSavingTecnicoKey(null);
    toast.success(`Supervisor de ${tecnico.nome} atualizado.`);
  };

  const updateTechnicianStatus = async (tecnico: DadoTecnico, ativo: boolean) => {
    if (tecnico.ativo === ativo) return;

    setSavingTecnicoKey(getTechnicianKey(tecnico));
    const { error } = await supabase
      .from('dados_tecnicos')
      .update({ ativo })
      .eq('login', tecnico.login)
      .eq('cidade', tecnico.cidade);

    if (error) {
      toast.error(`Não foi possível atualizar ${tecnico.nome}: ${error.message}`);
      setSavingTecnicoKey(null);
      return;
    }

    setTecnicos((current) => current.map((item) => (
      getTechnicianKey(item) === getTechnicianKey(tecnico) ? { ...item, ativo } : item
    )));
    setSavingTecnicoKey(null);
    toast.success(`${tecnico.nome} está ${ativo ? 'ativo' : 'inativo'}.`);
  };

  const openNewSupervisorDialog = () => {
    setNovoSupervisorNome('');
    setSupervisorDialogOpen(true);
  };

  const openNewTechnicianDialog = () => {
    setNewTechnician({ login: '', nome: '', supervisorId: '', frente: null });
    setTechnicianDialogOpen(true);
  };

  const createTechnician = async (event: React.FormEvent) => {
    event.preventDefault();

    const login = normalize(newTechnician.login);
    const nome = normalize(newTechnician.nome);
    const supervisor = supervisores.find((item) => String(item.id) === newTechnician.supervisorId);

    if (!login || !nome) {
      toast.error('Informe o login e o nome do técnico.');
      return;
    }

    if (!supervisor) {
      toast.error('Selecione o supervisor do técnico.');
      return;
    }

    if (!selectedCity) {
      toast.error('Selecione uma cidade antes de cadastrar um técnico.');
      return;
    }

    const alreadyExists = tecnicos.some((tecnico) => (
      normalize(tecnico.cidade) === normalize(selectedCity)
      && normalize(tecnico.login) === login
    ));

    if (alreadyExists) {
      toast.error('Esse login já está cadastrado na cidade selecionada.');
      return;
    }

    setSavingNewTechnician(true);
    const { data, error } = await supabase
      .from('dados_tecnicos')
      .insert({
        login,
        nome,
        supervisor: supervisor.nome,
        cidade: selectedCity,
        ativo: true,
        ...(newTechnician.frente ? { frente: newTechnician.frente } : {}),
      })
      .select('*')
      .single();

    if (error) {
      toast.error(error.code === '23505'
        ? 'Esse login já está cadastrado na cidade selecionada.'
        : `Não foi possível cadastrar o técnico: ${error.message}`);
      setSavingNewTechnician(false);
      return;
    }

    setTecnicos((current) => [...current, data as DadoTecnico]
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    setSearch('');
    setSupervisorFiltroId(ALL_FILTER);
    setTechnicianDialogOpen(false);
    setSavingNewTechnician(false);
    toast.success('Técnico cadastrado e disponível nos indicadores.');
  };

  const createSupervisor = async (event: React.FormEvent) => {
    event.preventDefault();
    const nome = novoSupervisorNome.trim().toLocaleUpperCase('pt-BR');

    if (!nome) {
      toast.error('Informe o nome do supervisor.');
      return;
    }

    if (!selectedCity) {
      toast.error('Selecione uma cidade antes de cadastrar um supervisor.');
      return;
    }

    setSavingSupervisor(true);
    const { data, error } = await supabase
      .from('supervisores')
      .insert({ nome, cidade: selectedCity })
      .select('*')
      .single();

    if (error) {
      toast.error(error.code === '23505'
        ? 'Esse supervisor já está cadastrado para essa cidade.'
        : `Não foi possível cadastrar o supervisor: ${error.message}`);
      setSavingSupervisor(false);
      return;
    }

    setSupervisores((current) => [...current, data as Supervisor]
      .sort((a, b) => `${a.cidade}-${a.nome}`.localeCompare(`${b.cidade}-${b.nome}`, 'pt-BR')));
    setSupervisorFiltroId(ALL_FILTER);
    setSupervisorDialogOpen(false);
    setSavingSupervisor(false);
    toast.success('Supervisor cadastrado e disponível nas opções.');
  };

  return (
    <>
      <Card className="shadow-sm">
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Users className="size-5 text-primary" />
                Técnicos e supervisores
              </CardTitle>
              <CardDescription className="mt-1">
                Supervisores, frentes e situação dos técnicos de {selectedCity}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{totalTecnicosAtivos} ativos de {tecnicos.length} técnicos</Badge>
              <Badge variant="secondary">{supervisores.length} supervisores</Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || vinculosQuery.isFetching}
                onClick={() => {
                  void loadData();
                  if (podeConsultarVinculos) void vinculosQuery.refetch();
                }}
              >
                <RefreshCw data-icon="inline-start" className={loading || vinculosQuery.isFetching ? 'animate-spin' : undefined} />
                Atualizar
              </Button>
              <Button type="button" size="sm" onClick={openNewTechnicianDialog} disabled={!selectedCity}>
                <UserPlus data-icon="inline-start" />
                Técnico
              </Button>
              <Button type="button" size="sm" onClick={openNewSupervisorDialog} disabled={!selectedCity}>
                <Plus data-icon="inline-start" />
                Supervisor
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {loadError && (
            <Alert variant="destructive">
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          )}
          {vinculosQuery.isError && (
            <Alert>
              <AlertDescription>{vinculosQuery.error.message}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.85fr)_minmax(0,1fr)_minmax(8rem,0.65fr)]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-tecnico-busca">Buscar técnico</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="admin-tecnico-busca"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Login, nome, ID Imperium, supervisor ou frente"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-tecnico-cidade">Cidade</Label>
              <Input id="admin-tecnico-cidade" value={selectedCity ?? ''} disabled />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-tecnico-supervisor">Supervisor</Label>
              <Select value={supervisorFiltroId} onValueChange={setSupervisorFiltroId}>
                <SelectTrigger id="admin-tecnico-supervisor">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Supervisores</SelectLabel>
                    <SelectItem value={ALL_FILTER}>Todos</SelectItem>
                    {supervisores.map((supervisor) => (
                      <SelectItem key={supervisor.id} value={String(supervisor.id)}>
                        {supervisor.nome}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="admin-tecnico-status">Status</Label>
              <Select value={statusFiltro} onValueChange={setStatusFiltro}>
                <SelectTrigger id="admin-tecnico-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER}>Todos</SelectItem>
                  <SelectItem value="ativo">Ativos</SelectItem>
                  <SelectItem value="inativo">Inativos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-primary" />
              Carregando técnicos e supervisores...
            </div>
          ) : tecnicosFiltrados.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Nenhum técnico encontrado para os filtros atuais.
            </div>
          ) : (
            <>
              <div className="divide-y rounded-md border md:hidden">
                {tecnicosFiltrados.map((tecnico) => (
                  <div key={getTechnicianKey(tecnico)} className="flex flex-col gap-3 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{tecnico.nome}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{tecnico.login}</p>
                      </div>
                      <Badge variant="outline" className="shrink-0">{tecnico.cidade}</Badge>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium">ID Imperium</p>
                      <TechnicianGatilhoIds
                        tecnico={tecnico}
                        vinculos={vinculosPorTecnico.get(getTechnicianKey(tecnico))}
                        state={estadoVinculos}
                      />
                    </div>
                    <SupervisorAssignmentSelect
                      tecnico={tecnico}
                      supervisores={supervisores}
                      saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                      onChange={(supervisor) => void updateTechnicianSupervisor(tecnico, supervisor)}
                    />
                    <div className="space-y-1.5">
                      <Label htmlFor={`frente-mobile-${getTechnicianKey(tecnico)}`}>Frente</Label>
                      <TechnicianFrontSelect
                        id={`frente-mobile-${getTechnicianKey(tecnico)}`}
                        name={tecnico.nome}
                        value={tecnico.frente}
                        options={frenteOptions}
                        saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                        onChange={(frente) => void updateTechnicianFront(tecnico, frente)}
                      />
                    </div>
                    <TechnicianStatusToggle
                      tecnico={tecnico}
                      saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                      onChange={(ativo) => void updateTechnicianStatus(tecnico, ativo)}
                    />
                  </div>
                ))}
              </div>

              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Login</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead className="min-w-28">ID Imperium</TableHead>
                      <TableHead>Cidade</TableHead>
                      <TableHead>Supervisor</TableHead>
                      <TableHead>Frente</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tecnicosFiltrados.map((tecnico) => (
                      <TableRow key={getTechnicianKey(tecnico)}>
                        <TableCell className="font-mono text-xs text-muted-foreground">{tecnico.login}</TableCell>
                        <TableCell className="font-medium">{tecnico.nome}</TableCell>
                        <TableCell>
                          <TechnicianGatilhoIds
                            tecnico={tecnico}
                            vinculos={vinculosPorTecnico.get(getTechnicianKey(tecnico))}
                            state={estadoVinculos}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <MapPin className="size-3.5" />
                            {tecnico.cidade}
                          </div>
                        </TableCell>
                        <TableCell>
                          <SupervisorAssignmentSelect
                            tecnico={tecnico}
                            supervisores={supervisores}
                            saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                            onChange={(supervisor) => void updateTechnicianSupervisor(tecnico, supervisor)}
                          />
                        </TableCell>
                        <TableCell>
                          <TechnicianFrontSelect
                            name={tecnico.nome}
                            value={tecnico.frente}
                            options={frenteOptions}
                            saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                            onChange={(frente) => void updateTechnicianFront(tecnico, frente)}
                          />
                        </TableCell>
                        <TableCell>
                          <TechnicianStatusToggle
                            tecnico={tecnico}
                            saving={savingTecnicoKey === getTechnicianKey(tecnico)}
                            onChange={(ativo) => void updateTechnicianStatus(tecnico, ativo)}
                          />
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

      <Dialog open={technicianDialogOpen} onOpenChange={setTechnicianDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="size-5 text-primary" />
              Adicionar técnico
            </DialogTitle>
            <DialogDescription>
              O técnico será cadastrado como ativo na cidade selecionada.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={createTechnician} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="novo-tecnico-login">Login</Label>
                <Input
                  id="novo-tecnico-login"
                  value={newTechnician.login}
                  onChange={(event) => setNewTechnician((current) => ({ ...current, login: event.target.value }))}
                  placeholder="Z498116"
                  autoComplete="off"
                  autoFocus
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="novo-tecnico-cidade">Cidade</Label>
                <Input id="novo-tecnico-cidade" value={selectedCity ?? ''} disabled />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="novo-tecnico-nome">Nome completo</Label>
              <Input
                id="novo-tecnico-nome"
                value={newTechnician.nome}
                onChange={(event) => setNewTechnician((current) => ({ ...current, nome: event.target.value }))}
                placeholder="NOME COMPLETO DO TÉCNICO"
                autoComplete="off"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="novo-tecnico-supervisor">Supervisor</Label>
              <Select
                value={newTechnician.supervisorId}
                onValueChange={(supervisorId) => setNewTechnician((current) => ({ ...current, supervisorId }))}
              >
                <SelectTrigger id="novo-tecnico-supervisor">
                  <SelectValue placeholder="Selecionar supervisor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Supervisores de {selectedCity}</SelectLabel>
                    {supervisores.map((supervisor) => (
                      <SelectItem key={supervisor.id} value={String(supervisor.id)}>
                        {supervisor.nome}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {supervisores.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Cadastre primeiro um supervisor para esta cidade.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="novo-tecnico-frente">Frente</Label>
              <TechnicianFrontSelect
                id="novo-tecnico-frente"
                name={newTechnician.nome || 'novo técnico'}
                value={newTechnician.frente}
                options={frenteOptions}
                saving={savingNewTechnician}
                onChange={(frente) => setNewTechnician((current) => ({ ...current, frente }))}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTechnicianDialogOpen(false)}
                disabled={savingNewTechnician}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingNewTechnician || supervisores.length === 0}>
                {savingNewTechnician && <Loader2 data-icon="inline-start" className="animate-spin" />}
                Salvar técnico
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={supervisorDialogOpen} onOpenChange={setSupervisorDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="size-5 text-primary" />
              Adicionar supervisor
            </DialogTitle>
            <DialogDescription>
              O supervisor ficará disponível para os técnicos da cidade ativa.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={createSupervisor} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="novo-supervisor-nome">Nome do supervisor</Label>
              <Input
                id="novo-supervisor-nome"
                value={novoSupervisorNome}
                onChange={(event) => setNovoSupervisorNome(event.target.value)}
                placeholder="NOME COMPLETO"
                autoFocus
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="novo-supervisor-cidade">Cidade</Label>
              <Input id="novo-supervisor-cidade" value={selectedCity ?? ''} disabled />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSupervisorDialogOpen(false)} disabled={savingSupervisor}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingSupervisor}>
                {savingSupervisor && <Loader2 data-icon="inline-start" className="animate-spin" />}
                Salvar supervisor
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SupervisorManagementTab;
