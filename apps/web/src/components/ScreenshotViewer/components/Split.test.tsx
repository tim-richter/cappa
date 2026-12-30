import type { ChangedScreenshot } from "@cappa/protocol";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Split } from "./Split";

const IMAGE_SRC = `data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'></svg>",
)}`;

const screenshot: ChangedScreenshot = {
  id: "1",
  name: "Button",
  category: "changed",
  expectedPath: IMAGE_SRC,
  actualPath: IMAGE_SRC,
  diffPath: IMAGE_SRC,
};

/** Render the split view with its divider focused, at the initial 50%. */
const renderFocused = async () => {
  const screen = await render(<Split screenshot={screenshot} />);
  const divider = screen.getByRole("slider", { name: "Split position" });
  (divider.element() as HTMLElement).focus();
  return { screen, divider };
};

describe("Split divider", () => {
  it("exposes its position as a slider", async () => {
    const { divider } = await renderFocused();

    await expect.element(divider).toHaveAttribute("aria-valuemin", "0");
    await expect.element(divider).toHaveAttribute("aria-valuemax", "100");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "50");
  });

  it.each([
    ["{ArrowRight}", "55"],
    ["{ArrowUp}", "55"],
    ["{ArrowLeft}", "45"],
    ["{ArrowDown}", "45"],
    ["{Home}", "0"],
    ["{End}", "100"],
  ])("%s moves it to %s%%", async (key, position) => {
    const { divider } = await renderFocused();

    await userEvent.keyboard(key);

    await expect.element(divider).toHaveAttribute("aria-valuenow", position);
  });

  it("stops at both ends", async () => {
    const { divider } = await renderFocused();

    await userEvent.keyboard("{End}{ArrowRight}");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "100");

    await userEvent.keyboard("{Home}{ArrowLeft}");
    await expect.element(divider).toHaveAttribute("aria-valuenow", "0");
  });

  it("reveals the after image up to the divider", async () => {
    const { screen } = await renderFocused();

    await userEvent.keyboard("{ArrowRight}");

    const after = screen.getByAltText("After").element().parentElement;
    await expect.poll(() => after?.style.clipPath).toContain("45%");
  });
});
