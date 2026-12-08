import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { endServerSession } from "@/hooks/auth/use-logout";

/**
 * Signs out, then forgets the account: its downloads, server, saved sign-in,
 * custom headers, queue and unsent plays.
 */
export function useRemoveAccount() {
  const { removeAccount, requestOidcLogout } = useAuth();

  return useMutation({
    mutationFn: () => endServerSession(requestOidcLogout),
    onSettled: () => removeAccount(),
  });
}
