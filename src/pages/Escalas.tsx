import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { addMonths, format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import DashboardHeader from '@/components/DashboardHeader';
import MonthCalendar from '@/components/escalas/MonthCalendar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useCity } from '@/contexts/CityContext';
import {
  fetchScheduleMonth,
  fetchScheduleSupervisorAssignments,
  syncSchedules,
} from '@/lib/escalasQueries';
import {
  indexScheduleSupervisors,
  isScheduleMonth,
  scheduleMonthDates,
  scheduleSectorLabel,
  schedulePersonKey,
  scheduleDayEntries,
  summarizeSchedule,
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_STYLES,
} from '@/lib/escalas';
import { cn } from '@/lib/utils';
import type { EscalaTecnico } from '@/types/database';

const ALL = '__all__';
const NO_SUPERVISOR = '__no_supervisor__';
const EMPTY_ROWS: EscalaTecnico[] = [];

const Escalas = () => {
  const { profile } = useAuth();
  const { selectedCity } = useCity();
  const isAdmin = profile?.role === 'admin';
  const isTechnician = profile?.role === 'tecnico';
  const login = isTechnician ? (profile?.login_tecnico?.trim().toUpperCase() ?? '') : '';
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [city, setCity] = useState<string>(selectedCity ?? ALL);
  const [sector, setSector] = useState(ALL);
  const [supervisor, setSupervisor] = useState(ALL);
  const [person, setPerson] = useState(ALL);
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const enabled = Boolean(
    profile?.status_aprovacao === 'aprovado' && (isAdmin || (isTechnician && login)),
  );
  const query = useQuery({
    queryKey: ['escalas-mensais', profile?.id, profile?.role, login, month],
    queryFn: ({ signal }) => fetchScheduleMonth(month, signal),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  const supervisorQuery = useQuery({
    queryKey: ['escalas-supervisores', profile?.id, profile?.role],
    queryFn: ({ signal }) => fetchScheduleSupervisorAssignments(signal),
    enabled: enabled && isAdmin,
    retry: false,
  });
  const receivedRows = query.data?.rows ?? EMPTY_ROWS;
  const allRows = useMemo(
    () => (isTechnician ? receivedRows.filter((row) => row.login_tecnico === login) : receivedRows),
    [receivedRows, isTechnician, login],
  );
  const cities = useMemo(
    () =>
      [
        ...new Set([...allRows.map((row) => row.cidade), ...(selectedCity ? [selectedCity] : [])]),
      ].sort(),
    [allRows, selectedCity],
  );
  const sectors = useMemo(
    () =>
      [
        ...new Set(
          allRows.filter((row) => city === ALL || row.cidade === city).map((row) => row.setor),
        ),
      ].sort(),
    [allRows, city],
  );
  const activeSector = sectors.includes(sector) ? sector : ALL;
  const scopedRows = useMemo(
    () =>
      allRows.filter(
        (row) =>
          !isAdmin ||
          ((city === ALL || row.cidade === city) &&
            (activeSector === ALL || row.setor === activeSector)),
      ),
    [allRows, city, activeSector, isAdmin],
  );
  const supervisorByRow = useMemo(
    () => indexScheduleSupervisors(scopedRows, supervisorQuery.data ?? []),
    [scopedRows, supervisorQuery.data],
  );
  const supervisorOptions = useMemo(
    () =>
      [...new Map([...supervisorByRow.values()].map(({ value, label }) => [value, label]))].sort(
        ([, a], [, b]) => a.localeCompare(b, 'pt-BR'),
      ),
    [supervisorByRow],
  );
  const hasUnassignedSupervisor = Boolean(
    supervisorQuery.data && scopedRows.length > supervisorByRow.size,
  );
  const supervisorAvailable =
    supervisor === NO_SUPERVISOR
      ? hasUnassignedSupervisor
      : supervisorOptions.some(([value]) => value === supervisor);
  const activeSupervisor = supervisorAvailable ? supervisor : ALL;
  const teamRows = useMemo(
    () =>
      activeSupervisor === ALL
        ? scopedRows
        : scopedRows.filter(
            (row) => (supervisorByRow.get(row.id)?.value ?? NO_SUPERVISOR) === activeSupervisor,
          ),
    [scopedRows, activeSupervisor, supervisorByRow],
  );
  const people = useMemo(
    () => [...new Map(teamRows.map((row) => [schedulePersonKey(row), row])).values()],
    [teamRows],
  );
  const selectedPerson = people.find((row) => schedulePersonKey(row) === person);
  const visibleRows = useMemo(
    () =>
      teamRows.filter(
        (row) =>
          (!selectedPerson || schedulePersonKey(row) === person) &&
          (!isAdmin ||
            !search.trim() ||
            `${row.nome} ${row.login_origem}`
              .toLocaleLowerCase('pt-BR')
              .includes(search.trim().toLocaleLowerCase('pt-BR'))),
      ),
    [teamRows, selectedPerson, person, search, isAdmin],
  );
  const summary = useMemo(() => summarizeSchedule(visibleRows, month), [visibleRows, month]);
  const dates = scheduleMonthDates(month);
  const snapshot = query.data?.snapshot;

  const changeMonth = (next: string) => {
    if (!isScheduleMonth(next)) return;
    setMonth(next);
  };
  const refresh = async () => {
    if (!isAdmin) {
      await query.refetch();
      return;
    }
    setSyncing(true);
    try {
      const status = await syncSchedules(month);
      await query.refetch();
      toast[status === 'missing' ? 'info' : 'success'](
        status === 'missing'
          ? 'Não há escala publicada para este mês na origem. A cópia anterior foi preservada.'
          : status === 'unchanged'
            ? 'As escalas já estão atualizadas.'
            : 'Escalas recebidas de Supervisores.',
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Não foi possível atualizar as escalas.',
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader />
      <main className="dashboard-container space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <CalendarDays className="size-5 text-primary" />
              {isAdmin ? 'Escalas' : 'Minha escala'}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {isAdmin
                ? 'Escalas oficiais por cidade e frente'
                : `${visibleRows[0]?.nome ?? profile?.nome ?? 'Técnico'}${login ? ` · ${login}` : ''}`}
            </p>
          </div>
          {enabled && (
            <Button
              variant="outline"
              onClick={() => void refresh()}
              disabled={syncing || query.isFetching}
            >
              <RefreshCw
                className={cn('size-4', (syncing || query.isFetching) && 'animate-spin')}
              />
              {isAdmin ? 'Atualizar escalas' : 'Atualizar'}
            </Button>
          )}
        </div>

        {!isAdmin && !isTechnician ? (
          <Alert>
            <ShieldAlert className="size-4" />
            <AlertDescription>
              A consulta de escalas está disponível para administradores e técnicos.
            </AlertDescription>
          </Alert>
        ) : isTechnician && !login ? (
          <Alert variant="destructive">
            <AlertDescription>
              Seu perfil ainda não tem login técnico vinculado. Solicite a revisão do cadastro a um
              administrador.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <section
              className="flex flex-wrap items-end gap-3 border-y py-4"
              aria-label="Filtros das escalas"
            >
              <div className="space-y-1.5">
                <Label htmlFor="escala-mes">Mês</Label>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Mês anterior"
                    title="Mês anterior"
                    onClick={() =>
                      changeMonth(format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM'))
                    }
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Input
                    id="escala-mes"
                    type="month"
                    min="1000-01"
                    max="9999-12"
                    value={month}
                    onChange={(event) => changeMonth(event.target.value)}
                    className="w-[168px]"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Próximo mês"
                    title="Próximo mês"
                    onClick={() =>
                      changeMonth(format(addMonths(parseISO(`${month}-01`), 1), 'yyyy-MM'))
                    }
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
              {isAdmin && (
                <>
                  <div className="min-w-[160px] flex-1 space-y-1.5">
                    <Label htmlFor="escala-busca">Buscar pessoa</Label>
                    <Input
                      id="escala-busca"
                      placeholder="Nome ou login"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <div className="min-w-[176px] flex-1 space-y-1.5">
                    <Label htmlFor="escala-cidade">Cidade</Label>
                    <Select
                      value={city}
                      onValueChange={(value) => {
                        setCity(value);
                        setSector(ALL);
                        setSupervisor(ALL);
                        setPerson(ALL);
                      }}
                    >
                      <SelectTrigger id="escala-cidade">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Todas as cidades</SelectItem>
                        {cities.map((value) => (
                          <SelectItem key={value} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-[160px] flex-1 space-y-1.5">
                    <Label htmlFor="escala-frente">Frente</Label>
                    <Select
                      value={sectors.includes(sector) ? sector : ALL}
                      onValueChange={(value) => {
                        setSector(value);
                        setSupervisor(ALL);
                        setPerson(ALL);
                      }}
                    >
                      <SelectTrigger id="escala-frente">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Todas as frentes</SelectItem>
                        {sectors.map((value) => (
                          <SelectItem key={value} value={value}>
                            {scheduleSectorLabel(value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-[176px] flex-1 space-y-1.5">
                    <Label htmlFor="escala-supervisor">Supervisor</Label>
                    <Select
                      value={activeSupervisor}
                      disabled={!supervisorQuery.data}
                      onValueChange={(value) => {
                        setSupervisor(value);
                        setPerson(ALL);
                      }}
                    >
                      <SelectTrigger
                        id="escala-supervisor"
                        className="gap-2 py-0.5 text-left leading-4 [&>span]:line-clamp-2 [&>span]:min-w-0 [&>span]:break-words [&>svg]:shrink-0"
                        title={supervisorOptions.find(([value]) => value === activeSupervisor)?.[1]}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>
                          {supervisorQuery.data
                            ? 'Todos'
                            : supervisorQuery.isError
                              ? 'Indisponível'
                              : 'Carregando...'}
                        </SelectItem>
                        {supervisorOptions.map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                        {hasUnassignedSupervisor && (
                          <SelectItem value={NO_SUPERVISOR}>Sem supervisor</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-[160px] flex-1 space-y-1.5">
                    <Label htmlFor="escala-pessoa">Pessoa</Label>
                    <Select value={selectedPerson ? person : ALL} onValueChange={setPerson}>
                      <SelectTrigger id="escala-pessoa">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Toda a equipe</SelectItem>
                        {people.map((row) => (
                          <SelectItem key={schedulePersonKey(row)} value={schedulePersonKey(row)}>
                            {row.nome}
                            {row.login_origem ? ` · ${row.login_origem}` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </section>
            {query.isPending ? (
              <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
                Carregando escala...
              </div>
            ) : query.error ? (
              <Alert variant="destructive">
                <AlertDescription>{query.error.message}</AlertDescription>
              </Alert>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <h2 className="text-lg font-semibold capitalize">
                    {format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: ptBR })}
                  </h2>
                  {snapshot && (
                    <span className="text-xs text-muted-foreground">
                      Atualizada em {new Date(snapshot.atualizado_em).toLocaleString('pt-BR')} ·
                      versão {snapshot.revisao}
                    </span>
                  )}
                </div>
                {!visibleRows.length ? (
                  <div className="border-y py-16 text-center">
                    <CalendarDays className="mx-auto mb-3 size-8 text-muted-foreground" />
                    <h3 className="font-semibold">Nenhuma escala encontrada</h3>
                    <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
                      {isAdmin
                        ? 'Não há colaboradores para o mês e os filtros selecionados.'
                        : 'Não há escala vinculada ao seu login neste mês. O cadastro pode precisar de revisão se o login for compartilhado.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-x-6 gap-y-2 border-b pb-3 text-sm">
                      <span>
                        <strong>{summary.work}</strong> trabalho / turno
                      </span>
                      <span>
                        <strong>{summary.off}</strong> folga
                      </span>
                      <span>
                        <strong>{summary.vacation + summary.leave}</strong> férias / licença
                      </span>
                      <span>
                        <strong>{summary.empty}</strong> sem escala
                      </span>
                      {summary.m2 > 0 && (
                        <span>
                          <strong>{summary.m2}</strong> M.2 sem atividade
                        </span>
                      )}
                    </div>
                    {isTechnician && (
                      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                        {visibleRows.map((row) => (
                          <span key={row.id}>
                            {row.cidade} · {scheduleSectorLabel(row.setor)}
                            {row.ciclo ? ` · ${row.ciclo}` : ''}
                            {row.folga_fixa ? ` · Folga fixa: ${row.folga_fixa}` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                    <Tabs defaultValue="calendario">
                      {isAdmin && (
                        <div className="mb-4">
                          <TabsList>
                            <TabsTrigger value="calendario">Calendário</TabsTrigger>
                            <TabsTrigger value="equipe">Equipe</TabsTrigger>
                          </TabsList>
                        </div>
                      )}
                      <TabsContent value="calendario" className="mt-0 space-y-4">
                        <MonthCalendar
                          key={month}
                          month={month}
                          rows={visibleRows}
                          individual={isTechnician || Boolean(selectedPerson)}
                        />
                        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                          {Object.entries(SCHEDULE_DAY_LABELS)
                            .filter(([key]) => key !== 'empty')
                            .map(([key, label]) => (
                              <span key={key} className="inline-flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'size-3 rounded border',
                                    SCHEDULE_DAY_STYLES[key as keyof typeof SCHEDULE_DAY_STYLES],
                                  )}
                                />
                                <span>
                                  {isAdmin &&
                                    !selectedPerson &&
                                    (key === 'work' || key === 'off') && (
                                      <span className="md:hidden">
                                        {key === 'work' ? 'T' : 'F'} ·{' '}
                                      </span>
                                    )}
                                  {label}
                                </span>
                              </span>
                            ))}
                        </div>
                      </TabsContent>
                      {isAdmin && (
                        <TabsContent value="equipe">
                          <div className="overflow-x-auto rounded-md border">
                            <Table className="min-w-max">
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="sticky left-0 z-10 min-w-[230px] bg-card">
                                    Pessoa / frente
                                  </TableHead>
                                  {dates.map((value) => (
                                    <TableHead key={value} className="text-center">
                                      {format(parseISO(value), 'dd/MM')}
                                    </TableHead>
                                  ))}
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {visibleRows.map((row) => (
                                  <TableRow key={row.id}>
                                    <TableCell className="sticky left-0 z-10 max-w-[290px] whitespace-normal bg-card">
                                      <p className="font-medium">{row.nome}</p>
                                      <p className="text-xs text-muted-foreground">
                                        {row.login_origem || 'Sem login'} ·{' '}
                                        {scheduleSectorLabel(row.setor)} · {row.cidade}
                                      </p>
                                      {row.vinculo_status !== 'vinculado' && (
                                        <p className="mt-1 text-xs text-amber-700">
                                          {row.vinculo_status === 'ambiguo'
                                            ? 'Login compartilhado: revisar vínculo'
                                            : row.vinculo_status === 'sem_login'
                                              ? 'Sem login na origem'
                                              : 'Login sem cadastro ativo'}
                                        </p>
                                      )}
                                    </TableCell>
                                    {dates.map((value) => {
                                      const code = row.dias[value] ?? '';
                                      const { kind } = scheduleDayEntries([row], value)[0];
                                      return (
                                        <TableCell key={value} className="text-center">
                                          <span
                                            className={cn(
                                              'inline-block min-w-10 rounded border px-1.5 py-1 text-xs',
                                              SCHEDULE_DAY_STYLES[kind],
                                            )}
                                          >
                                            {code || '—'}
                                          </span>
                                        </TableCell>
                                      );
                                    })}
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </TabsContent>
                      )}
                    </Tabs>
                  </>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default Escalas;
