import React, { createContext, useContext, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { CIDADES, type Cidade } from '@/types/database';

interface CityContextType {
  selectedCity: Cidade | null;
  setSelectedCity: (city: Cidade | null) => void;
  fixedCity: Cidade | null;
  resolvingCity: boolean;
}

const CityContext = createContext<CityContextType | undefined>(undefined);

const getStoredCity = (): Cidade | null => {
  try {
    const stored = localStorage.getItem('technet_selected_city');
    if (stored && (CIDADES as readonly string[]).includes(stored)) {
      return stored as Cidade;
    }
  } catch {
    return null;
  }
  return null;
};

async function findTechnicianCity(login: string, signal: AbortSignal): Promise<Cidade | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 8_000);
  try {
    const query = supabase.from('dados_tecnicos').select('cidade').eq('ativo', true);
    const match = /^[A-Z0-9]+$/.test(login) ? query.ilike('login', login) : query.eq('login', login);
    const { data, error } = await match.abortSignal(controller.signal);
    if (error) throw new Error('N\u00e3o foi poss\u00edvel localizar a cidade do t\u00e9cnico.');
    const cities = CIDADES.filter((city) => data?.some((row) => row.cidade === city));
    return cities.length === 1 ? cities[0] : null;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

export const CityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, loading, profileLoading } = useAuth();
  const [storedCity, setStoredCity] = useState<Cidade | null>(getStoredCity);
  const technician = !loading && !profileLoading && profile?.id === user?.id
    && profile?.role === 'tecnico' && profile.status_aprovacao === 'aprovado' ? profile : null;
  const login = technician?.login_tecnico?.trim().toUpperCase() ?? '';
  const explicitCity = CIDADES.find((city) => city === technician?.cidade_permitida?.trim().toUpperCase()) ?? null;
  const shouldResolve = Boolean(login && !explicitCity);
  const directoryCity = useQuery({
    queryKey: ['technician-city', technician?.id, login],
    queryFn: ({ signal }) => findTechnicianCity(login, signal),
    enabled: shouldResolve,
    staleTime: Infinity,
    gcTime: 0,
    networkMode: 'always',
    retry: false,
  });
  const resolvingCity = shouldResolve && directoryCity.isPending;
  const fixedCity = explicitCity ?? (shouldResolve ? directoryCity.data ?? null : null);
  const selectedCity = resolvingCity ? null : fixedCity ?? storedCity;

  const setSelectedCity = (city: Cidade | null) => {
    if (fixedCity || resolvingCity) return;
    setStoredCity(city);
    try {
      if (city) {
        localStorage.setItem('technet_selected_city', city);
      } else {
        localStorage.removeItem('technet_selected_city');
      }
    } catch {
      // Ignore localStorage errors when storage is unavailable.
    }
  };

  return (
    <CityContext.Provider value={{ selectedCity, setSelectedCity, fixedCity, resolvingCity }}>
      {children}
    </CityContext.Provider>
  );
};

export const useCity = () => {
  const context = useContext(CityContext);
  if (!context) throw new Error('useCity must be used within CityProvider');
  return context;
};
