export const state = {
  userValid: true,
  profile: { role: 'admin', status_aprovacao: 'aprovado' },
  revision: 1,
  technicians: [{ login: 'Z123', nome: 'PESSOA A', cidade: 'NATAL/PARNAMIRIM', ativo: true }],
  directoryCount: 1,
  schedules: [{ city: 'natal', sector: 'vt', schedule_month: '2026-12-01', source_sheet: 'Dezembro - 5x2', payload: { dates: ['2026-12-01'], people: [{ name: 'Pessoa A', login: 'Z123', assignments: { '2026-12-01': 'M. 1' } }] } }],
  sourceCount: 1,
  rpcCalls: [] as unknown[],
  rpcError: null as { code: string } | null,
  tables: [] as string[],
};

type Single<Table> = Table extends 'profiles' ? typeof state.profile : { revisao: number };
type Rows<Table> = Table extends 'schedule_uploads' ? typeof state.schedules : typeof state.technicians;

class Query<Table extends string> {
  constructor(private table: Table) { state.tables.push(table); }
  select(_columns?: string, _options?: unknown) { return this; }
  eq(_column: string, _value: unknown) { return this; }
  order(_column: string) { return this; }
  maybeSingle() {
    return Promise.resolve({ data: (this.table === 'profiles' ? state.profile : { revisao: state.revision }) as Single<Table>, error: null });
  }
  then<T>(resolve: (value: { data: Rows<Table>; error: null; count: number }) => T) {
    return Promise.resolve({
      data: (this.table === 'schedule_uploads' ? state.schedules : state.technicians) as Rows<Table>,
      error: null, count: this.table === 'schedule_uploads' ? state.sourceCount : state.directoryCount,
    }).then(resolve);
  }
}

export const createClient = (_url: string, _key: string, _options?: unknown) => ({
  auth: { getUser: (_token: string) => Promise.resolve({ data: { user: state.userValid ? { id: '00000000-0000-0000-0000-000000000001' } : null }, error: state.userValid ? null : { message: 'Invalid session' } }) },
  from: <Table extends string>(table: Table) => new Query(table),
  rpc: (_name: string, args: unknown) => { state.rpcCalls.push(args); return Promise.resolve({ data: true, error: state.rpcError }); },
});
