import { useEffect, useRef, useState } from "react";
import { AppState, Modal, Pressable, StyleSheet, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { AppIcon } from "@/components/ui/AppIcon";
import * as Haptics from "expo-haptics";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { OidcSignInModal } from "@/components/auth/OidcSignInModal";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/auth-context";
import { useColorScheme } from "@/hooks/use-color-scheme";
import {
  useBiometricAvailability,
  authenticateWithBiometrics,
} from "@/hooks/auth/use-biometric-availability";
import { useLogout } from "@/hooks/auth/use-logout";
import { useOidcSignIn } from "@/hooks/auth/use-oidc-sign-in";
import { Colors, Fonts } from "@/constants/theme";
import { login } from "@/lib/api/auth";
import type { OidcSession } from "@/lib/types/auth";
import { ApiError, currentSession, notifyReAuthResult } from "@/lib/api/client";
import { SecureStorage } from "@/lib/storage";
import { authKeys } from "@/lib/query-keys";
import { useQueryClient } from "@tanstack/react-query";
import { useColors } from "@/hooks/use-colors";

const reAuthSchema = z.object({
  password: z.string().min(1, "Password is required"),
});

type ReAuthForm = z.infer<typeof reAuthSchema>;

function getErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) {
    if (error.status === 401) return "Invalid password.";
    if (error.status === 429) return "Too many attempts. Please wait.";
    if (
      error.certificateProblem ||
      error.gatewayRefusal === "server-untrusted"
    ) {
      return error.message;
    }
    if (error.isNetworkError) return "Unable to reach server.";
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}

function AccountSuspendedCard({
  otherAccountOpen,
  onDismiss,
}: {
  otherAccountOpen: boolean;
  onDismiss: () => void;
}) {
  const colors = useColors();
  return (
    <Card style={styles.card}>
      <AppIcon
        name="block"
        size={36}
        color={colors.error}
        style={styles.icon}
      />
      <Text variant="title" style={styles.title}>
        Account Suspended
      </Text>
      <Text variant="subtitle" style={styles.subtitle}>
        This account has been suspended or disabled, so you&apos;ve been signed
        out. Ask your server admin to restore it.
      </Text>
      <Button
        title={otherAccountOpen ? "Continue" : "Back to Sign In"}
        onPress={onDismiss}
        style={styles.button}
        testID="account-suspended-dismiss"
      />
    </Card>
  );
}

export function ReAuthModal() {
  const {
    token,
    user,
    serverUrl,
    sessionExpired,
    accountSuspended,
    useBiometrics,
    isOidcSession,
    dismissSessionExpired,
    markAccountSuspended,
    dismissAccountSuspended,
    setAuth,
  } = useAuth();
  const { mutate: signOut, isPending: signingOut } = useLogout();
  const queryClient = useQueryClient();
  const applyOidcSession = useOidcSignIn();
  const [oidcVisible, setOidcVisible] = useState(false);
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const biometricLabel = useBiometricAvailability();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReAuthForm>({
    resolver: zodResolver(reAuthSchema),
    defaultValues: { password: "" },
  });

  const handleReAuth = async (pw?: string) => {
    const pass = pw;
    if (!pass || !user) return;
    setLoading(true);
    setError(null);
    const session = currentSession();
    try {
      const data = await login({ username: user.username, password: pass });
      if (currentSession() !== session) return;
      await setAuth(data.token, data.user, data.expiresAt);
      await queryClient.invalidateQueries({
        queryKey: authKeys.me(serverUrl ?? ""),
      });
      notifyReAuthResult(true);
      dismissSessionExpired();
      reset();
    } catch (e) {
      if (e instanceof ApiError && e.isAccountSuspended) {
        reset();
        markAccountSuspended();
        return;
      }
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (data: ReAuthForm) => handleReAuth(data.password);

  // The saved password is read only after Face ID, when the phone is unlocked.
  // Face ID alone keeps it readable only then, so a launch on a locked phone
  // can't tell whether there is one.
  const handleBiometric = async () => {
    const success = await authenticateWithBiometrics();
    if (!success) return;
    const creds = await SecureStorage.getCredentials();
    if (creds) {
      await handleReAuth(creds.password);
    } else {
      setError(new Error("No saved password. Enter your password."));
    }
  };

  const handleOidcSession = async (session: OidcSession) => {
    setOidcVisible(false);
    await applyOidcSession(session);
    notifyReAuthResult(true);
    dismissSessionExpired();
  };

  // The same sign-out as Settings. A saved password left behind would sign a
  // later account's lost session back in as this one.
  const handleSignOut = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    signOut();
  };

  const handleOidcSuspended = () => {
    setOidcVisible(false);
    markAccountSuspended();
  };

  // Nothing on this screen can bring the account back, so the sign-out doesn't
  // wait for a tap. Quitting on the message still leaves the device signed out,
  // with no saved password for the next launch to try again.
  useEffect(() => {
    if (accountSuspended) signOut();
  }, [accountSuspended, signOut]);

  // An OIDC user has no password on the Aurral server, so the password field
  // and the biometric shortcut — which replays a stored password — cannot
  // renew their session. Send them back through the provider instead.
  const showBiometric = !isOidcSession && useBiometrics && !!biometricLabel;

  // iOS refuses Face ID while the app is in the background, which is where a
  // music app often is when its session runs out. A prompt that opens there
  // starts it once the app is back. Only once per prompt: the Face ID sheet
  // itself takes the app out of active and back.
  const autoTriggeredRef = useRef(false);
  useEffect(() => {
    if (!sessionExpired) {
      autoTriggeredRef.current = false;
      return;
    }
    if (!showBiometric) return;
    const start = () => {
      if (autoTriggeredRef.current) return;
      autoTriggeredRef.current = true;
      handleBiometric();
    };
    if (AppState.currentState === "active") {
      start();
      return;
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
    });
    return () => subscription.remove();
    // handleBiometric is stable within a render; we intentionally avoid adding
    // it to deps to prevent re-firing on unrelated re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionExpired, showBiometric]);

  // The same Modal element as below, so the session-expired prompt turns into
  // this rather than one native modal closing as another opens.
  if (accountSuspended) {
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={() => {}} />
          <AccountSuspendedCard
            // Signing out opens the next signed-in account.
            otherAccountOpen={!!token && !signingOut}
            onDismiss={dismissAccountSuspended}
          />
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={sessionExpired}
      transparent
      animationType="fade"
      statusBarTranslucent
    >
      <KeyboardAvoidingView style={styles.overlay} behavior="padding">
        <Pressable style={styles.backdrop} onPress={() => {}} />
        <Card style={styles.card}>
          <AppIcon
            name="time"
            size={36}
            color={colors.brand}
            style={styles.icon}
          />
          <Text variant="title" style={styles.title}>
            Session Expired
          </Text>
          <Text variant="subtitle" style={styles.subtitle}>
            {isOidcSession
              ? "Sign in again to continue as "
              : "Enter your password to continue as "}
            <Text
              variant="subtitle"
              style={{ ...Fonts.semiBold, color: colors.text }}
            >
              {user?.username}
            </Text>
          </Text>

          {isOidcSession ? (
            <Button
              title="Sign in with SSO"
              loading={oidcVisible}
              onPress={() => setOidcVisible(true)}
              style={styles.button}
              testID="reauth-oidc-sign-in"
            />
          ) : (
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  placeholder="Password"
                  value={value}
                  onChangeText={(t) => {
                    onChange(t);
                    setError(null);
                  }}
                  onBlur={onBlur}
                  secureTextEntry
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={() => handleSubmit(onSubmit)()}
                  editable={!loading && !signingOut}
                  style={styles.input}
                />
              )}
            />
          )}

          {!isOidcSession && (errors.password?.message || error != null) && (
            <Text variant="error" style={styles.error}>
              {errors.password?.message ?? getErrorMessage(error) ?? ""}
            </Text>
          )}

          {!isOidcSession && (
            <Button
              title="Continue"
              onPress={() => handleSubmit(onSubmit)()}
              loading={loading}
              disabled={signingOut}
              style={styles.button}
            />
          )}

          {showBiometric && (
            <Button
              title={`Use ${biometricLabel}`}
              variant="inline"
              onPress={handleBiometric}
              disabled={signingOut || loading}
              style={styles.biometric}
            />
          )}

          <Button
            title={signingOut ? "Signing Out…" : "Sign Out"}
            variant="inline"
            onPress={handleSignOut}
            loading={signingOut}
            disabled={loading}
            style={styles.signOut}
          />
        </Card>
      </KeyboardAvoidingView>

      {isOidcSession && serverUrl && (
        <OidcSignInModal
          visible={oidcVisible}
          serverUrl={serverUrl}
          onClose={() => setOidcVisible(false)}
          onSession={handleOidcSession}
          onAccountSuspended={handleOidcSuspended}
        />
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  card: {
    width: "85%",
    maxWidth: 360,
    padding: 28,
    alignItems: "center",
  },
  icon: {
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    marginBottom: 6,
  },
  subtitle: {
    textAlign: "center",
    marginBottom: 20,
  },
  input: {
    marginBottom: 12,
  },
  error: {
    marginBottom: 12,
  },
  button: {
    marginTop: 4,
  },
  biometric: {
    marginTop: 12,
  },
  signOut: {
    marginTop: 8,
  },
});
