import { describe, expect, it } from 'vitest';
import {
  canSyncSchedules,
  readOfficialSchedules,
  scheduleMonthDates,
} from '../../supabase/functions/_shared/escalas';
import {
  classifyScheduleDay,
  groupScheduleDayEntries,
  indexScheduleSupervisors,
  scheduleDayEntries,
  summarizeSchedule,
} from '@/lib/escalas';
import type { EscalaTecnico } from '@/types/database';

const technician = {
  login: 'Z123',
  nome: 'JOAO DA SILVA',
  cidade: 'NATAL/PARNAMIRIM',
  ativo: true,
};
const person = (
  name = 'João da Silva',
  login = ' z123 ',
): {
  name: string;
  login: string;
  jobTitle: string;
  fixedRest: string;
  assignments: Record<string, string>;
} => ({
  name,
  login,
  jobTitle: 'Técnico',
  fixedRest: 'Quarta',
  assignments: { '2026-12-01': 'M. 1', '2026-12-02': 'Folga' },
});
const source = (people = [person()]) => ({
  city: 'natal',
  sector: 'adesao-servico',
  schedule_month: '2026-12-01',
  source_sheet: 'Dezembro 2026 - 5x2',
  payload: { dates: ['2026-12-01', '2026-12-02'], people },
});

describe('schedule supervisor assignments', () => {
  it('uses the confirmed login and city without assigning shared-login assistants', () => {
    const month = '2026-12';
    const rows = readOfficialSchedules([source([person(), person('Auxiliar')])], month, [
      technician,
    ]).map((row, index) => ({ ...row, id: index + 1, mes: `${month}-01` }));
    const linked = rows.find((row) => row.login_tecnico === 'Z123')!;
    const assistant = rows.find((row) => row.login_tecnico === null)!;
    const otherCity = { ...linked, id: 3, cidade: 'RECIFE' };
    const supervisors = indexScheduleSupervisors(
      [...rows, otherCity],
      [
        { login: ' z123 ', cidade: 'Natal', supervisor: '  João Supervisor  ' },
        { login: 'Z123', cidade: 'RECIFE', supervisor: 'MARIA SUPERVISORA' },
      ],
    );

    expect(supervisors.get(linked.id)).toEqual({
      value: 'JOAO SUPERVISOR',
      label: 'João Supervisor',
    });
    expect(supervisors.get(otherCity.id)?.value).toBe('MARIA SUPERVISORA');
    expect(supervisors.has(assistant.id)).toBe(false);
  });

  it('does not pick one of two conflicting supervisors for the same login and city', () => {
    const [personRow] = readOfficialSchedules([source()], '2026-12', [technician]);
    const rows = [{ ...personRow, id: 1, mes: '2026-12-01' }];
    const link = { login: 'Z123', cidade: 'NATAL/PARNAMIRIM' };
    expect(
      indexScheduleSupervisors(rows, [
        { ...link, supervisor: 'SUPERVISOR A' },
        { ...link, supervisor: 'SUPERVISOR B' },
      ]).size,
    ).toBe(0);
  });
});

describe('daily roster', () => {
  it('counts a person once across fronts and keeps all of their marks', () => {
    const date = '2026-12-01';
    const [personRow] = readOfficialSchedules([source()], '2026-12', [technician]);
    const working = { ...personRow, id: 1, mes: date };
    const off = { ...working, id: 3, pessoa_chave: 'off', dias: { [date]: 'F' } };
    const idle = {
      ...working,
      id: 5,
      pessoa_chave: 'idle',
      setor: 'mdu',
      dias: { [date]: 'M.2' },
    };
    const roster = groupScheduleDayEntries(
      scheduleDayEntries(
        [
          working,
          { ...working, id: 2, setor: 'vt', dias: { [date]: 'F' } },
          off,
          { ...off, id: 4, setor: 'vt' },
          idle,
          { ...idle, id: 6, pessoa_chave: 'vacation', dias: { [date]: 'FE' } },
        ],
        date,
      ),
    );

    expect(roster.work).toHaveLength(1);
    expect(roster.work[0].entries.map(({ code }) => code)).toEqual(['M. 1', 'F']);
    expect(roster.off).toHaveLength(1);
    expect(roster.off[0].entries).toHaveLength(2);
    expect(roster.other.map(({ entries }) => entries[0].code)).toEqual(['M.2', 'FE']);
  });
});

describe('official schedule boundary', () => {
  it('preserves official codes, declared rest and cycle, and links by login and city', () => {
    const rows = readOfficialSchedules([source()], '2026-12', [technician]);
    expect(rows[0]).toMatchObject({
      nome: 'João da Silva',
      cidade: 'NATAL/PARNAMIRIM',
      login_tecnico: 'Z123',
      ciclo: '5×2',
      folga_fixa: 'Quarta',
      dias: person().assignments,
    });
  });
  it('does not bind a login using a name match alone or a different city', () => {
    expect(
      readOfficialSchedules([source()], '2026-12', [{ ...technician, login: 'Z456' }])[0]
        .login_tecnico,
    ).toBeNull();
    expect(
      readOfficialSchedules([source()], '2026-12', [{ ...technician, cidade: 'RECIFE' }])[0]
        .login_tecnico,
    ).toBeNull();
  });
  it('keeps a shared-login assistant separate from the technician', () => {
    const rows = readOfficialSchedules(
      [source([person(), person('Auxiliar de exemplo')])],
      '2026-12',
      [technician],
    );
    expect(rows.find((row) => row.nome === 'João da Silva')?.login_tecnico).toBe('Z123');
    expect(rows.find((row) => row.nome === 'Auxiliar de exemplo')).toMatchObject({
      login_tecnico: null,
      vinculo_status: 'ambiguo',
    });
  });
  it('fails closed for abbreviated names when a shared login cannot be resolved', () => {
    const rows = readOfficialSchedules([source([person(), person('Outra pessoa')])], '2026-12', [
      { ...technician, nome: 'JOAO' },
    ]);
    expect(
      rows.every((row) => row.login_tecnico === null && row.vinculo_status === 'ambiguo'),
    ).toBe(true);
  });
  it('does not expose inactive technician or placeholder login records to technicians', () => {
    expect(
      readOfficialSchedules([source()], '2026-12', [{ ...technician, ativo: false }])[0]
        .login_tecnico,
    ).toBeNull();
    expect(
      readOfficialSchedules([source([person('Pessoa', 'FORA TOA')])], '2026-12', [technician])[0],
    ).toMatchObject({ login_origem: '', login_tecnico: null, vinculo_status: 'sem_login' });
  });
  it('rejects malformed responses and foreign periods instead of replacing a saved month', () => {
    expect(() => readOfficialSchedules(undefined, '2026-12', [])).toThrow();
    expect(() =>
      readOfficialSchedules([{ ...source(), schedule_month: '2026-11-01' }], '2026-12', []),
    ).toThrow();
    expect(() => readOfficialSchedules([source(), source()], '2026-12', [])).toThrow();
    const invalid = { ...person(), assignments: { '2026-02-31': 'M. 1' } };
    expect(() => readOfficialSchedules([source([invalid])], '2026-12', [])).toThrow();
  });
  it('keeps only the selected month without inferring a cycle or rest', () => {
    const row = source();
    row.source_sheet = 'Dezembro 2026';
    const input = {
      ...row,
      payload: {
        ...row.payload,
        people: [
          {
            ...person(),
            fixedRest: '',
            assignments: { '2026-11-30': 'M. 1', '2026-12-01': 'Folga', '2027-01-01': 'M. 1' },
          },
        ],
      },
    };
    expect(readOfficialSchedules([input], '2026-12', [technician])[0]).toMatchObject({
      ciclo: null,
      folga_fixa: '',
      dias: { '2026-12-01': 'Folga' },
    });
  });
  it('produces stable content independently of source order', () => {
    const people = [person(), person('Outra pessoa', 'Z456')];
    expect(readOfficialSchedules([source(people)], '2026-12', [technician])).toEqual(
      readOfficialSchedules([source([...people].reverse())], '2026-12', [technician]),
    );
  });
});

describe('schedule month and categories', () => {
  it('builds complete leap months and rejects invalid month inputs', () => {
    expect(scheduleMonthDates('2028-02')).toHaveLength(29);
    expect(scheduleMonthDates('2026-02')).toHaveLength(28);
    expect(scheduleMonthDates('2026-12').at(-1)).toBe('2026-12-31');
    expect(() => scheduleMonthDates('2026-13')).toThrow();
  });
  it('uses the same M.2 exception as RH only for its defined sectors', () => {
    expect(classifyScheduleDay('M. 2', 'desconexao')).toMatchObject({
      worked: false,
      excludedM2: true,
    });
    expect(classifyScheduleDay('M. 2', 'adesao-servico')).toMatchObject({
      worked: true,
      excludedM2: false,
    });
    expect(classifyScheduleDay('AT', 'vt').kind).toBe('certificate');
    expect(classifyScheduleDay('Férias', 'vt').kind).toBe('vacation');
    expect(classifyScheduleDay('BH', 'vt').kind).toBe('off');
    expect(classifyScheduleDay('', 'vt').kind).toBe('empty');
  });
  it('counts only the selected month rather than all imported assignments', () => {
    const rows = readOfficialSchedules([source()], '2026-12', [technician]).map((row, index) => ({
      ...row,
      id: index,
      mes: '2026-12-01',
    })) as EscalaTecnico[];
    rows[0].dias['2026-11-30'] = 'M. 1';
    expect(summarizeSchedule(rows, '2026-12')).toMatchObject({ work: 1, off: 1, empty: 29 });
  });
  it('allows only approved administrators to synchronize', () => {
    expect(canSyncSchedules({ role: 'admin', status_aprovacao: 'aprovado' })).toBe(true);
    for (const role of ['user', 'tecnico'])
      expect(canSyncSchedules({ role, status_aprovacao: 'aprovado' })).toBe(false);
    expect(canSyncSchedules({ role: 'admin', status_aprovacao: 'rejeitado' })).toBe(false);
    expect(canSyncSchedules(null)).toBe(false);
  });
});
