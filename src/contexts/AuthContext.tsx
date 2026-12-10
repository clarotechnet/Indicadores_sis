import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile, SolicitacaoAcesso, UserRole } from '@/types/database';

interface SignUpOptions {
  roleSolicitado?: UserRole;
  loginTecnico?: string;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  canResubmitTechnicianRequest: boolean;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>;
  signUp: (email: string, password: string, nome: string, options?: SignUpOptions) => Promise<{ error: AuthError | null }>;
  resubmitTechnicianRequest: (login: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const normalizeTechnicianLogin = (value?: string | null) => {
  const normalized = value?.trim().toUpperCase() ?? '';
  return normalized || null;
};

const isInvalidRefreshToken = (error: AuthError | null) =>
  Boolean(error && /invalid refresh token|refresh token not found/i.test(error.message));

const buildPendingProfile = (authUser: User, solicitacao?: SolicitacaoAcesso | null): Profile => ({
  id: authUser.id,
  nome: String(solicitacao?.nome ?? authUser.user_metadata?.nome ?? authUser.email?.split('@')[0] ?? 'Usuário'),
  email: String(solicitacao?.email ?? authUser.email ?? ''),
  status_aprovacao: solicitacao?.status === 'rejeitado' ? 'rejeitado' : 'pendente',
  cidade_permitida: null,
  role: solicitacao?.role_solicitado ?? 'user',
  login_tecnico: normalizeTechnicianLogin(solicitacao?.login_tecnico ?? authUser.user_metadata?.login_tecnico),
  created_at: solicitacao?.created_at ?? new Date().toISOString(),
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const profileRef = useRef<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [resubmissionAllowed, setResubmissionAllowed] = useState(false);
  const canResubmitTechnicianRequest = resubmissionAllowed && Boolean(user && user.id === profile?.id);

  const updateProfile = (nextProfile: Profile | null, canResubmit = false) => {
    profileRef.current = nextProfile;
    setProfile(nextProfile);
    setResubmissionAllowed(canResubmit);
  };

  const updateAccessRequestProfile = (authUser: User, request: SolicitacaoAcesso | null | undefined) => {
    const canResubmit = request === null || request?.status === 'rejeitado' || (
      request?.status === 'pendente'
      && (request.role_solicitado === 'user' || request.role_solicitado === 'tecnico')
      && !normalizeTechnicianLogin(request.login_tecnico)
    );
    updateProfile(buildPendingProfile(authUser, request), Boolean(authUser.email) && canResubmit);
  };

  const fetchProfile = async (userId: string): Promise<Profile | null | undefined> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Erro ao buscar perfil:', error);
      updateProfile(null);
      return undefined;
    }

    const profileData = (data as Profile | null) ?? null;
    updateProfile(profileData);
    return profileData;
  };

  const fetchAccessRequest = async (userId: string): Promise<SolicitacaoAcesso | null | undefined> => {
    const { data, error } = await supabase
      .from('solicitacoes_acesso')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Erro ao buscar solicitação de acesso:', error);
      return undefined;
    }

    return (data as SolicitacaoAcesso | null) ?? null;
  };

  const createMissingAccessRequest = async (authUser: User) => {
    const nome = String(authUser.user_metadata?.nome ?? authUser.email?.split('@')[0] ?? 'Usuário');
    const email = authUser.email ?? '';
    const roleSolicitado = (authUser.user_metadata?.role_solicitado as UserRole | undefined) ?? 'user';
    const loginTecnico = normalizeTechnicianLogin(authUser.user_metadata?.login_tecnico);

    if (roleSolicitado === 'tecnico' && !loginTecnico) {
      updateAccessRequestProfile(authUser, null);
      return;
    }

    const { error } = await supabase
      .from('solicitacoes_acesso')
      .upsert(
        {
          user_id: authUser.id,
          nome,
          email,
          role_solicitado: roleSolicitado,
          login_tecnico: loginTecnico,
          status: 'pendente',
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );

    if (error) {
      console.error('Erro ao criar solicitação de acesso:', error);
    }

    updateAccessRequestProfile(authUser, await fetchAccessRequest(authUser.id));
  };

  const ensureProfile = async (authUser: User) => {
    setProfileLoading(true);
    try {
      const existingProfile = await fetchProfile(authUser.id);
      if (existingProfile === null) {
        const solicitacao = await fetchAccessRequest(authUser.id);
        if (solicitacao === null) await createMissingAccessRequest(authUser);
        else updateAccessRequestProfile(authUser, solicitacao);
      }
    } finally {
      setProfileLoading(false);
    }
  };

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id);
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, currentSession) => {
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user) {
          const currentProfile = profileRef.current;
          if (currentProfile?.id !== currentSession.user.id || currentProfile.status_aprovacao !== 'aprovado') {
            setProfileLoading(true);
            setTimeout(() => {
              void ensureProfile(currentSession.user);
            }, 0);
          }
        } else {
          updateProfile(null);
        }

        setLoading(false);
      }
    );

    supabase.auth.getSession().then(async ({ data: { session: currentSession }, error }) => {
      if (isInvalidRefreshToken(error)) {
        await supabase.auth.signOut({ scope: 'local' });
        setSession(null);
        setUser(null);
        updateProfile(null);
        setLoading(false);
        return;
      }

      setSession(currentSession);
      setUser(currentSession?.user ?? null);

      if (currentSession?.user) {
        await ensureProfile(currentSession.user);
      }

      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  };

  const signUp = async (email: string, password: string, nome: string, options?: SignUpOptions) => {
    const roleSolicitado = options?.roleSolicitado ?? 'user';
    const loginTecnico = normalizeTechnicianLogin(options?.loginTecnico);

    if (roleSolicitado === 'tecnico' && !loginTecnico) {
      return { error: new AuthError('Informe o login do técnico para vincular seus dados.', 400) };
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { nome, role_solicitado: roleSolicitado, login_tecnico: loginTecnico },
        emailRedirectTo: window.location.origin,
      },
    });

    if (!error && data.user) {
      // Insert into solicitacoes_acesso (staging table)
      await supabase.from('solicitacoes_acesso').upsert(
        {
          user_id: data.user.id,
          nome,
          email,
          role_solicitado: roleSolicitado,
          login_tecnico: loginTecnico,
          status: 'pendente',
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );
    }

    return { error };
  };

  const resubmitTechnicianRequest = async (login: string) => {
    const normalizedLogin = normalizeTechnicianLogin(login);
    if (!normalizedLogin || normalizedLogin.length > 100 || /\s/.test(normalizedLogin)) {
      return { error: 'Informe um login técnico válido.' };
    }
    if (!user || !canResubmitTechnicianRequest) {
      return { error: 'Esta conta não pode reenviar a solicitação.' };
    }

    const { data, error } = await supabase.rpc('reenviar_solicitacao_tecnico', { p_login_tecnico: normalizedLogin });
    if (error || data !== true) {
      if (error?.code === 'PGRST202') return { error: 'O reenvio ainda não está disponível.' };
      if (error?.code === '55000') return { error: 'Já existe uma solicitação que não pode ser reenviada.' };
      return { error: 'Não foi possível reenviar a solicitação.' };
    }

    await ensureProfile(user);
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    updateProfile(null);
  };

  return (
    <AuthContext.Provider value={{
      user, session, profile, loading, profileLoading, signIn, signUp, signOut, refreshProfile,
      canResubmitTechnicianRequest, resubmitTechnicianRequest,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
