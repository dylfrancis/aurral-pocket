import { isOidcAppRedirectUrl } from "@/lib/oidc";
import { isDiscordRedirectUrl } from "@/modules/discord";

/**
 * On Android the auth browser returns from SSO through a deep link, which the
 * router would otherwise open as an unmatched `/sso` screen. `expo-web-browser`
 * reads the same link for the sign-in. Discord's SDK reads its own.
 */
export function redirectSystemPath({ path }: { path: string }) {
  return isOidcAppRedirectUrl(path) || isDiscordRedirectUrl(path) ? null : path;
}
