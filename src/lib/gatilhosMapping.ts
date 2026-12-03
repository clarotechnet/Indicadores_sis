import {
  gatilhoCidade,
  isImperiumId,
  normalizeGatilhoName,
  type GatilhoVinculo,
} from '../../supabase/functions/_shared/gatilhos';

const LIVE_HEADERS = ['TECNICO TITULAR', 'TITULAR', 'TITULAR EM GATILHOS'];
const LOGIN_HEADERS = ['LOGIN DO TITULAR', 'LOGIN TECNICO', 'LOGIN'];
const missing = (text: string) => !text || /^[-\u2013\u2014]+$/.test(text);
const headerKey = (text: string) => normalizeGatilhoName(text).replace(/^\((.*)\)$/, '$1');

export type GatilhoMappingRow = {
  linha: number;
  vinculo: GatilhoVinculo;
  pendencia: 'login_candidato' | 'sem_cidade' | 'sem_login' | null;
};

type MappingHeader = {
  id: number;
  titular: number;
  login: number;
  cidade: number;
  supervisor: number;
  candidato: boolean;
};

function unpackRow(cells: unknown[]) {
  const values = cells.map((value) => String(value ?? '').trim());
  if (values.slice(1).every((value) => !value) && values[0]?.includes('|'))
    return values[0].replace(/^\|/, '').replace(/\|$/, '').split('|').map((value) => value.trim());
  return values;
}

export function parseGatilhoMappings(input: unknown[][]) {
  const rows: GatilhoMappingRow[] = [];
  const errors: { linha: number; motivo: string }[] = [];
  const ids = new Set<string>();
  let header: MappingHeader | null = null;
  const foundHeader = input.some((raw) =>
    unpackRow(raw).some((value) => ['ID GATILHOS', 'ID IMPERIUM'].includes(headerKey(value))),
  );
  if (!foundHeader) return {
    rows, errors: [{ linha: 1, motivo: 'Cabe\u00e7alho com ID Gatilhos ou ID Imperium n\u00e3o encontrado.' }],
  };

  for (const [index, raw] of input.entries()) {
    const linha = index + 1;
    const values = unpackRow(raw);
    if (values.every((value) => !value || /^:?-{2,}:?$/.test(value))) continue;
    const labels = values.map(headerKey);
    const idColumn = labels.findIndex((value) => value === 'ID GATILHOS' || value === 'ID IMPERIUM');
    if (idColumn >= 0) {
      const candidato = labels.includes('LOGIN CANDIDATO');
      header = {
        id: idColumn,
        titular: labels.findIndex((value) => LIVE_HEADERS.includes(value) || (candidato && value === 'NOME NO CADASTRO CANDIDATO')),
        login: labels.findIndex((value) => LOGIN_HEADERS.includes(value) || value === 'LOGIN CANDIDATO'),
        cidade: labels.findIndex((value) => value === 'CIDADE' || value === 'CIDADE EM GATILHOS'),
        supervisor: labels.indexOf('SUPERVISOR'),
        candidato,
      };
      if (header.titular < 0 || header.login < 0 || header.cidade < 0) {
        errors.push({ linha, motivo: 'Cabe\u00e7alho sem titular, login ou cidade.' });
        header = null;
      }
      continue;
    }
    if (!header) continue;

    const id = values[header.id] ?? '';
    const titular = values[header.titular] ?? '';
    const cidade = gatilhoCidade(values[header.cidade] ?? '');
    const supervisor = values[header.supervisor] ?? '';
    if (!isImperiumId(id) || missing(titular) || titular.length > 200 || supervisor.length > 160) {
      errors.push({ linha, motivo: 'ID, titular ou supervisor inv\u00e1lido.' });
      continue;
    }
    if (ids.has(id)) {
      errors.push({ linha, motivo: 'ID repetido na planilha.' });
      continue;
    }
    ids.add(id);
    // Only read the column declared for the titular's login, never the auxiliary column.
    const rawLogin = (values[header.login] ?? '').toUpperCase();
    const parsedLogin = /^(?:\(([A-Z]{1,4}[0-9]{1,18})\)|([A-Z]{1,4}[0-9]{1,18}))$/.exec(rawLogin);
    const login = header.candidato ? null : parsedLogin?.[1] ?? parsedLogin?.[2] ?? null;
    rows.push({
      linha,
      vinculo: {
        id_externo: id, titular, login_tecnico: login, cidade,
        supervisor: missing(supervisor) ? null : supervisor,
      },
      pendencia: header.candidato ? 'login_candidato' : !cidade ? 'sem_cidade' : !login ? 'sem_login' : null,
    });
  }

  if (!rows.length && !errors.length) errors.push({ linha: 1, motivo: 'Nenhum v\u00ednculo encontrado.' });
  if (rows.length > 1000) errors.push({ linha: 1, motivo: 'O limite \u00e9 de 1.000 v\u00ednculos por arquivo.' });
  return { rows, errors };
}

export async function readGatilhoWorkbook(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024)
    throw new Error('Selecione um arquivo .xlsx de at\u00e9 5 MB.');
  const xlsx = await import('xlsx');
  const workbook = xlsx.read(await file.arrayBuffer(), { type: 'array', sheetRows: 5001 });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('O arquivo n\u00e3o tem uma planilha.');
  const rows = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '', blankrows: true });
  if (rows.length > 5000) throw new Error('O limite \u00e9 de 5.000 linhas por planilha.');
  return parseGatilhoMappings(rows);
}
