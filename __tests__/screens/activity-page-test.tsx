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

import { Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import ActivityPageScreen from "@/app/(app)/(tabs)/(activity,discover,favorites,flow,library,offline,playlists,recent,search)/activity";

it("switches a pushed Activity page's view in place", async () => {
  const page = await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => null,
      activity: ActivityPageScreen,
    },
    { initialUrl: "/activity" },
  );
  expect(screen.getByText("Showing queue")).toBeTruthy();
  // The stack's screens, under expo-router's own root.
  const stackKeys = () =>
    page.getRouterState()!.routes[0].state!.routes.map((route) => route.key);
  const opened = stackKeys();

  await fireEvent.press(screen.getByText("Showing queue"));

  expect(await screen.findByText("Showing review")).toBeTruthy();
  expect(page.getPathnameWithParams()).toBe("/activity?view=review");
  // The same screen, so neither a push nor a replace animates.
  expect(stackKeys()).toEqual(opened);
});
