import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { Screenshot } from "@/pages/Screenshot";
import { server } from "../../test/setup";
import { renderPageWithRoute } from "../../test/utils";

const image = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";

const openChanged = (environments: Record<string, string>) => {
  server.use(
    http.get("/api/screenshots/:id", () =>
      HttpResponse.json({
        id: "9",
        name: "elsewhere",
        category: "changed",
        expectedPath: image,
        actualPath: image,
        diffPath: image,
        ...environments,
      }),
    ),
  );
  return renderPageWithRoute(
    "/screenshots/:id",
    "/screenshots/9",
    <Screenshot />,
  );
};

describe("render environment", () => {
  it("says when the baseline was rendered somewhere else", async () => {
    const screen = await openChanged({
      expectedEnvironment: "macos chromium/150.0.1.2",
      actualEnvironment: "linux chromium/159.0.3.4",
    });

    await expect
      .element(
        screen.getByText(
          "Baseline rendered on macOS, Chromium 150.0.1.2, this screenshot on Linux, Chromium 159.0.3.4",
        ),
      )
      .toBeVisible();
  });

  it("stays quiet when the environments are not reported", async () => {
    const screen = await openChanged({});
    await expect
      .element(screen.getByRole("heading", { name: "elsewhere" }))
      .toBeVisible();
    expect(
      screen
        .getByRole("region", { name: "Rendered in different environments" })
        .query(),
    ).toBeNull();
  });
});
