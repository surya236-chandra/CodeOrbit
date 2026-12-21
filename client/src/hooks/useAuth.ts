import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setCookiesBlockedWarning } from '../app/store';
import { registerAuthClientHooks } from '../services/apiClient';
import { fetchMe, loginUser, logoutUser } from '../services/authApi';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function useAuth() {
  const queryClient = useQueryClient();
  const dispatch = useDispatch();

  useEffect(() => {
    registerAuthClientHooks({
      onCookiesBlocked: () => {
        dispatch(setCookiesBlockedWarning(true));
      },
      onAuthBroadcast: (event) => {
        if (event === 'LOGOUT') {
          queryClient.setQueryData(AUTH_QUERY_KEY, null);
          void queryClient.invalidateQueries({ queryKey: ['auth'] });
        } else {
          void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
        }
      }
    });
  }, [dispatch, queryClient]);

  const meQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchMe,
    retry: false,
    staleTime: 60_000
  });

  const loginMutation = useMutation({
    mutationFn: loginUser,
    onSuccess: (data) => {
      dispatch(setCookiesBlockedWarning(false));
      // Hydrate auth cache immediately so ProtectedRoute never races and bounces back to /login
      queryClient.setQueryData(AUTH_QUERY_KEY, {
        user: data.user,
        currentSessionId: ''
      });
      void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
    }
  });

  const logoutMutation = useMutation({
    mutationFn: (all: boolean) => logoutUser(all),
    onSuccess: () => {
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.removeQueries({ queryKey: ['auth', 'sessions'] });
    }
  });

  return {
    user: meQuery.data?.user ?? null,
    currentSessionId: meQuery.data?.currentSessionId ?? null,
    isLoading: meQuery.isLoading,
    isAuthenticated: Boolean(meQuery.data?.user),
    refetchMe: meQuery.refetch,
    loginMutation,
    logoutMutation
  };
}
