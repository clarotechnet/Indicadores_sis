export const GATILHO_CIDADES = ['NATAL/PARNAMIRIM', 'FORTALEZA', 'MOSSOR\u00d3', 'RECIFE'] as const;
export type GatilhoCidade = typeof GATILHO_CIDADES[number];
export const GATILHO_TIPOS = ['DUPLA', 'INDIVIDUAL_CARRO', 'MOTO', 'DESCONEXAO'] as const;
export type GatilhoTipo = typeof GATILHO_TIPOS[number];

export type GatilhoVinculo = {
  id_externo: string;
  titular: string;
  login_tecnico: string | null;
  cidade: GatilhoCidade | null;
  supervisor: string | null;
};

export type GatilhoVinculoCadastrado = GatilhoVinculo & { cadastro_nome: string | null };

export type GatilhoPeriodo = {
  inicio: string;
  fim: string;
  fechado_em: string | null;
};

type GatilhoOficial = {
  id_externo: string;
  titular: string | null;
  cidade: GatilhoCidade | null;
  tipo: GatilhoTipo | null;
  pontuacao: number;
  valor_instalador: number;
  valor_auxiliar: number;
  valor_deslocamento: number;
  nivel_atual: number | null;
  proximo_nivel: number | null;
  proxima_meta: number | null;
  premio: number;
};

export type GatilhoResultado = GatilhoOficial & {
  login_tecnico: string | null;
  supervisor: string | null;
  vinculo: 'confirmado' | 'pendente' | 'ausente';
};

export type GatilhosResponse = {
  periodos: GatilhoPeriodo[];
  periodo: GatilhoPeriodo | null;
  rows: GatilhoResultado[];
  possui_vinculo: boolean;
};

export const isImperiumId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9]{1,20}$/.test(value);

export const normalizeGatilhoName = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();

export function gatilhoCidade(value: string): GatilhoCidade | null {
  const key = normalizeGatilhoName(value).replace(/\s*\/\s*/g, '/');
  if (key === 'NATAL' || key === 'PARNAMIRIM') return 'NATAL/PARNAMIRIM';
  return GATILHO_CIDADES.find((cidade) => normalizeGatilhoName(cidade) === key) ?? null;
}

export function isGatilhoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function readPeriodo(value: unknown): GatilhoPeriodo {
  const p = record(value);
  if (
    !p || !isGatilhoDate(p.inicio) || !isGatilhoDate(p.fim) || p.fim < p.inicio ||
    (p.fechado_em !== null && (typeof p.fechado_em !== 'string' || !Number.isFinite(Date.parse(p.fechado_em))))
  ) throw new Error('Periodo oficial invalido.');
  return { inicio: p.inicio, fim: p.fim, fechado_em: p.fechado_em as string | null };
}

const amount = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('Valor oficial invalido.');
  return value;
};
const level = (value: unknown): number | null => {
  if (value === null) return null;
  const n = amount(value);
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new Error('Faixa oficial invalida.');
  return n;
};

function readResultado(value: unknown): GatilhoOficial {
  const r = record(value);
  if (
    !r || typeof r.id_externo !== 'string' || !r.id_externo.trim() ||
    (r.titular !== null && typeof r.titular !== 'string') ||
    (r.cidade !== null && !GATILHO_CIDADES.some((cidade) => cidade === r.cidade)) ||
    (r.tipo !== null && !GATILHO_TIPOS.some((tipo) => tipo === r.tipo))
  ) throw new Error('Resultado oficial invalido.');
  return {
    id_externo: r.id_externo,
    titular: (r.titular as string | null)?.trim() || null,
    cidade: r.cidade as GatilhoCidade | null,
    tipo: r.tipo as GatilhoTipo | null,
    pontuacao: amount(r.pontuacao),
    valor_instalador: amount(r.valor_instalador),
    valor_auxiliar: amount(r.valor_auxiliar),
    valor_deslocamento: amount(r.valor_deslocamento),
    nivel_atual: level(r.nivel_atual),
    proximo_nivel: level(r.proximo_nivel),
    proxima_meta: r.proxima_meta === null ? null : amount(r.proxima_meta),
    premio: amount(r.premio),
  };
}

export function readGatilhosOficiais(value: unknown, inicio: string | null) {
  const body = record(value);
  if (!body || body.completo !== true || !Array.isArray(body.periodos) || !Array.isArray(body.rows))
    throw new Error('Resultado oficial incompleto.');
  const periodos = body.periodos.map(readPeriodo);
  const periodo = body.periodo === null ? null : readPeriodo(body.periodo);
  const rows = body.rows.map(readResultado);
  if (
    (!periodo && rows.length > 0) ||
    (periodo && ((inicio !== null && inicio !== periodo.inicio) ||
      !periodos.some((p) => p.inicio === periodo.inicio && p.fim === periodo.fim && p.fechado_em === periodo.fechado_em))) ||
    new Set(rows.map((r) => r.id_externo)).size !== rows.length
  ) throw new Error('Periodo oficial inconsistente.');
  return { periodos, periodo, rows };
}

export const canReadGatilhos = (profile: { status_aprovacao: string; role: string } | null) =>
  profile?.status_aprovacao === 'aprovado' && (profile.role === 'admin' || profile.role === 'tecnico');

export function scopeGatilhos(
  rows: GatilhoOficial[],
  vinculos: GatilhoVinculoCadastrado[],
  access: { role: 'admin' } | { role: 'tecnico'; login: string },
): GatilhoResultado[] {
  const byId = new Map(vinculos.map((v) => [v.id_externo, v]));
  return rows.flatMap((row) => {
    const v = byId.get(row.id_externo);
    const confirmed = Boolean(
      v?.cadastro_nome && v.login_tecnico && v.cidade && v.cidade === row.cidade && row.titular &&
      normalizeGatilhoName(v.titular) === normalizeGatilhoName(row.titular),
    );
    if (access.role === 'tecnico' && (!confirmed || v?.login_tecnico !== access.login)) return [];
    return [{
      ...row,
      login_tecnico: confirmed ? v!.login_tecnico : null,
      supervisor: confirmed ? v!.supervisor : null,
      vinculo: confirmed ? 'confirmado' : v ? 'pendente' : 'ausente',
    }];
  });
}
