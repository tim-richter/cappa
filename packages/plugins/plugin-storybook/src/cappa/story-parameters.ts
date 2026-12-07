import type { Page } from "playwright-core";
import type { ScreenshotOptionsStorybook } from "../types";

/**
 * How a story's `cappa` parameters reached the plugin, or why they did not.
 *
 * - `reported` — the addon's decorator sent them.
 * - `missing-addon` — Storybook rendered the story but the decorator never ran:
 *   the addon is not registered (with `definePreview`, it has to be listed in
 *   the preview's `addons`, not only in `main.ts`).
 * - `render-error` — Storybook showed an error or "no preview" instead of the
 *   story, which can happen before decorators run, so nothing is known about
 *   the addon.
 * - `timeout` — neither happened within the timeout.
 */
export type StoryParametersStatus =
  | "reported"
  | "missing-addon"
  | "render-error"
  | "timeout";

export interface StoryParametersResult {
  parameters: ScreenshotOptionsStorybook;
  status: StoryParametersStatus;
}

/**
 * How long a story has to be on screen without the decorator having run
 * before it counts as missing. Every renderer calls the story function — and
 * with it the decorators — before or while it shows the story, so this only
 * absorbs renderers that flip Storybook's body class first.
 */
export const MISSING_ADDON_GRACE_MS = 300;

/**
 * Runs in the page: what Storybook is showing once it is no longer preparing
 * the story, or `false` while it still is, or while cappa's decorator has run
 * (its parameters are then on their way and win the race).
 */
export function storyRenderState(graceMs: number) {
  const w = window as any;
  if (w.__cappa_screenshot) return false;
  const classes = document.body?.classList;
  if (!classes) return false;
  const state = classes.contains("sb-show-errordisplay")
    ? "error"
    : classes.contains("sb-show-nopreview")
      ? "nopreview"
      : classes.contains("sb-show-main")
        ? "main"
        : null;
  if (!state) return false;
  if (state !== "main") return state;
  w.__cappa_shown_at ??= performance.now();
  return performance.now() - w.__cappa_shown_at >= graceMs ? state : false;
}

/**
 * Waits for the parameters the cappa decorator reports for the story that is
 * loading in `page`, without hanging on a story the decorator never runs for.
 */
export async function waitForStoryParameters(
  page: Page,
  reported: Promise<ScreenshotOptionsStorybook>,
  timeoutMs: number,
): Promise<StoryParametersResult> {
  let settled = false;

  const fromDecorator = reported.then(
    (parameters): StoryParametersResult => ({
      parameters: parameters ?? {},
      status: "reported",
    }),
  );

  const fromPage = page
    .waitForFunction(storyRenderState, MISSING_ADDON_GRACE_MS, {
      timeout: timeoutMs,
    })
    .then(async (handle): Promise<StoryParametersResult> => {
      const state = await handle?.jsonValue?.();
      return {
        parameters: {},
        status: state === "main" ? "missing-addon" : "render-error",
      };
    })
    .catch((): Promise<StoryParametersResult> | StoryParametersResult =>
      // A navigation or a closed page also rejects; only a real timeout,
      // while nothing else has answered, means the story never showed up.
      settled ? new Promise(() => {}) : { parameters: {}, status: "timeout" },
    );

  try {
    return await Promise.race([fromDecorator, fromPage]);
  } finally {
    settled = true;
  }
}
