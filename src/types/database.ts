import type { SchedulePerson } from '../../supabase/functions/_shared/escalas';
import type { GatilhoVinculoCadastrado } from '../../supabase/functions/_shared/gatilhos';

export type EscalaTecnico = SchedulePerson & { id: number; mes: string };
export type EscalaCompetencia = { mes: string; revisao: number; atualizado_em: string; atualizado_por: string | null; conteudo_hash: string };
type GatilhoVinculoRegistro = GatilhoVinculoCadastrado & { atualizado_em: string };

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type StatusAprovacao = 'pendente' | 'aprovado' | 'rejeitado';
export type UserRole = 'admin' | 'user' | 'tecnico';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  user: 'Padrão',
  tecnico: 'Técnico',
};

export type Profile = {
  id: string;
  nome: string;
  email: string;
  status_aprovacao: StatusAprovacao;
  cidade_permitida: string | null;
  role: UserRole;
  login_tecnico: string | null;
  created_at: string;
};

export type DadoTecnico = {
  login: string;
  nome: string;
  cidade: string;
  supervisor: string;
  ativo: boolean;
  frente?: string | null;
};

export type Supervisor = {
  id: number;
  nome: string;
  cidade: string;
  nome_normalizado: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
};

export type IndicadorTecnico = {
  id: string;
  data_referencia: string;
  login: string;
  tecnico: string;
  supervisor: string;
  cidade: string;
  nr35: number | null;
  tnps: number | null;
  inspecao_e: number | null;
  revisita: number | null;
  os_dig: number | null;
  geo: number | null;
  ura: number | null;
  tec1: number | null;
  bds: number | null;
  created_at: string;
  updated_at: string;
};

export type HorarioPrimeiroCliente = {
  id: string;
  data_referencia: string;
  login: string;
  tecnico: string;
  supervisor: string;
  cidade: string;
  horario_primeiro_cliente: string;
  classificacao_horario: 'ideal' | 'ruim';
  created_at: string;
  updated_at: string;
};

export type HorarioEntradaTecnico = {
  id: number;
  data: string;
  login_tecnico: string;
  hora_entrada: string;
  cidade: string;
  created_at: string;
};

export type KmTecnica = {
  id: string;
  login_tecnico: string;
  recurso: string;
  data: string;
  trecho: string;
  endereco_destino: string;
  distancia_km: number;
  frente: string;
  cidade: string;
  coord_origem_x: number | null;
  coord_origem_y: number | null;
  coord_destino_x: number | null;
  coord_destino_y: number | null;
  created_at: string;

};

export type IndicadorKey = 'nr35' | 'tnps' | 'inspecao_e' | 'revisita' | 'os_dig' | 'geo' | 'ura' | 'tec1' | 'bds';

export const INDICADOR_LABELS: Record<IndicadorKey, string> = {
  nr35: 'NR35',
  tnps: 'TNPS',
  inspecao_e: 'INSPEÇÃO E.',
  revisita: 'REVISITA',
  os_dig: 'OS_DIG',
  geo: 'GEO',
  ura: 'URA',
  tec1: 'TEC1',
  bds: 'BDS',
};

// Metas de cada indicador (em %)
export const INDICADOR_METAS: Record<IndicadorKey, { valor: number; tipo: 'maior' | 'menor' }> = {
  nr35: { valor: 90, tipo: 'maior' },
  tnps: { valor: 80, tipo: 'maior' },
  inspecao_e: { valor: 80, tipo: 'maior' },
  revisita: { valor: 7, tipo: 'menor' },  // quanto menor melhor
  os_dig: { valor: 95, tipo: 'maior' },
  geo: { valor: 90, tipo: 'maior' },
  ura: { valor: 95, tipo: 'maior' },
  tec1: { valor: 95, tipo: 'maior' },
  bds: { valor: 90, tipo: 'maior' },
};

// Helper: verifica se um valor atinge a meta
export const atingeMeta = (key: IndicadorKey, valor: number): boolean => {
  const meta = INDICADOR_METAS[key];
  return meta.tipo === 'maior' ? valor >= meta.valor : valor <= meta.valor;
};

// Indicadores onde menor é melhor (inverte rankings)
export const INDICADOR_INVERTIDO: Record<IndicadorKey, boolean> = {
  nr35: false,
  tnps: false,
  inspecao_e: false,
  revisita: true,
  os_dig: false,
  geo: false,
  ura: false,
  tec1: false,
  bds: false,
};

export type SolicitacaoAcesso = {
  id: string;
  user_id: string;
  nome: string;
  email: string;
  role_solicitado: UserRole;
  login_tecnico: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado';
  created_at: string;
};

export type NotificacaoTipo = 'importacao' | 'cadastro_pendente' | 'sistema';
export type NotificacaoDestino = 'admin' | 'user' | 'all';

export type Notificacao = {
  id: string;
  tipo: NotificacaoTipo;
  titulo: string;
  mensagem: string;
  cidade: string | null;
  origem: string | null;
  actor_id: string | null;
  actor_nome: string | null;
  target_role: NotificacaoDestino;
  target_user_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export const CIDADES = ['NATAL/PARNAMIRIM', 'FORTALEZA', 'MOSSORÓ', 'RECIFE'] as const;
export type Cidade = typeof CIDADES[number];

export type TransporteTecnico = {
  id: string;
  login: string;
  nome: string;
  transporte: string;
};

export type ExcessoMiscelanea = {
  id: string;
  data_execucao: string;
  numero_wo: string;
  contrato: string;
  os: string;
  servico: string;
  qtde: number;
  grupo: string;
  codigo: string;
  equipamento: string;
  tecnico: string;
  controlador: string;
  tipo_servico: string;
  cidade: string;
  created_at: string;
};

export type ComissaoTecnico = {
  id: string;
  id_instalador: number;
  tecnico: string;
  login: string;
  cidade: Cidade;
  ativo: boolean;
  created_at: string;
  updated_at: string;
};

export type ComissaoServico = {
  id: string;
  id_comissionamento: number;
  produto: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
};

export type ComissaoPeriodo = {
  id: string;
  competencia: string;
  data_inicio: string;
  data_fim: string;
  cidade: string;
  consultado_por: string | null;
  created_at: string;
  updated_at: string;
};

export type ComissaoPeriodoTecnico = {
  id: string;
  periodo_id: string;
  id_instalador: number;
  tecnico_api: string;
  tecnico: string;
  login: string | null;
  qtd_produtos: number;
  qtd_contrato: number;
  qtd_os: number;
  total_valor: number;
  total_valor_instalador: number;
  total_valor_auxiliar: number;
};

export type ComissaoPeriodoDetalhe = {
  id: string;
  periodo_id: string;
  id_instalador: number;
  tecnico_api: string;
  tecnico: string;
  login: string | null;
  id_comissionamento: number;
  produto_api: string;
  produto: string;
  qtd_contrato: number;
  qtd_os: number;
  valor: number;
  valor_instalador: number;
  valor_auxiliar: number;
};

export type Database = {
  public: {
    Tables: {
      gatilhos_indicadores_vinculos: {
        Row: GatilhoVinculoRegistro;
        Insert: Pick<GatilhoVinculoRegistro, 'id_externo' | 'titular'> & Partial<GatilhoVinculoRegistro>;
        Update: Partial<GatilhoVinculoRegistro>;
        Relationships: [];
      };
      escalas_tecnicos: {
        Row: EscalaTecnico;
        Insert: Omit<EscalaTecnico, 'id'>;
        Update: Partial<Omit<EscalaTecnico, 'id'>>;
        Relationships: [];
      };
      escalas_competencias: {
        Row: EscalaCompetencia;
        Insert: Partial<EscalaCompetencia> & { mes: string; conteudo_hash: string };
        Update: Partial<EscalaCompetencia>;
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: Partial<Profile> & { id: string; nome: string; email: string; status_aprovacao: StatusAprovacao; role: UserRole };
        Update: Partial<Profile>;
        Relationships: [];
      };
      dados_tecnicos: {
        Row: DadoTecnico;
        Insert: Partial<DadoTecnico> & { login: string; nome: string; cidade: string; supervisor: string };
        Update: Partial<DadoTecnico>;
        Relationships: [];
      };
      supervisores: {
        Row: Supervisor;
        Insert: Partial<Pick<Supervisor, 'id' | 'ativo' | 'created_at' | 'updated_at'>> & { nome: string; cidade: string };
        Update: Partial<Omit<Supervisor, 'id' | 'nome_normalizado' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      indicadores_tecnicos: {
        Row: IndicadorTecnico;
        Insert: Partial<IndicadorTecnico> & { data_referencia: string; login: string; tecnico: string; supervisor: string; cidade: string };
        Update: Partial<IndicadorTecnico>;
        Relationships: [];
      };
      horario_primeiro_cliente: {
        Row: HorarioPrimeiroCliente;
        Insert: Partial<HorarioPrimeiroCliente> & { data_referencia: string; login: string; tecnico: string; supervisor: string; cidade: string; horario_primeiro_cliente: string; classificacao_horario: 'ideal' | 'ruim' };
        Update: Partial<HorarioPrimeiroCliente>;
        Relationships: [];
      };
      horario_entrada_tecnico: {
        Row: HorarioEntradaTecnico;
        Insert: Omit<HorarioEntradaTecnico, 'id' | 'created_at'>;
        Update: Partial<Omit<HorarioEntradaTecnico, 'id' | 'created_at'>>;
        Relationships: [];
      };
      solicitacoes_acesso: {
        Row: SolicitacaoAcesso;
        Insert: Partial<SolicitacaoAcesso> & { user_id: string; nome: string; email: string };
        Update: Partial<SolicitacaoAcesso>;
        Relationships: [];
      };
      notificacoes: {
        Row: Notificacao;
        Insert: Partial<Notificacao> & { tipo: NotificacaoTipo; titulo: string; mensagem: string };
        Update: Partial<Notificacao>;
        Relationships: [];
      };
      km_tecnica: {
        Row: KmTecnica;
        Insert: Omit<KmTecnica, 'id' | 'created_at'>;
        Update: Partial<Omit<KmTecnica, 'id' | 'created_at'>>;
        Relationships: [];
      };
      transporte_tecnico: {
        Row: TransporteTecnico;
        Insert: Omit<TransporteTecnico, 'id'>;
        Update: Partial<Omit<TransporteTecnico, 'id'>>;
        Relationships: [];
      };
      excesso_miscelaneas: {
        Row: ExcessoMiscelanea;
        Insert: Omit<ExcessoMiscelanea, 'id' | 'created_at'>;
        Update: Partial<Omit<ExcessoMiscelanea, 'id' | 'created_at'>>;
        Relationships: [];
      };
      comissao_tecnicos: {
        Row: ComissaoTecnico;
        Insert: Partial<Pick<ComissaoTecnico, 'id' | 'cidade' | 'ativo' | 'created_at' | 'updated_at'>> & {
          id_instalador: number;
          tecnico: string;
          login: string;
        };
        Update: Partial<Omit<ComissaoTecnico, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      comissao_servicos: {
        Row: ComissaoServico;
        Insert: Partial<Pick<ComissaoServico, 'id' | 'ativo' | 'created_at' | 'updated_at'>> & {
          id_comissionamento: number;
          produto: string;
        };
        Update: Partial<Omit<ComissaoServico, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      comissao_periodos: {
        Row: ComissaoPeriodo;
        Insert: Partial<Pick<ComissaoPeriodo, 'id' | 'consultado_por' | 'created_at' | 'updated_at'>> & {
          competencia: string;
          data_inicio: string;
          data_fim: string;
          cidade: string;
        };
        Update: Partial<Omit<ComissaoPeriodo, 'id' | 'created_at'>>;
        Relationships: [];
      };
      comissao_periodo_tecnicos: {
        Row: ComissaoPeriodoTecnico;
        Insert: Omit<ComissaoPeriodoTecnico, 'id'> & { id?: string };
        Update: Partial<Omit<ComissaoPeriodoTecnico, 'id'>>;
        Relationships: [];
      };
      comissao_periodo_detalhes: {
        Row: ComissaoPeriodoDetalhe;
        Insert: Omit<ComissaoPeriodoDetalhe, 'id'> & { id?: string };
        Update: Partial<Omit<ComissaoPeriodoDetalhe, 'id'>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      reenviar_solicitacao_tecnico: {
        Args: { p_login_tecnico: string };
        Returns: boolean;
      };
      import_indicadores_gatilhos_vinculos: {
        Args: { p_rows: Json };
        Returns: { salvos: number; cadastros_localizados: number; pendentes: number; preservados: number };
      };
      read_indicadores_schedules: {
        Args: { p_month: string };
        Returns: Json;
      };
      save_indicadores_schedules: {
        Args: { p_month: string; p_people: Json; p_hash: string; p_actor: string; p_expected_revision: number };
        Returns: boolean;
      };
      salvar_comissao_mensal: {
        Args: {
          p_cidade: string;
          p_data_inicio: string;
          p_data_fim: string;
          p_resumo: Json;
          p_detalhado: Json;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
