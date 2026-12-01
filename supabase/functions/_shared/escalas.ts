export type ScheduleLinkStatus = 'vinculado' | 'sem_login' | 'nao_cadastrado' | 'ambiguo';

export type SchedulePerson = {
  cidade: string;
  setor: string;
  pessoa_chave: string;
  nome: string;
  login_origem: string;
  login_tecnico: string | null;
  cargo: string;
  folga_fixa: string;
  ciclo: string | null;
  dias: Record<string, string>;
  vinculo_status: ScheduleLinkStatus;
};

export type ScheduleTechnician = { login: string; nome: string; cidade: string; ativo: boolean };
export type ScheduleProfile = { role: string; status_aprovacao: string };

export const canSyncSchedules = (profile: ScheduleProfile | null) =>
  profile?.role === 'admin' && profile.status_aprovacao === 'aprovado';

export const isScheduleMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);

export const normalizeScheduleText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

export const scheduleCity = (value: string) => {
  const key = normalizeScheduleText(value).replace(/[^A-Z0-9]/g, '');
  if (['NATAL', 'PARNAMIRIM', 'NATALPARNAMIRIM'].includes(key)) return 'NATAL/PARNAMIRIM';
  if (key === 'MOSSORO') return 'MOSSORÓ';
  return value.trim().toLocaleUpperCase('pt-BR');
};

export const scheduleMonthDates = (month: string): string[] => {
  if (!isScheduleMonth(month)) throw new Error('Informe um mês válido.');
  const [year, number] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from(
    { length: count },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  );
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('A origem retornou uma escala inválida.');
  return value as Record<string, unknown>;
};
const validDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const workCycle = (value: unknown) => {
  const cycles = text(value)
    .split('|')
    .map((part) =>
      part
        .trim()
        .match(/(?:^|[-–—]\s*)(5\s*[x×]\s*2|6\s*[x×]\s*1)$/i)?.[1]
        ?.replace(/\s+/g, '')
        .replace(/x/i, '×'),
    );
  return cycles[0] && cycles.every((cycle) => cycle === cycles[0]) ? cycles[0] : null;
};

// Same published schedule_uploads contract consumed by RH; drafts are never requested.
export const readOfficialSchedules = (
  value: unknown,
  month: string,
  technicians: ScheduleTechnician[],
): SchedulePerson[] => {
  if (!isScheduleMonth(month) || !Array.isArray(value))
    throw new Error('A origem não retornou a competência completa.');
  const scopes = new Set<string>();
  const people = new Map<string, SchedulePerson>();
  for (const item of value) {
    const source = record(item);
    const cidade = scheduleCity(text(source.city));
    const setor = text(source.sector);
    const scope = JSON.stringify([cidade, setor]);
    if (!cidade || !setor || source.schedule_month !== `${month}-01` || scopes.has(scope)) {
      throw new Error('A origem retornou cidade, frente ou competência inválida ou repetida.');
    }
    scopes.add(scope);
    const payload = record(source.payload);
    if (
      !Array.isArray(payload.dates) ||
      !payload.dates.every(validDate) ||
      !Array.isArray(payload.people)
    ) {
      throw new Error('A origem retornou datas ou colaboradores inválidos.');
    }
    for (const entry of payload.people) {
      const person = record(entry);
      const nome = text(person.name);
      if (!nome) throw new Error('A origem retornou um colaborador sem nome.');
      const rawLogin = text(person.login).toUpperCase();
      const login = ['FORATOA', 'SEMLOGIN', 'NA', '-'].includes(
        normalizeScheduleText(rawLogin).replace(/\s/g, ''),
      )
        ? ''
        : rawLogin;
      const days = Object.entries(record(person.assignments)).sort(([a], [b]) =>
        a.localeCompare(b),
      );
      if (days.some(([date, code]) => !validDate(date) || typeof code !== 'string')) {
        throw new Error('A origem retornou marcações de escala inválidas.');
      }
      const row: SchedulePerson = {
        cidade,
        setor,
        nome,
        login_origem: login,
        login_tecnico: null,
        pessoa_chave: JSON.stringify([login, normalizeScheduleText(nome)]),
        cargo: text(person.jobTitle),
        folga_fixa: text(person.fixedRest),
        ciclo: workCycle(source.source_sheet),
        dias: Object.fromEntries(
          days
            .filter(([date, code]) => date.startsWith(`${month}-`) && text(code))
            .map(([date, code]) => [date, text(code)]),
        ),
        vinculo_status: login ? 'nao_cadastrado' : 'sem_login',
      };
      const key = JSON.stringify([scope, row.pessoa_chave]);
      const previous = people.get(key);
      if (previous && JSON.stringify(previous) !== JSON.stringify(row))
        throw new Error('A origem retornou marcações divergentes para a mesma pessoa.');
      people.set(key, row);
    }
  }

  const rows = [...people.values()];
  const groups = new Map<string, SchedulePerson[]>();
  for (const row of rows) {
    if (!row.login_origem) continue;
    const key = JSON.stringify([row.cidade, row.login_origem]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const first = group[0];
    const directory = technicians.filter(
      (technician) =>
        technician.ativo &&
        scheduleCity(technician.cidade) === first.cidade &&
        technician.login.trim().toUpperCase() === first.login_origem,
    );
    if (!directory.length) continue;
    const names = new Set(group.map((person) => normalizeScheduleText(person.nome)));
    const registeredNames = new Set(
      directory.map((technician) => normalizeScheduleText(technician.nome)),
    );
    const shared = names.size > 1 || registeredNames.size > 1;
    for (const row of group) {
      const matches =
        !shared ||
        (registeredNames.size === 1 && registeredNames.has(normalizeScheduleText(row.nome)));
      row.login_tecnico = matches ? row.login_origem : null;
      row.vinculo_status = matches ? 'vinculado' : 'ambiguo';
    }
  }
  return rows.sort(
    (a, b) =>
      a.cidade.localeCompare(b.cidade) ||
      a.setor.localeCompare(b.setor) ||
      a.pessoa_chave.localeCompare(b.pessoa_chave),
  );
};
