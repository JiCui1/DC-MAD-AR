import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./client";
import type { Credentials, User } from "./types";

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
  const setMe = useSetMe();
  return useMutation({
    mutationFn: (c: Credentials) => api<User>("/auth/login", { method: "POST", body: c }),
    onSuccess: setMe,
  });
}

export function useSignup() {
  const setMe = useSetMe();
  return useMutation({
    mutationFn: (c: Credentials) => api<User>("/auth/signup", { method: "POST", body: c }),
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

export function useVerifyEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      api<User>("/auth/verify-email", { method: "POST", body: { token } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: meQueryKey }),
  });
}

export function useResendVerification() {
  return useMutation({
    mutationFn: () => api<void>("/auth/resend-verification", { method: "POST" }),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (email: string) =>
      api<void>("/auth/forgot-password", { method: "POST", body: { email } }),
  });
}

export function useResetPassword() {
  const setMe = useSetMe();
  return useMutation({
    mutationFn: (v: { token: string; password: string }) =>
      api<void>("/auth/reset-password", { method: "POST", body: v }),
    // The server revokes every session on reset.
    onSuccess: () => setMe(null),
  });
}
