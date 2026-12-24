import { QueryClient } from '@tanstack/react-query';
import { ApiError, NetworkError } from '@/api/errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // The client already waits for a sleeping server; retry only transient server faults.
      retry: (count, e) => count < 1 && !(e instanceof NetworkError) && !(e instanceof ApiError && e.status < 500),
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
});
