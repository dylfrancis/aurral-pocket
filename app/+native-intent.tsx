import { receiveLink, receiveShare } from "@/lib/link-inbox";
import { isOidcAppRedirectUrl } from "@/lib/oidc";
import { isShareIntoUrl, isStreamingLinkUrl } from "@/lib/streaming-links";
import { isDiscordRedirectUrl } from "@/modules/discord";
import LinkSettings from "@/modules/link-settings";

/**
 * On Android the auth browser returns from SSO through a deep link, which the
 * router would otherwise open as an unmatched `/sso` screen. `expo-web-browser`
 * reads the same link for the sign-in. Discord's SDK reads its own.
 *
 * A streaming link, or a share, stays on the page that was open: the link
 * sheet opens it there, or after sign-in. On Android it's then taken off the
 * intent that opened Pocket, which React Native reads again each time the
 * app's screens start.
 */
export function redirectSystemPath({ path }: { path: string }) {
  if (isOidcAppRedirectUrl(path) || isDiscordRedirectUrl(path)) return null;
  if (isShareIntoUrl(path)) {
    receiveShare();
    LinkSettings?.consumeLaunchLink(path);
    return null;
  }
  if (isStreamingLinkUrl(path)) {
    receiveLink(path);
    LinkSettings?.consumeLaunchLink(path);
    return null;
  }
  return path;
}
