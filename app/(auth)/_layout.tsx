import { Stack } from "expo-router";
import { useAuth } from "@/contexts/auth-context";

export default function AuthLayout() {
  const { serverUrl, serverHealth, isSwitching } = useAuth();
  const hasServer = !!serverUrl;
  const needsLogin = hasServer && serverHealth?.authRequired !== false;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        gestureEnabled: false,
      }}
    >
      {/* Between two accounts, so neither one's sign-in screen flashes by */}
      <Stack.Protected guard={isSwitching}>
        <Stack.Screen name="switching" options={{ animation: "fade" }} />
      </Stack.Protected>

      {/* Get Started — visible when no server configured */}
      <Stack.Protected guard={!isSwitching && !hasServer}>
        <Stack.Screen
          name="get-started"
          options={{
            animation: "slide_from_left",
          }}
        />
      </Stack.Protected>

      {/* Login screen — visible when server is set but needs auth */}
      <Stack.Protected guard={!isSwitching && needsLogin}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}
