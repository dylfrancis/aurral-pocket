import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { login } from "@/lib/api/auth";
import { currentSession } from "@/lib/api/client";
import { authKeys } from "@/lib/query-keys";
import type { LoginRequest } from "@/lib/types/auth";

export function useLogin() {
  const {
    serverUrl,
    setAuth,
    rememberCredentials,
    useBiometrics,
    saveCredentials,
  } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (creds: LoginRequest) => {
      const session = currentSession();
      const data = await login(creds);
      // Left meanwhile, this sign-in would replace the account open now.
      if (currentSession() !== session) throw new Error("Cancelled.");
      return data;
    },
    onSuccess: async (data, creds) => {
      await setAuth(data.token, data.user, data.expiresAt);
      if (rememberCredentials || useBiometrics) {
        await saveCredentials(creds.username, creds.password);
      }
      queryClient.setQueryData(authKeys.me(serverUrl!), {
        user: data.user,
        expiresAt: data.expiresAt,
      });
    },
  });
}
