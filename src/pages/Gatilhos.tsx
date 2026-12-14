import { useState, type Dispatch, type SetStateAction } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle, BarChart3, CalendarDays, CircleCheck, CircleMinus, Loader2, Percent, RefreshCw, Search, Target,
} from 'lucide-react';
import DashboardHeader from '@/components/DashboardHeader';
import { GatilhoManualMappingDialog } from '@/components/gatilhos/GatilhoManualMappingDialog';
import { GatilhoMappingDialog } from '@/components/gatilhos/GatilhoMappingDialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useCity } from '@/contexts/CityContext';
import { fetchGatilhos } from '@/lib/gatilhosQueries';
import {
  canReadGatilhos,
  GATILHO_CIDADES,
  isImperiumId,
  normalizeGatilhoName,
  type GatilhoPeriodo,
  type GatilhoResultado,
  type GatilhoTipo,
  type GatilhosResponse,
} from '../../supabase/functions/_shared/gatilhos';

const ALL = '__all__';
const typeLabels: Record<GatilhoTipo, string> = {
  DUPLA: 'Dupla',
  INDIVIDUAL_CARRO: 'Individual carro',
  MOTO: 'Moto',
  DESCONEXAO: 'Desconex\u00e3o',
};
const points = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const count = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateLabel = (date: string) => date.split('-').reverse().join('/');
const periodLabel = (period: GatilhoPeriodo) => dateLabel(period.inicio) + ' a ' + dateLabel(period.fim);
const typeLabel = (result: GatilhoResultado) => result.tipo ? typeLabels[result.tipo] : 'Tipo n\u00e3o definido';
const tierLabel = (result: GatilhoResultado) => result.nivel_atual !== null
  ? 'Faixa ' + result.nivel_atual
  : result.proxima_meta === null ? 'Sem faixa definida' : 'N\u00e3o atingido';

function GatilhoProgress({ result }: { result: GatilhoResultado }) {
  const { pontuacao, proxima_meta, proximo_nivel, nivel_atual } = result;
  if (proxima_meta === null)
    return <p className="text-xs text-muted-foreground">{nivel_atual ? '\u00daltima faixa atingida' : 'Sem meta definida'}</p>;

  const value = Math.min(100, (pontuacao / proxima_meta) * 100);
  const label = 'Meta da faixa ' + proximo_nivel + ': ' + points.format(proxima_meta) + ' pts';
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <Progress value={value} className="h-1.5" aria-label={label} />
      <p className="text-xs tabular-nums">Faltam {points.format(Math.max(0, proxima_meta - pontuacao))} pts</p>
    </div>
  );
}

// function Composicao({ result, compact = false }: { result: GatilhoResultado; compact?: boolean }) {
//   const items = [
//     ['Instalador', result.valor_instalador],
//     ['Auxiliar', result.valor_auxiliar],
//     ['Deslocamento', result.valor_deslocamento],
//   ] as const;
//   return (
//     <dl className={compact ? 'space-y-1 text-xs' : 'flex flex-wrap gap-x-8 gap-y-2 text-sm'}>
//       {items.map(([label, value]) => (
//         <div key={label} className={compact ? 'flex items-baseline justify-between gap-3' : 'space-y-0.5'}>
//           <dt className="text-muted-foreground">{label}</dt>
//           <dd className="whitespace-nowrap font-medium tabular-nums">{money.format(value)}</dd>
//         </div>
//       ))}
//     </dl>
//   );
// }

function MeuGatilho({ result, fechado }: { result: GatilhoResultado; fechado: boolean }) {
  return (
    <section className="space-y-5 border-y py-5" aria-label={'Resultado do ID ' + result.id_externo}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 className="break-words text-lg font-semibold">{result.titular}</h2>
          <p className="text-sm text-muted-foreground">
            ID {result.id_externo} {'\u00b7'} {result.login_tecnico} {'\u00b7'} {result.cidade}
          </p>
        </div>
        <Badge variant="secondary">{typeLabel(result)}</Badge>
      </header>
      <dl className="grid gap-4 border-y py-4 sm:grid-cols-3">
        <div className="min-w-0 space-y-1">
          <dt className="text-sm text-muted-foreground">{'Pontua\u00e7\u00e3o'}</dt>
          <dd className="break-words text-2xl font-semibold tabular-nums">{points.format(result.pontuacao)} pts</dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="text-sm text-muted-foreground">Gatilho</dt>
          <dd className="text-lg font-semibold">{tierLabel(result)}</dd>
        </div>
        <div className="min-w-0 space-y-1">
          <dt className="text-sm text-muted-foreground">
            {'Premia\u00e7\u00e3o '}{fechado ? 'apurada' : 'estimada'}{result.tipo === 'DUPLA' ? ' da dupla' : ''}
          </dt>
          <dd className="break-words text-2xl font-semibold tabular-nums">{money.format(result.premio)}</dd>
        </div>
      </dl>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{'Progresso do gatilho'}</h3>
          <GatilhoProgress result={result} />
        </div>
        {/* <div className="space-y-2">
          <h3 className="text-sm font-medium">{'Composi\u00e7\u00e3o'}</h3>
          <Composicao result={result} />
        </div> */}
      </div>
    </section>
  );
}

function ResumoGatilhos({ rows }: { rows: GatilhoResultado[] }) {
  let atingiram = 0;
  let naoAtingiram = 0;
  let totalPontos = 0;
  for (const row of rows) {
    if (row.nivel_atual !== null) atingiram++;
    else if (row.proxima_meta !== null) naoAtingiram++;
    totalPontos += row.pontuacao;
  }

  const avaliados = atingiram + naoAtingiram;
  const semFaixa = rows.length - avaliados;
  const taxa = avaliados > 0 ? atingiram / avaliados : null;
  const metrics = [
    {
      label: 'Atingiram o gatilho', value: count.format(atingiram), detail: 'IDs com faixa atingida',
      icon: CircleCheck, tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'N\u00e3o atingiram', value: count.format(naoAtingiram), detail: 'IDs abaixo da primeira faixa',
      icon: CircleMinus, tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    },
    {
      label: 'Taxa de atingimento', value: taxa === null ? '\u2014' : percent.format(taxa),
      detail: count.format(avaliados) + ' avaliados' + (semFaixa ? ' \u00b7 ' + count.format(semFaixa) + ' sem faixa' : ''),
      icon: Percent, tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', progress: taxa,
    },
    {
      label: 'Pontua\u00e7\u00e3o m\u00e9dia',
      value: rows.length ? points.format(totalPontos / rows.length) + ' pts' : '\u2014',
      detail: count.format(rows.length) + (rows.length === 1 ? ' resultado filtrado' : ' resultados filtrados'),
      icon: BarChart3, tone: 'bg-primary/10 text-primary',
    },
  ];

  return (
    <section aria-label="Resumo dos Gatilhos">
      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, detail, icon: Icon, tone, progress }) => (
          <div key={label} className="min-w-0 space-y-1 bg-card p-3">
            <dt className="flex min-h-8 items-center justify-between gap-2 text-sm font-medium">
              <span className="min-w-0 break-words">{label}</span>
              <span className={'grid size-8 shrink-0 place-items-center rounded-md ' + tone}>
                <Icon className="size-4" aria-hidden />
              </span>
            </dt>
            <dd className="space-y-1">
              <span className="block break-words text-2xl font-semibold tabular-nums">{value}</span>
              <span className="block text-xs text-muted-foreground">{detail}</span>
              {progress != null && <Progress value={progress * 100} className="h-1.5" aria-label={label} />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type TeamFilters = { city: string; supervisor: string; search: string };

function GatilhosEquipe({ rows, fechado, filters, onChange, onLinkSaved }: {
  rows: GatilhoResultado[];
  fechado: boolean;
  filters: TeamFilters;
  onChange: Dispatch<SetStateAction<TeamFilters>>;
  onLinkSaved: () => void;
}) {
  const { city, supervisor, search } = filters;
  const cityRows = rows.filter((row) => city === ALL || row.cidade === city);
  const supervisors = [...new Set([
    ...cityRows.flatMap((row) => row.supervisor ? [row.supervisor] : []),
    ...(supervisor === ALL ? [] : [supervisor]),
  ])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const searchKey = normalizeGatilhoName(search);
  const filtered = cityRows
    .filter((row) => (
      (supervisor === ALL || row.supervisor === supervisor) &&
      [row.titular, row.id_externo, row.login_tecnico].some((value) =>
        value && normalizeGatilhoName(value).includes(searchKey),
      )
    ))
    .sort((a, b) => (a.titular ?? '').localeCompare(b.titular ?? '', 'pt-BR') || a.id_externo.localeCompare(b.id_externo));

  return (
    <section className="min-w-0 space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="gatilho-cidade">Cidade</Label>
          <Select value={city} onValueChange={(value) => onChange((prev) => ({ ...prev, city: value, supervisor: ALL }))}>
            <SelectTrigger id="gatilho-cidade"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as cidades</SelectItem>
              {GATILHO_CIDADES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="gatilho-supervisor">Supervisor</Label>
          <Select value={supervisor} onValueChange={(value) => onChange((prev) => ({ ...prev, supervisor: value }))}>
            <SelectTrigger id="gatilho-supervisor"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos</SelectItem>
              {supervisors.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="gatilho-search">{'Buscar t\u00e9cnico'}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              id="gatilho-search" className="pl-9" placeholder="Nome, login ou ID" value={search}
              onChange={(e) => {
                const value = e.currentTarget.value;
                onChange((prev) => ({ ...prev, search: value }));
              }}
            />
          </div>
        </div>
      </div>
      <ResumoGatilhos rows={filtered} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{'Resultados por t\u00e9cnico'}</h2>
        <Badge variant="secondary">{filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'}</Badge>
      </div>
      {filtered.length ? (
        <div className="min-w-0 rounded-md border bg-card">
          <Table className="min-w-[960px]" aria-label={'Resultados dos Gatilhos'}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{'Titular / ID'}</TableHead>
                <TableHead scope="col">Cidade / Tipo</TableHead>
                <TableHead scope="col" className="text-right">{'Pontua\u00e7\u00e3o'}</TableHead>
                {/* <TableHead scope="col">{'Composi\u00e7\u00e3o'}</TableHead> */}
                <TableHead scope="col">Gatilho</TableHead>
                <TableHead scope="col" className="text-right">{'Premia\u00e7\u00e3o '}{fechado ? 'apurada' : 'estimada'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id_externo}>
                  <TableCell className="min-w-[190px] max-w-[300px]">
                    <p className="break-words font-medium">{row.titular ?? 'Titular n\u00e3o identificado'}</p>
                    <p className="text-xs text-muted-foreground">
                      ID {row.id_externo}{row.login_tecnico ? ' \u00b7 ' + row.login_tecnico : ''}
                    </p>
                    {row.vinculo !== 'confirmado' && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">
                          {row.vinculo === 'pendente' ? 'V\u00ednculo pendente' : 'Sem v\u00ednculo'}
                        </Badge>
                        {row.cidade && row.titular && isImperiumId(row.id_externo) && (
                          <GatilhoManualMappingDialog
                            target={{ id_externo: row.id_externo, titular: row.titular, cidade: row.cidade }}
                            onSaved={onLinkSaved}
                          />
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <p>{row.cidade ?? 'Sem cidade'}</p>
                    <p className="text-xs text-muted-foreground">{typeLabel(row)}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                    {points.format(row.pontuacao)}
                  </TableCell>
                  {/* <TableCell><Composicao result={row} compact /></TableCell> */}
                  <TableCell className="min-w-[155px] space-y-1.5">
                    <p className="font-medium">{tierLabel(row)}</p>
                    <GatilhoProgress result={row} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                    {money.format(row.premio)}
                    {row.tipo === 'DUPLA' && <p className="text-xs font-normal text-muted-foreground">Da dupla</p>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : <p className="border-y py-6 text-sm text-muted-foreground">Nenhum resultado para os filtros selecionados.</p>}
    </section>
  );
}

export default function Gatilhos() {
  const { profile } = useAuth();
  const { selectedCity } = useCity();
  const queryClient = useQueryClient();
  const refreshLinks = () => void queryClient.invalidateQueries({ queryKey: ['gatilhos'] });
  const isAdmin = profile?.role === 'admin';
  const enabled = canReadGatilhos(profile);
  const [inicio, setInicio] = useState<string | null>(null);
  const [filters, setFilters] = useState<TeamFilters>({
    city: selectedCity ?? ALL, supervisor: ALL, search: '',
  });
  const scopeKey = ['gatilhos', profile?.id, profile?.role, profile?.login_tecnico, profile?.cidade_permitida];
  const query = useQuery({
    queryKey: [...scopeKey, inicio],
    queryFn: ({ signal }) => fetchGatilhos(inicio, signal),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
  const data = enabled && !query.isError ? query.data : undefined;
  const periodos = query.data?.periodos ??
    queryClient.getQueryData<GatilhosResponse>([...scopeKey, null])?.periodos ?? [];

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader />
      <main className="dashboard-container min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <Target className="size-5 shrink-0 text-primary" />
              {isAdmin ? 'Gatilhos' : 'Meus Gatilhos'}
            </h1>
            <p className="text-sm text-muted-foreground">Sistema Claro</p>
          </div>
          {enabled && (
            <div className="flex flex-wrap gap-2">
              {isAdmin && <GatilhoMappingDialog onSaved={refreshLinks} />}
              <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
                <RefreshCw className={'mr-2 size-4' + (query.isFetching ? ' animate-spin' : '')} /> Atualizar
              </Button>
            </div>
          )}
        </header>

        {enabled && (
          <div className="flex flex-wrap items-end justify-between gap-3 border-y py-4">
            <div className="w-full max-w-[278px] space-y-1.5">
              <Label htmlFor="gatilho-periodo">{'Per\u00edodo'}</Label>
              <Select
                value={inicio ?? ALL}
                onValueChange={(value) => setInicio(value === ALL ? null : value)}
                disabled={inicio === null && !periodos.length}
              >
                <SelectTrigger id="gatilho-periodo"><SelectValue placeholder={'\u00daltimo per\u00edodo'} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{'\u00daltimo per\u00edodo'}</SelectItem>
                  {periodos.map((period) => (
                    <SelectItem key={period.inicio} value={period.inicio}>{periodLabel(period)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {data?.periodo && (
              <div className="flex flex-wrap items-center gap-2 pb-1.5 text-sm">
                <CalendarDays className="size-4 text-muted-foreground" />
                <span className="tabular-nums">{periodLabel(data.periodo)}</span>
                <Badge variant={data.periodo.fechado_em ? 'secondary' : 'outline'}>
                  {data.periodo.fechado_em ? 'Fechado' : 'Em aberto'}
                </Badge>
              </div>
            )}
          </div>
        )}
        {!enabled ? (
          <Alert><AlertCircle className="size-4" /><AlertDescription>{'Seu perfil n\u00e3o tem acesso aos Gatilhos.'}</AlertDescription></Alert>
        ) : query.isPending ? (
          <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando Gatilhos
          </p>
        ) : query.isError ? (
          <Alert variant="destructive"><AlertCircle className="size-4" /><AlertDescription>{query.error.message}</AlertDescription></Alert>
        ) : !data?.possui_vinculo ? (
          <p className="py-5 text-sm text-muted-foreground">{'Seu login ainda n\u00e3o tem um v\u00ednculo de Gatilhos validado.'}</p>
        ) : !data.rows.length ? (
          <p className="py-5 text-sm text-muted-foreground">{'Nenhum resultado dispon\u00edvel neste per\u00edodo.'}</p>
        ) : isAdmin ? (
          <GatilhosEquipe
            rows={data.rows}
            fechado={Boolean(data.periodo?.fechado_em)}
            filters={filters}
            onChange={setFilters}
            onLinkSaved={refreshLinks}
          />
        ) : (
          data.rows.map((result) => <MeuGatilho key={result.id_externo} result={result} fechado={Boolean(data.periodo?.fechado_em)} />)
        )}
      </main>
    </div>
  );
}
