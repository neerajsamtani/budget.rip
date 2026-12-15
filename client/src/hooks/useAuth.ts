import { useQuery, UseQueryResult } from '@tanstack/react-query';
import type { components } from '../types/api.generated';
import axiosInstance from '../utils/axiosInstance';

export type User = components['schemas']['UserResponse.UserOut'];

export const authQueryKeys = {
  currentUser: ['currentUser'] as const,
};

export function useCurrentUser(): UseQueryResult<User | null> {
  return useQuery({
    queryKey: authQueryKeys.currentUser,
    queryFn: async () => {
      try {
        const response = await axiosInstance.get<components['schemas']['UserResponse']>('api/auth/me');
        return response.data.data;
      } catch (error) {
        // If 401, user is not authenticated - this is not an error
        if ((error as { response?: { status?: number } }).response?.status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false, // Don't retry on 401
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}
