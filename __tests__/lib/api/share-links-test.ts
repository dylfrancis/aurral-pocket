jest.mock("@/lib/api/client", () => ({
  api: { post: jest.fn() },
}));

import { api } from "@/lib/api/client";
import { createTrackShareLink } from "@/lib/api/share-links";

const mockPost = api.post as jest.Mock;
const URL = "https://aurral.org/s/sAbCdEfGhIjKlMnO";

describe("createTrackShareLink", () => {
  it("asks for a plain share of one track", async () => {
    mockPost.mockResolvedValue({
      data: { link: { url: URL, shareFiles: false, expiresAt: null } },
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
    mockPost.mockResolvedValue({ data: { link } });

    expect(
      await createTrackShareLink({
        title: "Idioteque",
        artistName: "Radiohead",
      }),
    ).toBeNull();
  });
});
