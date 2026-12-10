import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { ThemeProvider } from "expo-router/react-navigation";
import { QueryClientProvider } from "@tanstack/react-query";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "react-native-reanimated";

import { AuthProvider, useAuth } from "@/contexts/auth-context";
import {
  ThemeProvider as ThemePreferenceProvider,
  useThemePreference,
} from "@/contexts/theme-context";
import { OidcLogoutWebView } from "@/components/auth/OidcLogoutWebView";
import { ReAuthModal } from "@/components/auth/ReAuthModal";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useReloadWhenBackOnTailnet } from "@/hooks/tailscale/use-reload-when-back-on-tailnet";
import { NAVIGATION_THEMES } from "@/constants/navigation-theme";
import { queryClient, syncQueryFocus } from "@/lib/query-client";
import { tabHomeHref } from "@/lib/tab-bar";

SplashScreen.preventAutoHideAsync();

function RootLayoutNav() {
  const { serverUrl, token, isRestoring, isSwitching } = useAuth();
  const { isThemeLoaded } = useThemePreference();
  const colorScheme = useColorScheme();
  useReloadWhenBackOnTailnet();

  const isAuthenticated = !!serverUrl && !!token && !isSwitching;
  const statusBarStyle = colorScheme === "dark" ? "light" : "dark";

  useEffect(() => {
    if (!isRestoring && isThemeLoaded) {
      SplashScreen.hideAsync();
    }
  }, [isRestoring, isThemeLoaded]);

  if (isRestoring || !isThemeLoaded) return null;

  return (
    <ThemeProvider
      value={NAVIGATION_THEMES[colorScheme === "dark" ? "dark" : "light"]}
    >
      {/* On iOS the status bar style comes either from <StatusBar> or from
          react-native-screens, depending on which view controllers are
          mounted. A screen with no style of its own uses "auto", which
          follows the phone's appearance rather than the app's, so a phone in
          Dark Mode with the app set to Light got white text. Nested screens
          inherit this one. */}
      <Stack screenOptions={{ headerShown: false, statusBarStyle }}>
        {/* Auth screens — visible when NOT authenticated. With no redirect, the
            router would open the tab group with the shortest name, Flows. */}
        <Stack.Protected
          guard={!isAuthenticated}
          redirectTo={tabHomeHref("discover")}
        >
          <Stack.Screen name="(auth)" />
        </Stack.Protected>

        {/* App screens — visible when authenticated. A failed guard falls
            back to "/", which (auth) has no screen for, so name the auth
            screen to land on. */}
        <Stack.Protected
          guard={isAuthenticated}
          redirectTo={
            isSwitching ? "/switching" : serverUrl ? "/login" : "/get-started"
          }
        >
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
      <StatusBar style={statusBarStyle} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  useEffect(() => {
    const subscription = AppState.addEventListener("change", syncQueryFocus);
    return () => subscription.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ThemePreferenceProvider>
                <RootLayoutNav />
                <ReAuthModal />
                {/* Above the router, so a logout survives the navigation
                    back to the login screen. */}
                <OidcLogoutWebView />
              </ThemePreferenceProvider>
            </AuthProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
