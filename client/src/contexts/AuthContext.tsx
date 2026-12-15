import React, { createContext, useContext, ReactNode, useCallback, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, User, authQueryKeys } from '../hooks/useAuth';
import { useLogin as useLoginMutation, useLogout as useLogoutMutation } from '../hooks/useApi';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (_email: string, _password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: user, isLoading, isFetched } = useCurrentUser();
  // mutateAsync is stable, unlike the mutation result, so these callbacks (and the context value) are too
  const { mutateAsync: loginAsync } = useLoginMutation();
  const { mutateAsync: logoutAsync } = useLogoutMutation();

  const login = useCallback(async (email: string, password: string) => {
    await loginAsync({ email, password });
    // Invalidate all queries to ensure fresh data for the new session
    await queryClient.invalidateQueries();
  }, [loginAsync, queryClient]);

  const logout = useCallback(async () => {
    await logoutAsync();
    // Clear user data - ProtectedRoute will handle redirect
    // We don't clear other queries here to avoid refetch issues;
    // they'll be invalidated on next login anyway
    queryClient.setQueryData(authQueryKeys.currentUser, null);
  }, [logoutAsync, queryClient]);

  const value = useMemo<AuthContextType>(() => ({
    user: user ?? null,
    isLoading: isLoading || !isFetched,
    isAuthenticated: !!user,
    login,
    logout,
  }), [user, isLoading, isFetched, login, logout]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
