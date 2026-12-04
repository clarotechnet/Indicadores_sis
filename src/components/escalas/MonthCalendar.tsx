import React, { useMemo, useRef, useState } from 'react';
import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfWeek,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import {
  groupScheduleDayEntries,
  scheduleDayEntries,
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_STYLES,
} from '@/lib/escalas';
import type { EscalaTecnico } from '@/types/database';
import ScheduleDayDialog from './ScheduleDayDialog';

type Props = {
  month: string;
  rows: EscalaTecnico[];
  individual: boolean;
};

const DAY_TOTALS = [
  { kind: 'work', label: 'trabalhando', short: 'T' },
  { kind: 'off', label: 'Folga', short: 'F' },
] as const;

const MonthCalendar = ({ month, rows, individual }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const today = format(new Date(), 'yyyy-MM-dd');
  const [selectedDate, setSelectedDate] = useState(() =>
    today.startsWith(`${month}-`) ? today : `${month}-01`,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const days = useMemo(() => {
    const first = parseISO(`${month}-01`);
    return eachDayOfInterval({ start: startOfWeek(first), end: endOfWeek(endOfMonth(first)) }).map(
      (day) => {
        const date = format(day, 'yyyy-MM-dd');
        const inMonth = isSameMonth(day, first);
        const entries = inMonth ? scheduleDayEntries(rows, date) : [];
        const codes = individual
          ? [
              ...new Map(
                entries.filter((entry) => entry.code).map((entry) => [entry.code, entry]),
              ).values(),
            ]
          : [];
        const roster = !individual && inMonth ? groupScheduleDayEntries(entries) : null;
        const totals = roster
          ? { work: roster.work.length, off: roster.off.length, other: roster.other.length }
          : null;
        const label = totals
          ? `${totals.work} trabalhando; ${totals.off} de folga${totals.other ? `; ${totals.other} em outras situações` : ''}`
          : codes
              .map(
                (entry) =>
                  `${entry.code}, ${entry.excludedM2 ? 'Sem atividade' : SCHEDULE_DAY_LABELS[entry.kind]}`,
              )
              .join('; ');
        return { day, date, inMonth, codes, totals, label };
      },
    );
  }, [month, rows, individual]);

  const focusDay = (event: React.KeyboardEvent, index: number) => {
    const changes: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    let next = index;
    if (event.key in changes) next += changes[event.key];
    else if (event.key === 'Home') next = index - (index % 7);
    else if (event.key === 'End') next = index + 6 - (index % 7);
    else return;
    const day = days[next];
    if (!day?.inMonth) return;
    event.preventDefault();
    setSelectedDate(day.date);
    root.current?.querySelector<HTMLButtonElement>(`[data-date="${day.date}"]`)?.focus();
  };
  return (
    <>
      <div
        ref={root}
        className="overflow-hidden rounded-md border bg-card"
        aria-label={`Escala de ${format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: ptBR })}`}
      >
        <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-semibold text-muted-foreground">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day) => (
            <div key={day} className="py-3">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map(({ day, date, inMonth, codes, totals, label }, index) => (
            <button
              key={date}
              type="button"
              disabled={!inMonth}
              data-date={date}
              tabIndex={date === selectedDate ? 0 : -1}
              aria-pressed={date === selectedDate}
              aria-haspopup={inMonth ? 'dialog' : undefined}
              aria-label={`${format(day, 'dd/MM/yyyy')}: ${label || 'Sem escala'}`}
              title={label || undefined}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setSelectedDate(date);
                setDialogOpen(true);
              }}
              onKeyDown={(event) => focusDay(event, index)}
              className={cn(
                'relative flex h-[104px] min-w-0 cursor-pointer flex-col items-start gap-1 border-b border-r p-1 text-left transition-colors last:border-r-0 hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:h-[126px] sm:gap-1.5 sm:p-3',
                !inMonth && 'cursor-default bg-muted/20 text-muted-foreground/50',
                date === selectedDate && 'bg-primary/5 ring-2 ring-inset ring-primary',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold sm:text-sm',
                  date === today && 'bg-primary text-primary-foreground',
                )}
              >
                {format(day, 'd')}
              </span>
              {individual
                ? codes.slice(0, 2).map((entry) => (
                    <span
                      key={entry.code}
                      className={cn(
                        'block w-full truncate rounded border px-1 py-1 text-[10px] font-semibold sm:px-1.5 sm:text-xs',
                        SCHEDULE_DAY_STYLES[entry.excludedM2 ? 'empty' : entry.kind],
                      )}
                    >
                      {entry.code}
                    </span>
                  ))
                : totals &&
                  DAY_TOTALS.map(({ kind, label: totalLabel, short }) => (
                    <span
                      key={kind}
                      className={cn(
                        'flex h-5 w-full shrink-0 items-center gap-0.5 whitespace-nowrap rounded border px-0.5 text-[10px] leading-none sm:gap-1 sm:px-1.5 sm:text-xs',
                        SCHEDULE_DAY_STYLES[kind],
                      )}
                    >
                      <span className="shrink-0 font-semibold tabular-nums">{totals[kind]}</span>
                      <span className="hidden min-w-0 truncate md:inline">{totalLabel}</span>
                      <span className="md:hidden">{short}</span>
                    </span>
                  ))}
              {totals && totals.other > 0 && (
                <span className="text-[10px] leading-none text-muted-foreground">
                  +{totals.other}
                  <span className="hidden md:inline"> outras</span>
                </span>
              )}
              {individual && inMonth && !codes.length && (
                <span className="text-[10px] text-muted-foreground sm:text-xs">—</span>
              )}
              {codes.length > 2 && individual && (
                <span className="text-[10px] text-muted-foreground">+{codes.length - 2}</span>
              )}
            </button>
          ))}
        </div>
      </div>
      <ScheduleDayDialog
        date={selectedDate}
        rows={rows}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCloseAutoFocus={(event) => {
          if (!opener.current?.isConnected) return;
          event.preventDefault();
          opener.current.focus({ preventScroll: true });
        }}
      />
    </>
  );
};

export default MonthCalendar;
