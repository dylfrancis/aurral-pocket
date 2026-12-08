import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { logout } from "@/lib/api/auth";
import { AppStorage, SecureStorage } from "@/lib/storage";

/**
 * Ends the session on the server, and with it any SSO provider session, which
 * left open would sign the user straight back in. The caller clears what pocket
 * keeps.
 */
export async function endServerSession(
  requestOidcLogout: (logoutUrl: string) => void,
) {
  // Read before the caller's cleanup deletes it. Ending the provider session
  // is `OidcLogoutWebView` work.
  const oidcLogoutUrl = await AppStorage.getOidcLogoutUrl();
  logout().catch(() => {});
  if (oidcLogoutUrl) requestOidcLogout(oidcLogoutUrl);
}

type SignOut = {
  everyAccount?: boolean;
  /** Lands on this account's sign-in screen, whatever else is signed in. */
  stay?: boolean;
};

/** Signs out. The next signed-in account opens, if there is one. */
export function useLogout() {
  const {
    clearAuth,
    clearOtherAuth,
    setRememberCredentials,
    setUseBiometrics,
    requestOidcLogout,
  } = useAuth();

  return useMutation<void, Error, SignOut | void>({
    mutationFn: () => endServerSession(requestOidcLogout),
    onSettled: async (_data, _error, options) => {
      if (options?.everyAccount) await clearOtherAuth();
      await setRememberCredentials(false);
      await setUseBiometrics(false);
      await SecureStorage.deleteCredentials();
      await clearAuth({ stay: options?.stay });
    },
  });
}
