import { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  groupScheduleDayEntries,
  scheduleDayEntries,
  scheduleSectorLabel,
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_STYLES,
  type ScheduleDayPerson,
} from '@/lib/escalas';
import { cn } from '@/lib/utils';
import type { EscalaTecnico } from '@/types/database';

const GROUPS = [
  { key: 'work', label: 'Trabalhando', heading: 'Trabalhando' },
  { key: 'off', label: 'De folga', heading: 'De folga' },
  { key: 'other', label: 'Outros', heading: 'Outras situações' },
] as const;
const LIST_CLASS = 'mt-0 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5';

type Props = {
  date: string;
  rows: EscalaTecnico[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
};

const DayPeople = ({ title, people }: { title: string; people: ScheduleDayPerson[] }) => (
  <section aria-label={title}>
    <h3 className="border-b py-2 text-sm font-semibold">{title}</h3>
    <ul className="divide-y">
      {people.map(({ key, entries }) => {
        const { row } = entries[0];
        return (
          <li
            key={key}
            className="grid min-w-0 gap-1.5 py-2.5 sm:grid-cols-2 sm:items-center sm:gap-3"
          >
            <div className="min-w-0 break-words">
              <p className="text-sm font-medium">{row.nome}</p>
              <p className="text-xs text-muted-foreground">
                {entries.length === 1 && `${scheduleSectorLabel(row.setor)} · `}
                {row.cidade}
              </p>
            </div>
            <div className="flex min-w-0 flex-wrap gap-1 sm:justify-end">
              {entries.map((entry) => {
                const kind = entry.excludedM2 ? 'empty' : entry.kind;
                const label = entry.excludedM2 ? 'Sem atividade' : SCHEDULE_DAY_LABELS[kind];
                return (
                  <Badge
                    key={entry.row.id}
                    variant="outline"
                    className={cn(
                      'max-w-full whitespace-normal break-words rounded',
                      SCHEDULE_DAY_STYLES[kind],
                    )}
                  >
                    {entries.length > 1 && `${scheduleSectorLabel(entry.row.setor)} · `}
                    {entry.code &&
                      entry.code.toLowerCase() !== label.toLowerCase() &&
                      `${entry.code} · `}
                    {label}
                  </Badge>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  </section>
);

const ScheduleDayDialog = ({ date, rows, open, onOpenChange, onCloseAutoFocus }: Props) => {
  const roster = useMemo(
    () => groupScheduleDayEntries(scheduleDayEntries(rows, date)),
    [rows, date],
  );
  const total = roster.work.length + roster.off.length + roster.other.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-lg p-0 [&>button]:right-2 [&>button]:top-2 [&>button]:flex [&>button]:size-9 [&>button]:items-center [&>button]:justify-center"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12 text-left sm:pl-5">
          <DialogTitle className="flex items-center gap-2 leading-snug tracking-normal">
            <CalendarDays className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="block first-letter:uppercase">
              {format(parseISO(date), "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </span>
          </DialogTitle>
          <DialogDescription>Escala do dia</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="all" className="flex min-h-0 flex-col">
          <TabsList
            aria-label="Situação na escala"
            className="grid h-auto w-full shrink-0 grid-cols-2 gap-1 rounded-none border-b bg-muted/40 px-3 py-2 min-[520px]:grid-cols-4 sm:px-4"
          >
            <TabsTrigger
              value="all"
              className="min-w-0 justify-between gap-1 px-2 text-xs sm:text-sm"
            >
              Todos{' '}
              <span className="rounded border bg-background px-1.5 tabular-nums">{total}</span>
            </TabsTrigger>
            {GROUPS.map(({ key, label }) => (
              <TabsTrigger
                key={key}
                value={key}
                className="min-w-0 justify-between gap-1 px-2 text-xs sm:text-sm"
              >
                {label}{' '}
                <span
                  className={cn(
                    'rounded border px-1.5 tabular-nums',
                    SCHEDULE_DAY_STYLES[key === 'other' ? 'empty' : key],
                  )}
                >
                  {roster[key].length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="all" className={cn(LIST_CLASS, 'space-y-4')}>
            {GROUPS.map(({ key, heading }) =>
              roster[key].length > 0 ? (
                <DayPeople key={key} title={heading} people={roster[key]} />
              ) : null,
            )}
          </TabsContent>
          {GROUPS.map(({ key, heading }) => (
            <TabsContent key={key} value={key} className={LIST_CLASS}>
              {roster[key].length ? (
                <DayPeople title={heading} people={roster[key]} />
              ) : (
                <p className="py-5 text-sm text-muted-foreground">Nenhuma pessoa nesta situação.</p>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

export default ScheduleDayDialog;
