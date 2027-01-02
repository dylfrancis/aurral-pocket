import { flowFormSchema } from "@/lib/flow-form-schema";
import { newFlowFormValues } from "@/lib/flow-format";

const validForm = () => ({ ...newFlowFormValues([]), scheduleDays: [1] });

const FOCUS_ONLY = {
  discover: 0,
  mix: 0,
  trending: 0,
  focus: 20,
  newReleases: 0,
  favorites: 0,
};

function firstIssue(values: object) {
  const result = flowFormSchema.safeParse(values);
  return result.success ? null : result.error.issues[0];
}

describe("flowFormSchema", () => {
  it("accepts a new flow as it starts", () => {
    expect(firstIssue(validForm())).toBeNull();
  });

  it("rejects a flow with no tracks from any source", () => {
    expect(
      firstIssue({
        ...validForm(),
        counts: { ...FOCUS_ONLY, focus: 0 },
      })?.message,
    ).toBe("Add tracks from at least one source.");
  });

  it("rejects more than 100 tracks from one source", () => {
    expect(
      firstIssue({
        ...validForm(),
        counts: { ...FOCUS_ONLY, focus: 0, discover: 105 },
      }),
    ).not.toBeNull();
  });

  // Aurral answers 400 for Artists and Tags with nothing to search from, and
  // skipped tags give it nothing.
  it("rejects Artists and Tags with no tag, artist or recent listening", () => {
    const issue = firstIssue({
      ...validForm(),
      counts: FOCUS_ONLY,
      excludeTags: ["christmas"],
    });
    expect(issue?.message).toBe(
      "Artists and Tags needs an artist, a tag under Filters, or recent listening.",
    );
    expect(issue?.path).toEqual(["relatedArtists"]);
  });

  it.each([
    ["a tag", { tags: ["ambient"] }],
    ["an artist", { relatedArtists: ["Slowdive"] }],
    ["recent listening", { recentListening: true }],
  ])("accepts Artists and Tags with %s to search from", (_case, seeds) => {
    expect(
      firstIssue({ ...validForm(), counts: FOCUS_ONLY, ...seeds }),
    ).toBeNull();
  });

  it("keeps tags and artists while Artists and Tags is at 0", () => {
    expect(
      firstIssue({
        ...validForm(),
        tags: ["ambient"],
        relatedArtists: ["Slowdive"],
      }),
    ).toBeNull();
  });

  it("rejects a flow with no day to refresh on", () => {
    expect(firstIssue({ ...validForm(), scheduleDays: [] })?.message).toBe(
      "Pick at least one day to refresh on.",
    );
  });

  it.each([
    [null, null],
    [1990, 1999],
    [2000, null],
    [null, 2000],
    [1977, 1977],
  ])("accepts the release years %p to %p", (yearFrom, yearTo) => {
    expect(firstIssue({ ...validForm(), yearFrom, yearTo })).toBeNull();
  });

  it.each([
    [999, null, "yearFrom", "Use a 4-digit year"],
    [null, 10000, "yearTo", "Use a 4-digit year"],
    [1990.5, null, "yearFrom", "Use a 4-digit year"],
    // Aurral swaps an inverted range rather than rejecting it, so the form
    // has to catch it or the user gets a range they never asked for.
    [1999, 1990, "yearTo", "The second year can't be before the first."],
  ])(
    "rejects the release years %p to %p",
    (yearFrom, yearTo, path, message) => {
      const issue = firstIssue({ ...validForm(), yearFrom, yearTo });
      expect(issue?.message).toBe(message);
      expect(issue?.path).toEqual([path]);
    },
  );
});
