const mockAddMutate = jest.fn();
const mockCreateMutate = jest.fn();
const mockAddMutation = { mutate: mockAddMutate, isPending: false };
const mockCreateMutation = { mutate: mockCreateMutate, isPending: false };
let mockPlaylists: {
  id: string;
  name: string;
  trackCount: number;
  createdAt?: number;
  updatedAt?: number;
}[] = [];
let mockContainingIds: string[] | undefined;
let mockPlaylistSort = "date-desc";

jest.mock("@/hooks/flow/use-flow-selectors", () => ({
  useSharedPlaylists: jest.fn(() => mockPlaylists),
}));

// The sort Library › Playlists remembers.
jest.mock("@/hooks/flow/use-playlist-sort", () => ({
  ...jest.requireActual("@/hooks/flow/use-playlist-sort"),
  usePlaylistSort: () => [mockPlaylistSort, jest.fn()],
}));

// Like the hook, nothing is read for no track.
jest.mock("@/hooks/flow/use-playlists-containing", () => ({
  usePlaylistsContaining: jest.fn((track: unknown) => ({
    data: track ? mockContainingIds : undefined,
  })),
}));

jest.mock("@/hooks/flow/use-flow-mutations", () => ({
  useAddSharedPlaylistTracks: jest.fn(() => mockAddMutation),
  useCreateSharedPlaylist: jest.fn(() => mockCreateMutation),
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: jest.fn(() => () => true),
}));

jest.mock("@/components/flow/CollectionArtwork", () => {
  const { View } = require("react-native");
  return {
    CollectionArtwork: ({ collection }: { collection: { id: string } }) => (
      <View testID={`artwork-${collection.id}`} />
    ),
  };
});

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

import React from "react";
import { render, fireEvent } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { AddToPlaylistSheet } from "@/components/flow/AddToPlaylistSheet";
import type { SharedPlaylistTrack } from "@/lib/types/flow";

const TRACK: SharedPlaylistTrack = {
  artistName: "Radiohead",
  trackName: "Weird Fishes",
  albumName: "In Rainbows",
  artistMbid: "a74b1b7f-71a5-4011-9441-d0b5e4122711",
};

const SELECTION = { tracks: [TRACK], subtitle: '"Weird Fishes" · Radiohead' };

beforeEach(() => {
  jest.clearAllMocks();
  mockPlaylists = [];
  mockContainingIds = undefined;
  mockPlaylistSort = "date-desc";
  mockAddMutation.isPending = false;
  mockCreateMutation.isPending = false;
});

describe("AddToPlaylistSheet", () => {
  it("renders nothing while no selection is set", async () => {
    const { toJSON } = await render(
      <AddToPlaylistSheet selection={null} onClose={jest.fn()} />,
    );
    expect(toJSON()).toBeNull();
  });

  it("shows the track summary and the existing playlists", async () => {
    mockPlaylists = [
      { id: "pl-1", name: "Keepers", trackCount: 1 },
      { id: "pl-2", name: "Road Trip", trackCount: 12 },
    ];
    const { getByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    expect(getByText('"Weird Fishes" · Radiohead')).toBeTruthy();
    expect(getByText("Keepers")).toBeTruthy();
    expect(getByText("1 track")).toBeTruthy();
    expect(getByText("Road Trip")).toBeTruthy();
    expect(getByText("12 tracks")).toBeTruthy();
  });

  it("lists the playlists in the order Library › Playlists is sorted by", async () => {
    mockPlaylists = [
      {
        id: "pl-1",
        name: "Keepers",
        trackCount: 1,
        createdAt: 1,
        updatedAt: 3,
      },
      {
        id: "pl-2",
        name: "Road Trip",
        trackCount: 12,
        createdAt: 2,
        updatedAt: 1,
      },
      { id: "pl-3", name: "Gym", trackCount: 4, createdAt: 3, updatedAt: 2 },
    ];
    mockPlaylistSort = "edited";
    const { getAllByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    expect(
      getAllByText(/^(Keepers|Road Trip|Gym)$/).map(
        (row) => row.props.children,
      ),
    ).toEqual(["Keepers", "Gym", "Road Trip"]);
  });

  it("appends the track when a playlist row is pressed", async () => {
    mockPlaylists = [{ id: "pl-2", name: "Road Trip", trackCount: 12 }];
    const { getByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    await fireEvent.press(getByText("Road Trip"));
    expect(mockAddMutate).toHaveBeenCalledWith(
      { playlistId: "pl-2", tracks: [TRACK] },
      expect.any(Object),
    );
  });

  it("adds an album's songs to a playlist holding some of them, as only the missing ones go in", async () => {
    mockPlaylists = [{ id: "pl-1", name: "Keepers", trackCount: 1 }];
    mockContainingIds = ["pl-1"];
    const NUDE = { ...TRACK, trackName: "Nude" };
    const { getByText, queryByText } = await render(
      <AddToPlaylistSheet
        selection={{
          tracks: [TRACK, NUDE],
          subtitle: "In Rainbows · Radiohead",
        }}
        onClose={jest.fn()}
      />,
    );
    expect(queryByText("Already added")).toBeNull();
    await fireEvent.press(getByText("Keepers"));
    expect(mockAddMutate).toHaveBeenCalledWith(
      { playlistId: "pl-1", tracks: [TRACK, NUDE] },
      expect.any(Object),
    );
  });

  it("toasts on a successful append", async () => {
    mockPlaylists = [{ id: "pl-2", name: "Road Trip", trackCount: 12 }];
    mockAddMutate.mockImplementation((_vars, opts) => opts.onSuccess());
    const { getByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    await fireEvent.press(getByText("Road Trip"));
    expect(Burnt.toast).toHaveBeenCalledWith({
      title: 'Added to "Road Trip"',
      preset: "done",
    });
  });

  it("shows each playlist's artwork", async () => {
    mockPlaylists = [{ id: "pl-2", name: "Road Trip", trackCount: 12 }];
    const { getByTestId } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    expect(getByTestId("artwork-pl-2")).toBeTruthy();
  });

  it("finds playlists by name, and says when none match", async () => {
    mockPlaylists = [
      { id: "pl-1", name: "Keepers", trackCount: 1 },
      { id: "pl-2", name: "Road Trip", trackCount: 12 },
    ];
    const { getByLabelText, getByText, queryByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    await fireEvent.changeText(getByLabelText("Find a playlist"), "road");
    expect(getByText("Road Trip")).toBeTruthy();
    expect(queryByText("Keepers")).toBeNull();

    await fireEvent.changeText(getByLabelText("Find a playlist"), " zz ");
    expect(queryByText("Road Trip")).toBeNull();
    expect(getByText('No playlists match "zz".')).toBeTruthy();
    expect(getByText("New Playlist")).toBeTruthy();
  });

  describe("New Playlist", () => {
    async function openNaming(onClose = jest.fn()) {
      const utils = await render(
        <AddToPlaylistSheet selection={SELECTION} onClose={onClose} />,
      );
      await fireEvent.press(utils.getByText("New Playlist"));
      return utils;
    }

    it("asks for a name only after the row is pressed", async () => {
      const { queryByPlaceholderText, getByPlaceholderText, getByText } =
        await render(
          <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
        );
      expect(queryByPlaceholderText("Playlist name")).toBeNull();

      await fireEvent.press(getByText("New Playlist"));

      expect(getByPlaceholderText("Playlist name")).toBeTruthy();
    });

    it("creates a playlist with the track when a name is entered", async () => {
      const { getByText, getByPlaceholderText } = await openNaming();
      await fireEvent.changeText(
        getByPlaceholderText("Playlist name"),
        "  Keepers  ",
      );
      await fireEvent.press(getByText("Create and Add"));
      expect(mockCreateMutate).toHaveBeenCalledWith(
        { name: "Keepers", tracks: [TRACK] },
        expect.any(Object),
      );
    });

    it("does not create a playlist while the name is blank", async () => {
      const { getByText } = await openNaming();
      await fireEvent.press(getByText("Create and Add"));
      expect(mockCreateMutate).not.toHaveBeenCalled();
    });

    it("closes both sheets and confirms once created", async () => {
      mockCreateMutate.mockImplementation((_vars, opts) =>
        opts.onSuccess({ playlistId: "pl-new", operationId: "op-1" }),
      );
      const onClose = jest.fn();
      const {
        getByText,
        getByPlaceholderText,
        queryByText,
        queryByPlaceholderText,
      } = await openNaming(onClose);
      await fireEvent.changeText(
        getByPlaceholderText("Playlist name"),
        "Keepers",
      );
      await fireEvent.press(getByText("Create and Add"));

      expect(queryByPlaceholderText("Playlist name")).toBeNull();
      expect(queryByText("Add to Playlist")).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(Burnt.toast).toHaveBeenCalledWith({
        title: 'Created "Keepers"',
        preset: "done",
      });
    });

    it("stays open and says why when creating fails", async () => {
      mockCreateMutate.mockImplementation((_vars, opts) =>
        opts.onError(new Error("Nope")),
      );
      const { getByText, getByPlaceholderText } = await openNaming();
      await fireEvent.changeText(
        getByPlaceholderText("Playlist name"),
        "Keepers",
      );
      await fireEvent.press(getByText("Create and Add"));

      expect(getByPlaceholderText("Playlist name")).toBeTruthy();
      expect(Burnt.toast).toHaveBeenCalledWith({
        title: "Couldn't create playlist",
        message: "Nope",
        preset: "error",
      });
    });
  });

  it("marks and disables playlists that already contain the track", async () => {
    mockPlaylists = [
      { id: "pl-1", name: "Keepers", trackCount: 3 },
      { id: "pl-2", name: "Road Trip", trackCount: 12 },
    ];
    mockContainingIds = ["pl-1"];
    const { getByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    expect(getByText("Already added")).toBeTruthy();
    await fireEvent.press(getByText("Keepers"));
    expect(mockAddMutate).not.toHaveBeenCalled();
    await fireEvent.press(getByText("Road Trip"));
    expect(mockAddMutate).toHaveBeenCalledWith(
      { playlistId: "pl-2", tracks: [TRACK] },
      expect.any(Object),
    );
  });

  it("toasts the server message when the append fails", async () => {
    mockPlaylists = [{ id: "pl-2", name: "Road Trip", trackCount: 12 }];
    mockAddMutate.mockImplementation((_vars, opts) =>
      opts.onError(new Error("Shared playlist name already exists")),
    );
    const { getByText } = await render(
      <AddToPlaylistSheet selection={SELECTION} onClose={jest.fn()} />,
    );
    await fireEvent.press(getByText("Road Trip"));
    expect(Burnt.toast).toHaveBeenCalledWith({
      title: "Couldn't add track",
      message: "Shared playlist name already exists",
      preset: "error",
    });
  });
});
