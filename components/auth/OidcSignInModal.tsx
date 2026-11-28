import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { WebView } from "react-native-webview";
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewNavigation,
} from "react-native-webview/lib/WebViewTypes";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { exchangeOidcCode } from "@/lib/api/auth";
import {
  ApiError,
  customHeadersFor,
  isAccountSuspendedMessage,
} from "@/lib/api/client";
import {
  OIDC_APP_REDIRECT,
  buildOidcAppLoginUrl,
  gatewayCallbackUrl,
  isOidcAppRedirectUrl,
  parseOidcSession,
  readOidcCompletion,
} from "@/lib/oidc";
import { createPkcePair, type PkcePair } from "@/lib/pkce";
import { useGatewayUrl } from "@/lib/tailscale";
import type { OidcSession } from "@/lib/types/auth";
import { useColors } from "@/hooks/use-colors";

type Props = {
  visible: boolean;
  serverUrl: string;
  onClose: () => void;
  onSession: (session: OidcSession) => void;
  /** The provider signed the user in, and Aurral refused the account. */
  onAccountSuspended: () => void;
};

/**
 * Runs the Aurral OIDC flow and reports the session back: in the system auth
 * browser, where a provider's passkeys work, or in a WebView for a server
 * behind a proxy that wants custom headers or reached over the app's own
 * Tailscale node. `lib/oidc.ts` has the flow.
 */
export function OidcSignInModal(props: Props) {
  // The app can't steer the auth browser's redirects: only the WebView can send
  // the provider's redirect back to Aurral through the Tailscale gateway.
  const gateway = useGatewayUrl(props.serverUrl);
  if (gateway) {
    return <OidcWebViewSignIn {...props} serverUrl={gateway} throughGateway />;
  }
  // The auth browser sends a proxy's headers on no request, so the provider's
  // redirect back to the server would be refused.
  const needsHeaders =
    Object.keys(customHeadersFor(props.serverUrl)).length > 0;
  return needsHeaders ? (
    <OidcWebViewSignIn {...props} />
  ) : (
    <OidcBrowserSignIn {...props} />
  );
}

type BrowserOutcome =
  | { kind: "cancel" }
  | { kind: "session"; session: OidcSession }
  | { kind: "error"; message: string };

async function signInThroughBrowser(
  serverUrl: string,
): Promise<BrowserOutcome> {
  const { verifier, challenge } = await createPkcePair();
  // Ephemeral, so iOS asks no "wants to use … to sign in" question and keeps
  // no provider session behind for sign-out to end.
  const result = await WebBrowser.openAuthSessionAsync(
    buildOidcAppLoginUrl(serverUrl, challenge),
    OIDC_APP_REDIRECT,
    { preferEphemeralSession: true },
  );
  if (result.type !== "success") return { kind: "cancel" };

  const completion = readOidcCompletion(result.url);
  if (!completion) {
    return {
      kind: "error",
      message: "The server did not return a sign-in code.",
    };
  }
  if (completion.kind === "error") return completion;

  try {
    const session = parseOidcSession(
      await exchangeOidcCode(completion.code, verifier),
    );
    return session
      ? { kind: "session", session }
      : { kind: "error", message: "Sign-in could not be completed." };
  } catch (error) {
    return {
      kind: "error",
      message:
        error instanceof ApiError
          ? error.message
          : "Sign-in could not be completed.",
    };
  }
}

function OidcBrowserSignIn({ visible, ...rest }: Props) {
  // Mounted only while asked for, so each request opens one auth session.
  return visible ? <OidcBrowserSession {...rest} /> : null;
}

function OidcBrowserSession({
  serverUrl,
  onClose,
  onSession,
  onAccountSuspended,
}: Omit<Props, "visible">) {
  const [attempt, setAttempt] = useState(0);

  // An alert, not a screen: UIKit won't present a modal while the auth sheet
  // is still animating away, and the alert has a window of its own.
  const report = useEffectEvent((outcome: BrowserOutcome) => {
    if (outcome.kind === "cancel") {
      onClose();
      return;
    }
    if (outcome.kind === "session") {
      onSession(outcome.session);
      return;
    }
    const suspended = isAccountSuspendedMessage(outcome.message);
    if (suspended) onAccountSuspended();
    Alert.alert(
      "Couldn't Sign In",
      outcome.message,
      // Trying again would land on the same refusal.
      suspended
        ? [{ text: "OK", onPress: onClose }]
        : [
            { text: "Cancel", style: "cancel", onPress: onClose },
            { text: "Try Again", onPress: () => setAttempt((n) => n + 1) },
          ],
      { cancelable: true, onDismiss: onClose },
    );
  });

  useEffect(() => {
    let active = true;
    signInThroughBrowser(serverUrl).then(
      (outcome) => {
        if (active) report(outcome);
      },
      () => {
        if (active) {
          report({
            kind: "error",
            message: "Unable to open the sign-in page.",
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [serverUrl, attempt]);

  return null;
}

/**
 * The WebView runs the auth browser's flow too: Aurral sends the code to
 * `aurralpocket://sso`, a page no WebView can load, and the app trades it with
 * the PKCE verifier. Aurral's own completion page never loads. Android can't
 * block a server-side redirect, so that page would spend the code first and
 * install the web app's service worker in the WebView.
 *
 * Its cookie store is deliberately persistent, so the provider can remember the
 * user. An OIDC user has no stored password for pocket to replay, so without a
 * provider session every expiry would mean typing provider credentials again.
 * `OidcLogoutWebView` ends that provider session at sign-out.
 */
type WebViewProps = Props & {
  /** serverUrl is the Tailscale gateway standing in for the server. */
  throughGateway?: boolean;
};

// The app's own scheme is allowed through so the redirect reaches
// `onShouldStartLoadWithRequest`; the WebView hands any other to the system.
const ORIGIN_WHITELIST = ["http://*", "https://*", "aurralpocket://*"];

function OidcWebViewSignIn({
  visible,
  serverUrl,
  throughGateway = false,
  onClose,
  onSession,
  onAccountSuspended,
}: WebViewProps) {
  const [attempt, setAttempt] = useState(0);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      {/* Mounted only while open, so a cancelled sign-in leaves nothing
          half-built. Provider cookies outlive the view by design. Each
          attempt is a fresh transaction, with a new verifier. */}
      {visible ? (
        <OidcSignInFlow
          key={attempt}
          serverUrl={serverUrl}
          throughGateway={throughGateway}
          onClose={onClose}
          onSession={onSession}
          onAccountSuspended={onAccountSuspended}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      ) : null}
    </Modal>
  );
}

function OidcSignInFlow({
  serverUrl,
  throughGateway,
  onClose,
  onSession,
  onAccountSuspended,
  onRetry,
}: Omit<WebViewProps, "visible"> & { onRetry: () => void }) {
  const colors = useColors();
  const [pkce, setPkce] = useState<PkcePair | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadedUri, setReloadedUri] = useState<string | null>(null);
  // The platform can report the redirect to the app more than once: as a load
  // request, a navigation and a failed load.
  const finished = useRef(false);

  useEffect(() => {
    let active = true;
    createPkcePair().then(
      (pair) => {
        if (active) setPkce(pair);
      },
      () => {
        if (active) setError("Unable to open the sign-in page.");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const uri = pkce
    ? (reloadedUri ?? buildOidcAppLoginUrl(serverUrl, pkce.challenge))
    : null;
  const source = useMemo(() => {
    if (!uri) return null;
    const headers = customHeadersFor(uri);
    return Object.keys(headers).length > 0 ? { uri, headers } : { uri };
  }, [uri]);

  const fail = useCallback(
    (message: string) => {
      setError(message);
      if (isAccountSuspendedMessage(message)) onAccountSuspended();
    },
    [onAccountSuspended],
  );

  /**
   * Takes the code out of Aurral's redirect to the app and trades it. Returns
   * true for that redirect, so the caller can stop the WebView following it.
   */
  const finish = useCallback(
    (url: string): boolean => {
      if (!isOidcAppRedirectUrl(url)) return false;
      if (finished.current || !pkce) return true;
      finished.current = true;

      const completion = readOidcCompletion(url);
      if (!completion) {
        setError("The server did not return a sign-in code.");
        return true;
      }
      if (completion.kind === "error") {
        fail(completion.message);
        return true;
      }
      setExchanging(true);
      exchangeOidcCode(completion.code, pkce.verifier).then(
        (value) => {
          const session = parseOidcSession(value);
          if (session) onSession(session);
          else setError("Sign-in could not be completed.");
        },
        (exchangeError: unknown) =>
          fail(
            exchangeError instanceof ApiError
              ? exchangeError.message
              : "Sign-in could not be completed.",
          ),
      );
      return true;
    },
    [pkce, fail, onSession],
  );

  /**
   * Source headers go with that one load only, and a proxy that sets no cookie
   * (Cloudflare Access in strict mode) refuses a request without them, such as
   * the provider's redirect back to the server. Returns true when it cancelled
   * a navigation to load it again as the source.
   */
  const reloadWithHeaders = useCallback(
    (request: ShouldStartLoadRequest): boolean => {
      if (request.isTopFrame === false) return false;
      if (request.url === uri) return false;
      if (Object.keys(customHeadersFor(request.url)).length === 0) return false;
      setReloadedUri(request.url);
      return true;
    },
    [uri],
  );

  /**
   * The provider sends the WebView to the callback Aurral is configured with,
   * but the sign-in cookie lives on the gateway's origin, so it goes there.
   */
  const gatewayCopy = useCallback(
    (url: string): string | null =>
      throughGateway ? gatewayCallbackUrl(serverUrl, url) : null,
    [throughGateway, serverUrl],
  );

  const handleShouldStartLoad = useCallback(
    (request: ShouldStartLoadRequest) => {
      if (finish(request.url)) return false;
      const rerouted =
        request.isTopFrame === false ? null : gatewayCopy(request.url);
      if (rerouted) {
        setReloadedUri(rerouted);
        return false;
      }
      return !reloadWithHeaders(request);
    },
    [finish, gatewayCopy, reloadWithHeaders],
  );

  // Android doesn't offer a server-side redirect to
  // `onShouldStartLoadWithRequest`, so the redirect to the app arrives here as
  // the start of a load it can't make, or as that load's failure.
  const handleNavigationStateChange = useCallback(
    (navigation: WebViewNavigation) => {
      finish(navigation.url);
    },
    [finish],
  );

  // Also a backstop for a platform that skips `onShouldStartLoadWithRequest`
  // on the provider's redirect: loading the registered address fails, so go
  // to the gateway's copy instead of showing the error.
  const handleError = useCallback(
    (event: WebViewErrorEvent) => {
      if (finish(event.nativeEvent.url)) return;
      const rerouted = gatewayCopy(event.nativeEvent.url);
      if (rerouted) {
        setReloadedUri(rerouted);
        return;
      }
      setError("Unable to reach the sign-in page. Check the server.");
    },
    [finish, gatewayCopy],
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <View style={[styles.header, { borderBottomColor: colors.separator }]}>
        <Text variant="body">Sign In</Text>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close sign-in"
          testID="oidc-close"
        >
          <Ionicons name="close" size={24} color={colors.icon} />
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorPane}>
          <Ionicons
            name="alert-circle-outline"
            size={36}
            color={colors.error}
          />
          <Text variant="subtitle" style={styles.errorText}>
            {error}
          </Text>
          {/* The provider remembers the user, so trying again would land on
              the same refusal. */}
          {isAccountSuspendedMessage(error) ? (
            <Button title="Close" onPress={onClose} />
          ) : (
            <>
              <Button title="Try Again" onPress={onRetry} />
              <Button title="Cancel" variant="inline" onPress={onClose} />
            </>
          )}
        </View>
      ) : (
        <View style={styles.webViewPane}>
          {source ? (
            <WebView
              source={source}
              sharedCookiesEnabled={false}
              thirdPartyCookiesEnabled
              javaScriptEnabled
              domStorageEnabled
              originWhitelist={ORIGIN_WHITELIST}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              onNavigationStateChange={handleNavigationStateChange}
              onError={handleError}
              style={styles.webView}
              testID="oidc-webview"
            />
          ) : null}
          {exchanging || !source ? (
            <View
              style={[styles.overlay, { backgroundColor: colors.background }]}
            >
              <ActivityIndicator
                size="large"
                color={colors.brand}
                testID={exchanging ? "oidc-exchanging" : undefined}
              />
              {exchanging ? (
                <Text variant="subtitle" style={styles.overlayText}>
                  Completing sign-in
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  webViewPane: {
    flex: 1,
  },
  webView: {
    flex: 1,
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  overlayText: {
    marginTop: 4,
  },
  errorPane: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 16,
  },
  errorText: {
    textAlign: "center",
  },
});
