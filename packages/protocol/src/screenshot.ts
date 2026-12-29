import { z } from "zod";

/**
 * Screenshot shapes as they cross the wire.
 *
 * These mirror the types in `@cappa/core`, but are declared independently on
 * purpose: this package must stay installable by a browser client that has no
 * business pulling in `playwright-core` or native diff bindings. A type-level
 * compatibility assertion in `screenshot.test.ts` fails the build if the two
 * definitions drift apart.
 */

export const screenshotCategorySchema = z.enum([
  "new",
  "deleted",
  "changed",
  "passed",
]);

export type ScreenshotCategory = z.infer<typeof screenshotCategorySchema>;

export const diffMetadataSchema = z.object({
  numDiffPixels: z.number(),
  percentDifference: z.number(),
  /**
   * Structured diff interpretation, carried opaquely.
   *
   * Its shape is owned by the diff engine (`@blazediff/core-native`'s
   * `InterpretResult`) and changes with that dependency. Pinning it here would
   * make every diff-engine upgrade a breaking protocol change for no benefit,
   * so the protocol passes it through untouched and consumers that want to
   * render the detail narrow it with `InterpretResult` from `@cappa/core`.
   */
  interpretation: z.unknown().optional(),
});

export type DiffMetadata = z.infer<typeof diffMetadataSchema>;

/**
 * A judge's verdict on a changed screenshot, as `cappa agent check` applied it.
 *
 * Unlike the interpretation this is cappa's own shape, so it is described
 * rather than carried opaquely. `label` and `action` stay plain strings on the
 * wire so a newer engine adding a label does not make an older client reject
 * the whole screenshot list.
 */
export const agentReviewSchema = z.object({
  label: z.string(),
  headline: z.string(),
  rationale: z.array(z.string()),
  action: z.string(),
  // Engines since 0.18 only send `agent`; older ones also sent `heuristic`
  // labels guessed from diff signals, so the wire format still accepts it.
  source: z.enum(["heuristic", "agent"]),
  confidence: z.number().optional(),
  pending: z.boolean(),
  reviewedAt: z.string(),
});

export type AgentReview = z.infer<typeof agentReviewSchema>;

const screenshotBase = {
  id: z.string(),
  name: z.string(),
  approved: z.boolean().optional(),
  /**
   * The capture task that produced this screenshot.
   *
   * Described here because it is the only way a client can re-capture one
   * screenshot: `startRun` accepts task ids, and a screenshot's `name` is not
   * one — Storybook writes `example/button/primary` for the task
   * `example-button--primary`. Optional because the engine can only know it for
   * screenshots captured since the capture manifest existed, so a client must
   * treat its absence as "not re-capturable" rather than substituting `name`.
   */
  taskId: z.string().optional(),
  /** Plugin that owns `taskId`. Absent whenever `taskId` is. */
  plugin: z.string().optional(),
  /**
   * Image pixels per CSS pixel of the actual / expected PNG. Absent means 1.
   * A client shows an image at its size divided by this, and two different
   * ratios on one screenshot mean the baseline predates a scale change.
   */
  actualPixelRatio: z.number().positive().optional(),
  expectedPixelRatio: z.number().positive().optional(),
  /**
   * OS and browser build each PNG was rendered with, e.g.
   * `linux chromium/159.0.8154.112`. Sent together, and only when a changed
   * screenshot's baseline was rendered somewhere else.
   */
  actualEnvironment: z.string().optional(),
  expectedEnvironment: z.string().optional(),
  /**
   * Neighbours in the full, unfiltered list, so the UI can walk every
   * screenshot with the arrow keys regardless of the current filter.
   *
   * Computed by the server rather than the engine — but they must be described
   * here, or a client parsing a response would silently drop them.
   */
  next: z.string().optional(),
  prev: z.string().optional(),
};

export const newScreenshotSchema = z.object({
  ...screenshotBase,
  category: z.literal("new"),
  actualPath: z.string(),
});

export const deletedScreenshotSchema = z.object({
  ...screenshotBase,
  category: z.literal("deleted"),
  expectedPath: z.string(),
});

export const changedScreenshotSchema = z.object({
  ...screenshotBase,
  category: z.literal("changed"),
  actualPath: z.string(),
  expectedPath: z.string(),
  diffPath: z.string(),
  diffMeta: diffMetadataSchema.optional(),
  review: agentReviewSchema.optional(),
});

export const passedScreenshotSchema = z.object({
  ...screenshotBase,
  category: z.literal("passed"),
  actualPath: z.string(),
  expectedPath: z.string(),
});

/**
 * The changed variant on its own.
 *
 * Exported because the review UI's comparison views only ever render a changed
 * screenshot, and typing them on the full union would force a narrow at every
 * call site.
 */
export type ChangedScreenshot = z.infer<typeof changedScreenshotSchema>;

export const screenshotSchema = z.discriminatedUnion("category", [
  newScreenshotSchema,
  deletedScreenshotSchema,
  changedScreenshotSchema,
  passedScreenshotSchema,
]);

export type Screenshot = z.infer<typeof screenshotSchema>;

export const screenshotQuerySchema = z.object({
  search: z.string().optional(),
  category: screenshotCategorySchema.optional(),
});

export type ScreenshotQuery = z.infer<typeof screenshotQuerySchema>;

export const approveRequestSchema = z.object({
  names: z.array(z.string()).min(1, "names must be a non-empty array"),
});

export type ApproveRequest = z.infer<typeof approveRequestSchema>;

export const approveResultSchema = z.object({
  approved: z.array(z.string()),
  errors: z.array(z.object({ name: z.string(), error: z.string() })),
});

export type ApproveResult = z.infer<typeof approveResultSchema>;
