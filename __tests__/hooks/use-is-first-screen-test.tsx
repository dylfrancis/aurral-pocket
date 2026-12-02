import React from "react";
import { Text } from "react-native";
import { Stack, useRouter } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { useIsFirstScreen } from "@/hooks/use-is-first-screen";

function Probe({ name }: { name: string }) {
  const router = useRouter();
  return (
    <Text onPress={() => router.push("/discover")}>
      {`${name}: ${useIsFirstScreen() ? "first" : "pushed"}`}
    </Text>
  );
}

// Discover is a tab's first screen in its own tab, and pushed under Library
// when it's left out of the bar.
it("tells a tab's first screen from one pushed above it", async () => {
  await renderRouter(
    {
      "(tabs)/_layout": () => <Stack screenOptions={{ headerShown: false }} />,
      "(tabs)/(library)/_layout": () => <Stack />,
      "(tabs)/(library)/index": () => <Probe name="Library" />,
      "(tabs)/(library)/discover": () => <Probe name="Discover" />,
    },
    { initialUrl: "/" },
  );
  expect(screen.getByText("Library: first")).toBeTruthy();

  await fireEvent.press(screen.getByText("Library: first"));

  expect(await screen.findByText("Discover: pushed")).toBeTruthy();
});
