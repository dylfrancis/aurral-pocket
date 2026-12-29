jest.mock("@/lib/api/library", () => ({
  getAlbumCover: jest.fn(),
  getArtistCover: jest.fn(),
}));

jest.mock("@/components/ui/Skeleton", () => ({
  Skeleton: () => null,
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  ...jest.requireActual("@/lib/offline/network"),
  useIsOffline: () => mockOffline,
}));

jest.mock("expo-image", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    Image: (props: {
      source?: { uri?: string; headers?: Record<string, string> };
      placeholder?: { uri?: string } | null;
      onError?: () => void;
    }) =>
      React.createElement(View, {
        testID: "cover-image",
        accessibilityLabel: props.source?.uri,
        accessibilityHint: Object.keys(props.source?.headers ?? {}).join(","),
        accessibilityValue: { text: props.placeholder?.uri },
        onError: props.onError,
      }),
  };
});

import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { PixelRatio } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { getAlbumCover, getArtistCover } from "@/lib/api/library";
import { setAuthToken, setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import type { CoverArtType } from "@/lib/types/library";

const mockGetAlbumCover = getAlbumCover as jest.Mock;
const mockGetArtistCover = getArtistCover as jest.Mock;

async function renderCover(props: {
  mbid: string;
  coverUrl?: string;
  size?: number;
  type?: CoverArtType;
  inLibrary?: boolean;
}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>
      <CoverArtImage type="album" size={150} {...props} />
    </QueryClientProvider>,
  );
}

const shownUri = () =>
  screen.getByTestId("cover-image").props.accessibilityLabel;

beforeEach(() => {
  jest.clearAllMocks();
  mockOffline = false;
  setBaseUrl("https://music.example");
  setAuthToken("tok");
  setCustomHeaders({});
  jest.spyOn(PixelRatio, "get").mockReturnValue(3);
});

describe("CoverArtImage", () => {
  it("loads a server cover path without looking the cover up by MBID", async () => {
    await renderCover({
      mbid: "rg-1",
      coverUrl: "/api/library/albums/12/cover?v=abc",
    });

    expect(screen.getByTestId("cover-image").props.accessibilityLabel).toBe(
      "https://music.example/api/library/albums/12/cover?v=abc&w=512",
    );
    expect(
      screen.getByTestId("cover-image").props.accessibilityValue.text,
    ).toBeUndefined();
    expect(mockGetAlbumCover).not.toHaveBeenCalled();
  });

  it("shows a page's cover from the grid's copy until its own loads", async () => {
    await renderCover({
      mbid: "rg-1",
      coverUrl: "/api/library/albums/12/cover?v=abc",
      size: 260,
    });

    const cover = "https://music.example/api/library/albums/12/cover?v=abc";
    expect(shownUri()).toBe(cover);
    expect(
      screen.getByTestId("cover-image").props.accessibilityValue.text,
    ).toBe(`${cover}&w=512`);
  });

  it("shows whichever size the phone holds with no connection", async () => {
    mockOffline = true;
    await renderCover({
      mbid: "rg-1",
      coverUrl: "/api/library/albums/12/cover",
      size: 56,
    });

    const cover = "https://music.example/api/library/albums/12/cover";
    for (const copy of [`${cover}?w=256`, `${cover}?w=512`, cover]) {
      expect(shownUri()).toBe(copy);
      await fireEvent(screen.getByTestId("cover-image"), "error");
    }
    expect(shownUri()).toBe(`${cover}?w=128`);
  });

  it("shows the full-size cover the phone holds with the server out of reach", async () => {
    const coverUrl = "/api/library/albums/12/cover";
    await renderCover({ mbid: "rg-1", coverUrl, size: 56 });

    expect(shownUri()).toBe(`https://music.example${coverUrl}?w=256`);
    await fireEvent(screen.getByTestId("cover-image"), "error");

    expect(shownUri()).toBe(`https://music.example${coverUrl}`);
  });

  it("falls back to the MBID lookup when the server has no artwork, then to the placeholder", async () => {
    mockGetAlbumCover.mockResolvedValue({
      images: [{ image: "https://covers.example/rg-1.jpg", front: true }],
    });
    await renderCover({
      mbid: "rg-1",
      coverUrl: "/api/library/albums/12/cover",
    });

    // The server answers 404 for an album it has no artwork for.
    await fireEvent(screen.getByTestId("cover-image"), "error");
    await fireEvent(screen.getByTestId("cover-image"), "error");

    expect(mockGetAlbumCover).toHaveBeenCalledWith("rg-1", undefined);
    await waitFor(() =>
      expect(screen.getByTestId("cover-image").props.accessibilityLabel).toBe(
        "https://covers.example/rg-1.jpg",
      ),
    );

    await fireEvent(screen.getByTestId("cover-image"), "error");

    expect(screen.queryByTestId("cover-image")).toBeNull();
  });

  it("loads the full-size original when an archive thumbnail is missing, before the MBID lookup", async () => {
    // The archive makes thumbnails some time after an upload, so a new
    // release's sized cover answers 404 while the original loads.
    const thumbnail = "https://coverartarchive.org/release/r-1/123-1200.jpg";
    mockGetAlbumCover.mockResolvedValue({
      images: [{ image: thumbnail, front: true }],
    });
    await renderCover({ mbid: "rg-1", coverUrl: thumbnail });

    await fireEvent(screen.getByTestId("cover-image"), "error");

    expect(screen.getByTestId("cover-image").props.accessibilityLabel).toBe(
      "https://coverartarchive.org/release/r-1/123.jpg",
    );
    expect(mockGetAlbumCover).not.toHaveBeenCalled();

    await fireEvent(screen.getByTestId("cover-image"), "error");

    // The lookup gives back the same thumbnail, so nothing is left to load.
    expect(mockGetAlbumCover).toHaveBeenCalledWith("rg-1", undefined);
    await waitFor(() => expect(screen.queryByTestId("cover-image")).toBeNull());
  });
});

describe("an artist's photo", () => {
  const MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";
  // 150 points at 3x is 450 pixels, which Aurral makes at 512.
  const ARTIST_IMAGE = `https://music.example/api/artists/${MBID}/image?w=512&token=tok`;

  it("comes from Aurral's artist image route, with the token in the URL and no headers", async () => {
    // Aurral redirects to the metadata's photo for an artist outside the
    // Library, and an image loader would send headers on to that host.
    mockGetArtistCover.mockResolvedValue({
      images: [{ image: "https://fanart.example/a.jpg", front: true }],
    });
    await renderCover({ type: "artist", mbid: MBID });

    expect(shownUri()).toBe(ARTIST_IMAGE);
    expect(screen.getByTestId("cover-image").props.accessibilityHint).toBe("");
    expect(mockGetArtistCover).not.toHaveBeenCalled();
  });

  it("falls back to Aurral's artist image route when a photo from elsewhere fails", async () => {
    await renderCover({
      type: "artist",
      mbid: MBID,
      coverUrl: "https://cdn.example/a.jpg",
    });
    expect(shownUri()).toBe("https://cdn.example/a.jpg");

    await fireEvent(screen.getByTestId("cover-image"), "error");

    expect(shownUri()).toBe(ARTIST_IMAGE);
    expect(mockGetArtistCover).not.toHaveBeenCalled();
  });

  it.each([
    [true, "https://cdn.example/a.jpg", ARTIST_IMAGE],
    [false, "https://cdn.example/a.jpg", "https://cdn.example/a.jpg"],
    [
      true,
      "/api/library/artists/7/cover?v=1",
      "https://music.example/api/library/artists/7/cover?v=1&w=512",
    ],
  ])(
    "puts a Library artist's own copy first, unless the Library's cover came (in Library: %s, %s)",
    async (inLibrary, coverUrl, shown) => {
      await renderCover({ type: "artist", mbid: MBID, coverUrl, inLibrary });

      expect(shownUri()).toBe(shown);
    },
  );

  it("is looked up by MBID instead behind a proxy that needs headers", async () => {
    setCustomHeaders({ "CF-Access-Client-Id": "id" });
    mockGetArtistCover.mockResolvedValue({
      images: [{ image: "https://fanart.example/a.jpg", front: true }],
    });
    await renderCover({ type: "artist", mbid: MBID });

    await waitFor(() =>
      expect(shownUri()).toBe("https://fanart.example/a.jpg"),
    );
    expect(mockGetArtistCover).toHaveBeenCalledWith(MBID);
  });
});
