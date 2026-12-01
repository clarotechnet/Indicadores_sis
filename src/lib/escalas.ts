import {
  normalizeScheduleText,
  scheduleCity,
  scheduleMonthDates,
} from '../../supabase/functions/_shared/escalas';
import type { DadoTecnico, EscalaTecnico } from '@/types/database';

export {
  isScheduleMonth,
  scheduleCity,
  scheduleMonthDates,
} from '../../supabase/functions/_shared/escalas';

export type ScheduleDayKind =
  | 'work'
  | 'off'
  | 'vacation'
  | 'leave'
  | 'absence'
  | 'certificate'
  | 'empty';
export const SCHEDULE_DAY_LABELS: Record<ScheduleDayKind, string> = {
  work: 'Trabalho / turno',
  off: 'Folga',
  vacation: 'Férias',
  leave: 'Licença / afastamento',
  absence: 'Falta',
  certificate: 'Atestado',
  empty: 'Sem escala',
};
export const SCHEDULE_DAY_STYLES: Record<ScheduleDayKind, string> = {
  work: 'border-blue-200 bg-blue-50 text-blue-900',
  off: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  vacation: 'border-amber-200 bg-amber-50 text-amber-900',
  leave: 'border-violet-200 bg-violet-50 text-violet-900',
  absence: 'border-red-200 bg-red-50 text-red-900',
  certificate: 'border-cyan-200 bg-cyan-50 text-cyan-900',
  empty: 'border-border bg-muted/40 text-muted-foreground',
};

// Matches the RH/Supervisores day categories, including the sector-specific M.2 convention.
export const classifyScheduleDay = (code: string, sector: string) => {
  const value = normalizeScheduleText(code).toLowerCase();
  let kind: ScheduleDayKind = 'work';
  if (!value) kind = 'empty';
  else if (value === 'f' || value.includes('folga') || value === 'bh') kind = 'off';
  else if (value.includes('falta')) kind = 'absence';
  else if (value === 'at' || value.includes('atest')) kind = 'certificate';
  else if (value === 'fe' || value.includes('ferias')) kind = 'vacation';
  else if (value === 'l' || /\b(lcc|lic|licenca|afast)/.test(value)) kind = 'leave';
  const m2Sectors = ['mdu', 'construcao', 'desconexao'];
  const excludedM2 =
    kind === 'work' &&
    m2Sectors.includes(
      normalizeScheduleText(sector)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ''),
    ) &&
    value.replace(/[^a-z0-9]/g, '') === 'm2';
  return { kind, worked: kind === 'work' && !excludedM2, excludedM2 };
};

const sectorLabels: Record<string, string> = {
  'adesao-servico': 'Adesão-Serviço',
  adesao: 'Adesão',
  servico: 'Serviço',
  desconexao: 'Desconexão',
  mdu: 'MDU',
  vt: 'VT',
  construcao: 'Construção',
  'controle-operacional': 'Controle operacional',
  manutencao: 'Manutenção',
  instalacao: 'Instalação',
  supervisao: 'Supervisão',
};
export const scheduleSectorLabel = (sector: string) =>
  sectorLabels[sector] ??
  sector
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export const schedulePersonKey = (row: EscalaTecnico) =>
  JSON.stringify([row.cidade, row.pessoa_chave]);

export type ScheduleSupervisorAssignment = Pick<DadoTecnico, 'cidade' | 'login' | 'supervisor'>;

type ScheduleSupervisorOption = { value: string; label: string };

const supervisorLoginKey = (city: string, login: string) =>
  JSON.stringify([scheduleCity(city), login.trim().toUpperCase()]);

export const indexScheduleSupervisors = (
  rows: EscalaTecnico[],
  directory: ScheduleSupervisorAssignment[],
) => {
  const byLogin = new Map<string, ScheduleSupervisorOption | null>();
  for (const entry of directory) {
    const label = entry.supervisor?.trim();
    if (!label) continue;
    const value = normalizeScheduleText(label);
    const key = supervisorLoginKey(entry.cidade, entry.login);
    const previous = byLogin.get(key);
    if (previous === undefined) byLogin.set(key, { value, label });
    else if (previous?.value !== value) byLogin.set(key, null);
  }

  const byRow = new Map<number, ScheduleSupervisorOption>();
  for (const row of rows) {
    // Unresolved source logins can be shared by different people.
    if (!row.login_tecnico || row.vinculo_status !== 'vinculado') continue;
    const supervisor = byLogin.get(supervisorLoginKey(row.cidade, row.login_tecnico));
    if (supervisor) byRow.set(row.id, supervisor);
  }
  return byRow;
};

export const scheduleDayEntries = (rows: EscalaTecnico[], date: string) =>
  rows.map((row) => ({
    row,
    code: row.dias[date] ?? '',
    ...classifyScheduleDay(row.dias[date] ?? '', row.setor),
  }));

type ScheduleDayEntry = ReturnType<typeof scheduleDayEntries>[number];

export type ScheduleDayPerson = {
  key: string;
  entries: ScheduleDayEntry[];
};

export const groupScheduleDayEntries = (entries: ScheduleDayEntry[]) => {
  const people = new Map<string, ScheduleDayPerson>();
  for (const entry of entries) {
    const key = schedulePersonKey(entry.row);
    const person = people.get(key);
    if (person) person.entries.push(entry);
    else people.set(key, { key, entries: [entry] });
  }

  const roster: Record<'work' | 'off' | 'other', ScheduleDayPerson[]> = {
    work: [],
    off: [],
    other: [],
  };
  for (const person of people.values()) {
    // One count per person, even if the schedule has entries in several fronts.
    const statuses = person.entries.filter((entry) => entry.kind !== 'empty');
    if (statuses.some((entry) => entry.worked)) roster.work.push(person);
    else if (statuses.length && statuses.every((entry) => entry.kind === 'off')) {
      roster.off.push(person);
    } else roster.other.push(person);
  }
  return roster;
};

export const summarizeSchedule = (rows: EscalaTecnico[], month: string) => {
  const summary = {
    work: 0,
    off: 0,
    vacation: 0,
    leave: 0,
    absence: 0,
    certificate: 0,
    empty: 0,
    m2: 0,
  };
  for (const date of scheduleMonthDates(month)) {
    for (const entry of scheduleDayEntries(rows, date)) {
      if (entry.excludedM2) summary.m2++;
      else summary[entry.kind]++;
    }
  }
  return summary;
};
