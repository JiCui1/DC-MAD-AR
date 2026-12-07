import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./client";
import type { User } from "./types";

export const meQueryKey = ["me"] as const;

/** The logged-in user, or null when logged out. */
export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: async ({ signal }) => {
      try {
        return await api<User>("/auth/me", { signal });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

function useSetMe() {
  const qc = useQueryClient();
  return (user: User | null) => {
    if (user === null) {
      // Drop every cached query so the next user never sees stale data.
      qc.clear();
    }
    qc.setQueryData(meQueryKey, user);
  };
}

export function useLogin() {
  return useMutation({
    mutationFn: (v: { email: string; remember: boolean; turnstileResponse: string }) =>
      api<void>("/auth/magic-link", {
        method: "POST",
        body: {
          email: v.email,
          remember: v.remember,
          "cf-turnstile-response": v.turnstileResponse,
        },
      }),
  });
}

export function useConsumeMagicLink() {
  const setMe = useSetMe();
  return useMutation({
    mutationFn: (v: { token: string; remember: boolean }) =>
      api<User>("/auth/magic-link/consume", { method: "POST", body: v }),
    onSuccess: setMe,
  });
}

export function useLogout() {
  const setMe = useSetMe();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => setMe(null),
  });
}
