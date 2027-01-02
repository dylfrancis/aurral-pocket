import { z } from "zod";
import {
  FLOW_SOURCE_MAX,
  FLOW_YEAR_MAX,
  FLOW_YEAR_MIN,
  MIX_SOURCES,
} from "@/lib/types/flow";

const YEAR_ERROR = "Use a 4-digit year";

// null leaves that end of the range open. Aurral treats an out-of-range year
// as a 400 error, so reject it here instead.
const yearBound = z
  .number()
  .int(YEAR_ERROR)
  .min(FLOW_YEAR_MIN, YEAR_ERROR)
  .max(FLOW_YEAR_MAX, YEAR_ERROR)
  .nullable();

const sourceCount = z.number().int().min(0).max(FLOW_SOURCE_MAX);

// The messages are the web's (`flowPageUtils.ts`, v3.4.0).
export const flowFormSchema = z
  .object({
    name: z.string().trim().min(1, "Give this flow a name."),
    counts: z
      .object({
        discover: sourceCount,
        mix: sourceCount,
        trending: sourceCount,
        focus: sourceCount,
        newReleases: sourceCount,
        favorites: sourceCount,
      })
      .refine((counts) => MIX_SOURCES.some((source) => counts[source] > 0), {
        message: "Add tracks from at least one source.",
      }),
    deepDive: z.boolean(),
    recentListening: z.boolean(),
    recordHistory: z.boolean(),
    autoDownload: z.boolean(),
    showInLibrary: z.boolean(),
    yearFrom: yearBound,
    yearTo: yearBound,
    tags: z.array(z.string()),
    excludeTags: z.array(z.string()),
    relatedArtists: z.array(z.string()),
    scheduleDays: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Pick at least one day to refresh on."),
    scheduleTime: z.string().regex(/^\d{2}:\d{2}$/, "Invalid time"),
  })
  .superRefine((values, ctx) => {
    // Aurral answers 400 for Artists and Tags with nothing to search from.
    if (
      values.counts.focus > 0 &&
      !values.recentListening &&
      values.tags.length === 0 &&
      values.relatedArtists.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["relatedArtists"],
        message:
          "Artists and Tags needs an artist, a tag under Filters, or recent listening.",
      });
    }
    // Aurral swaps an inverted range instead of rejecting it, which silently
    // saves a range the user did not ask for. Reject it here.
    if (
      values.yearFrom != null &&
      values.yearTo != null &&
      values.yearFrom > values.yearTo
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["yearTo"],
        message: "The second year can't be before the first.",
      });
    }
  });

export type FlowFormSchema = z.infer<typeof flowFormSchema>;
