// The list reads Aurral; this suite only switches its views.
jest.mock("@/components/activity/ActivityList", () => {
  const { Pressable, Text } = require("react-native");
  return {
    ActivityList: ({
      view,
      onSwitchView,
    }: {
      view: string;
      onSwitchView: (view: string) => void;
    }) => (
      <Pressable onPress={() => onSwitchView("review")}>
        <Text>{`Showing ${view}`}</Text>
      </Pressable>
    ),
  };
});

import React from "react";
import { Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import LibraryActivityScreen from "@/app/(app)/(tabs)/(library)/activity";

it("switches Activity's view in place under Library", async () => {
  const library = await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => null,
      activity: LibraryActivityScreen,
    },
    { initialUrl: "/activity" },
  );
  expect(screen.getByText("Showing queue")).toBeTruthy();
  // The stack's screens, under expo-router's own root.
  const stackKeys = () =>
    library.getRouterState()!.routes[0].state!.routes.map((route) => route.key);
  const opened = stackKeys();

  await fireEvent.press(screen.getByText("Showing queue"));

  expect(await screen.findByText("Showing review")).toBeTruthy();
  expect(library.getPathnameWithParams()).toBe("/activity?view=review");
  // The same screen, so neither a push nor a replace animates.
  expect(stackKeys()).toEqual(opened);
});
