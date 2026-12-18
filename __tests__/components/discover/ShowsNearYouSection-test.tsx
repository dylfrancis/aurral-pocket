jest.mock("@/hooks/discover", () => ({
  useNearbyShows: jest.fn(),
}));

// A bottom sheet, which needs Reanimated's native side.
jest.mock("@/components/discover/NearbyZipEditorSheet", () => ({
  NearbyZipEditorSheet: () => null,
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(),
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

jest.mock("@/components/ui/Skeleton", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    Skeleton: () => React.createElement(View),
  };
});

import { render, fireEvent } from "@testing-library/react-native";
import { ShowsNearYouSection } from "@/components/discover/ShowsNearYouSection";
import { useNearbyShows } from "@/hooks/discover";
import type { ConcertEvent } from "@/lib/types/search";

const mockUseNearbyShows = useNearbyShows as unknown as jest.Mock;

const baseProps = {
  onShowPress: jest.fn(),
  onViewAll: jest.fn(),
};

const show = (
  overrides: Partial<ConcertEvent> & { id: string },
): ConcertEvent => ({
  artistNames: ["Test Artist"],
  sourceTypes: ["library"],
  eventName: "Test Show",
  date: "2026-12-05",
  time: "19:00:00",
  venueName: "Test Venue",
  city: "Cincinnati",
  region: "OH",
  url: "https://example.com",
  ...overrides,
});

const CINCINNATI = {
  source: "ip",
  resolved: true,
  city: "Cincinnati",
  label: "Cincinnati, OH, US",
};

const mockChooseYourLocation = jest.fn();

function nearby(overrides: Record<string, unknown> = {}) {
  mockUseNearbyShows.mockReturnValue({
    data: undefined,
    location: CINCINNATI,
    isLoading: false,
    errorMessage: null,
    mode: "ip",
    appliedZip: "",
    appliedCountry: "",
    saving: false,
    chooseYourLocation: mockChooseYourLocation,
    saveZip: jest.fn(),
    locationLabel: "Cincinnati, OH, US",
    ...overrides,
  });
}

const located = (shows: ConcertEvent[]) => ({
  configured: true,
  location: CINCINNATI,
  shows,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ShowsNearYouSection", () => {
  it("shows loading tiles", async () => {
    nearby({ isLoading: true });

    const { getByTestId } = await render(
      <ShowsNearYouSection {...baseProps} />,
    );

    expect(getByTestId("shows-near-you-skeleton")).toBeTruthy();
  });

  it("asks for a location until one is saved, and saves Your Location", async () => {
    nearby({ location: null, mode: null });

    const { getByText, queryByLabelText } = await render(
      <ShowsNearYouSection {...baseProps} />,
    );
    await fireEvent.press(getByText("Your Location"));

    expect(getByText("Find concerts by artists you listen to.")).toBeTruthy();
    expect(queryByLabelText(/^Location,/)).toBeNull();
    expect(mockChooseYourLocation).toHaveBeenCalled();
  });

  it("says why the shows couldn't load, with the location menu to fix it", async () => {
    nearby({ errorMessage: "Network request failed" });

    const { getByText, getByLabelText } = await render(
      <ShowsNearYouSection {...baseProps} />,
    );

    expect(getByText("Could not load nearby shows.")).toBeTruthy();
    expect(getByText("Network request failed")).toBeTruthy();
    expect(getByLabelText("Location, Cincinnati")).toBeTruthy();
  });

  it("says when the saved ZIP couldn't be placed", async () => {
    nearby({
      location: { source: "zip", resolved: false, postalCode: "00000" },
      mode: "zip",
      appliedZip: "00000",
    });

    const { getByText } = await render(<ShowsNearYouSection {...baseProps} />);

    expect(getByText("ZIP or postal code not found.")).toBeTruthy();
  });

  it("says when nothing nearby matched", async () => {
    nearby({ data: located([]) });

    const { getByText } = await render(<ShowsNearYouSection {...baseProps} />);

    expect(
      getByText("No matching shows near Cincinnati, OH, US."),
    ).toBeTruthy();
  });

  it("opens a show's tickets", async () => {
    const s = show({ id: "s1", eventName: "Radiohead Live" });
    nearby({ data: located([s]) });

    const { getByLabelText } = await render(
      <ShowsNearYouSection {...baseProps} />,
    );
    await fireEvent.press(getByLabelText("Open tickets for Radiohead Live"));

    expect(baseProps.onShowPress).toHaveBeenCalledWith(s);
  });

  it("opens the Shows page from the header", async () => {
    nearby({ data: located([show({ id: "s1" })]) });

    const { getByText } = await render(<ShowsNearYouSection {...baseProps} />);
    await fireEvent.press(getByText("Shows Near You"));

    expect(baseProps.onViewAll).toHaveBeenCalled();
  });
});
