import { describe, expect, it } from 'vitest';
import {
  canReadGatilhos,
  isGatilhoDate,
  readGatilhosOficiais,
  scopeGatilhos,
  type GatilhoVinculoCadastrado,
} from '../../supabase/functions/_shared/gatilhos';
import { parseGatilhoMappings } from '@/lib/gatilhosMapping';

const heading = ['ID Gatilhos', 'T\u00e9cnico titular', 'Login do titular', 'Cidade', 'Supervisor', 'Auxiliar da dupla'];

describe('planilha de v\u00ednculos', () => {
  it('reads regular cells and preserves leading zeros', () => {
    const parsed = parseGatilhoMappings([
      heading, ['00501', 'PESSOA A', 'z000123', 'Natal', 'Equipe A', 'Z999'],
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0].vinculo).toEqual({
      id_externo: '00501', titular: 'PESSOA A', login_tecnico: 'Z000123',
      cidade: 'NATAL/PARNAMIRIM', supervisor: 'Equipe A',
    });
  });

  it('honors each pipe-table header and does not grant auxiliary or candidate logins', () => {
    const parsed = parseGatilhoMappings([
      ['| ' + heading.join(' | ') + ' |'],
      ['| --- | --- | --- | --- | --- | --- |'],
      ['| 501 | PESSOA A | - | NATAL | Supervisor | PESSOA C (Z999) |'],
      ['| ID Gatilhos | Nome no cadastro candidato | Login candidato | Cidade | Supervisor |'],
      ['| 502 | PESSOA B | Z123 | RECIFE | - |'],
      ['\u00a0ID Gatilhos | Titular em Gatilhos | Cidade em Gatilhos | Auxiliar da dupla | (LOGIN)'],
      ['| 503 | PESSOA D | Parnamirim | PESSOA C (T555) | (Z000222) |'],
      ['| 504 | PESSOA E | - | - | (T33333) |'],
      ['| 505 | PESSOA F | Fortaleza | (Z123) |'],
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows.map(({ vinculo, pendencia }) => [vinculo.id_externo, vinculo.login_tecnico, pendencia])).toEqual([
      ['501', null, 'sem_login'],
      ['502', null, 'login_candidato'],
      ['503', 'Z000222', null],
      ['504', 'T33333', 'sem_cidade'],
      ['505', null, 'sem_login'],
    ]);
    expect(parsed.rows[2].vinculo.supervisor).toBeNull();
  });

  it('rejects repeated IDs and missing headers', () => {
    expect(parseGatilhoMappings([
      heading, ['501', 'PESSOA A', 'Z123', 'RECIFE'], ['501', 'PESSOA B', 'Z456', 'FORTALEZA'],
    ]).errors).toHaveLength(1);
    expect(parseGatilhoMappings([['501', 'PESSOA A', 'Z123', 'RECIFE']]).errors).toHaveLength(1);
  });
});

const period = { inicio: '2026-10-01', fim: '2026-10-31', fechado_em: null };
const official = {
  id_externo: '501', titular: 'T\u00c9CNICO EXEMPLO', cidade: 'NATAL/PARNAMIRIM', tipo: 'INDIVIDUAL_CARRO',
  pontuacao: 5095.53,
  nivel_atual: null, proximo_nivel: 1, proxima_meta: 7000, premio: 0,
};
const mapping: GatilhoVinculoCadastrado = {
  id_externo: '501', titular: 'tecnico   exemplo', cidade: 'NATAL/PARNAMIRIM', login_tecnico: 'Z999111',
  supervisor: 'SUPERVISOR A', cadastro_nome: 'T. EXEMPLO',
};
const result = (rows: unknown[]) => readGatilhosOficiais({
  periodos: [period], periodo: period, rows, completo: true,
}, period.inicio);

describe('consulta dos resultados oficiais', () => {
  it('retains official score and award but removes the private breakdown for both roles', () => {
    const { rows } = result([{
      ...official, valor_instalador: 437, valor_auxiliar: 172, valor_deslocamento: 0,
      cpf: 'valor privado', vinculos: [{ auxiliar: 'Pessoa C' }],
    }]);
    expect(rows[0]).toEqual(official);
    const expected = [{ ...official, login_tecnico: 'Z999111', supervisor: 'SUPERVISOR A', vinculo: 'confirmado' }];
    expect(scopeGatilhos(rows, [mapping], { role: 'tecnico', login: 'Z999111' })).toEqual(expected);
    expect(scopeGatilhos(rows, [mapping], { role: 'admin' })).toEqual(expected);
  });

  it('requires the authenticated login, current mapping and official titular, ID and city', () => {
    const { rows } = result([
      official,
      { ...official, id_externo: '502' },
      { ...official, id_externo: '503', cidade: 'FORTALEZA' },
      { ...official, id_externo: '504', titular: 'OUTRA PESSOA' },
      { ...official, id_externo: '505', titular: null },
      { ...official, id_externo: '506' },
    ]);
    const mappings = [
      mapping,
      { ...mapping, id_externo: '502', login_tecnico: 'Z999222' },
      ...['503', '504', '505'].map((id_externo) => ({ ...mapping, id_externo })),
      { ...mapping, id_externo: '506', cadastro_nome: null },
    ];
    expect(scopeGatilhos(rows, mappings, { role: 'tecnico', login: 'Z999111' }).map((r) => r.id_externo)).toEqual(['501']);
    expect(scopeGatilhos(rows, mappings, { role: 'admin' })).toHaveLength(6);
  });

  it('does not normalize incomplete, off-period or duplicate rows into a result', () => {
    expect(() => result([{ ...official, premio: null }])).toThrow();
    expect(() => result([official, official])).toThrow();
    expect(() => readGatilhosOficiais({ completo: false }, null)).toThrow();
    expect(() => readGatilhosOficiais({ completo: true, periodos: [period], periodo: period, rows: [official] }, '2026-11-01')).toThrow();
    expect(isGatilhoDate('2026-02-30')).toBe(false);
  });

  it('allows only approved admin and technician profiles', () => {
    expect(canReadGatilhos({ status_aprovacao: 'aprovado', role: 'admin' })).toBe(true);
    expect(canReadGatilhos({ status_aprovacao: 'aprovado', role: 'tecnico' })).toBe(true);
    expect(canReadGatilhos({ status_aprovacao: 'aprovado', role: 'user' })).toBe(false);
    expect(canReadGatilhos({ status_aprovacao: 'rejeitado', role: 'tecnico' })).toBe(false);
  });
});
