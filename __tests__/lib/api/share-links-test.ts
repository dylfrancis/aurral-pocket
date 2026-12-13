jest.mock("@/lib/api/client", () => ({
  api: { get: jest.fn(), post: jest.fn() },
}));

import { api } from "@/lib/api/client";
import {
  createShareLink,
  createTrackShareLink,
  getSharedLinks,
} from "@/lib/api/share-links";

const mockGet = api.get as jest.Mock;
const mockPost = api.post as jest.Mock;
const URL = "https://aurral.org/s/sAbCdEfGhIjKlMnO";

describe("createTrackShareLink", () => {
  it("asks for a plain share of one track", async () => {
    mockPost.mockResolvedValue({
      link: { url: URL, shareFiles: false, expiresAt: null },
    });
    const track = { title: "Idioteque", artistName: "Radiohead" };

    expect(await createTrackShareLink(track)).toBe(URL);
    expect(mockPost).toHaveBeenCalledWith("/share-links/plain", {
      manifest: { kind: "track", ...track, tracks: [track] },
    });
  });

  // The status is public, so it never carries a link that hands out files or
  // that stops working.
  it.each([
    ["shares files", { url: URL, shareFiles: true, expiresAt: null }],
    ["expires", { url: URL, shareFiles: false, expiresAt: "2026-12-10" }],
    [
      "points elsewhere",
      { url: "https://example.com/s/x", shareFiles: false, expiresAt: null },
    ],
  ])("turns down a link that %s", async (_case, link) => {
    mockPost.mockResolvedValue({ link });

    expect(
      await createTrackShareLink({
        title: "Idioteque",
        artistName: "Radiohead",
      }),
    ).toBeNull();
  });
});

describe("createShareLink", () => {
  // The server reads the refs at the top of the body, beside the manifest.
  it("sends the item's refs beside its manifest and the options", async () => {
    mockPost.mockResolvedValue({
      link: { id: 4, url: URL, shareFiles: true, expiresAt: 1_800_000_000_000 },
    });
    const manifest = {
      kind: "album" as const,
      title: "OK Computer",
      artistName: "Radiohead",
      tracks: [],
    };

    const link = await createShareLink({
      refs: { kind: "album", libraryAlbumId: "12", title: "OK Computer" },
      manifest,
      shareFiles: true,
      allowDownload: false,
      expiresIn: "7d",
    });

    expect(mockPost).toHaveBeenCalledWith("/share-links", {
      kind: "album",
      libraryAlbumId: "12",
      title: "OK Computer",
      manifest,
      shareFiles: true,
      allowDownload: false,
      expiresIn: "7d",
    });
    expect(link).toEqual({
      url: URL,
      shareFiles: true,
      expiresAt: 1_800_000_000_000,
    });
  });
});

describe("getSharedLinks", () => {
  // Aurral numbers its links; the list finds a stopped one by its id.
  it("reads each link's id as text", async () => {
    mockGet.mockResolvedValue({
      links: [{ id: 7, kind: "track", title: "Airbag" }],
      tunnel: "online",
    });

    const { links } = await getSharedLinks();

    expect(links[0].id).toBe("7");
  });
});
