import type { ChangedScreenshot } from "@cappa/protocol";
import { Slider } from "@ui/components/slider";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Overlay } from "./Overlay";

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

describe("Overlay", () => {
  it("names the slider that controls the opacity", async () => {
    const screen = await render(<Overlay screenshot={screenshot} />);
    const slider = screen.getByRole("slider", {
      name: "Overlay opacity (before/after)",
    });

    await expect.element(slider).toHaveAttribute("aria-valuenow", "50");

    (slider.element() as HTMLElement).focus();
    await userEvent.keyboard("{End}");

    await expect
      .element(screen.getByRole("img", { name: "After" }))
      .toHaveStyle({ opacity: "1" });
  });
});

describe("Slider", () => {
  it("names its thumb by another element", async () => {
    const screen = await render(
      <>
        <span id="volume">Volume</span>
        <Slider aria-labelledby="volume" defaultValue={[20]} />
      </>,
    );

    await expect
      .element(screen.getByRole("slider", { name: "Volume" }))
      .toBeInTheDocument();
  });

  it("keeps the thumbs of a range apart", async () => {
    const screen = await render(
      <Slider aria-label="Price" defaultValue={[20, 80]} />,
    );

    await expect
      .element(screen.getByRole("slider", { name: "Minimum" }))
      .toHaveAttribute("aria-valuenow", "20");
    await expect
      .element(screen.getByRole("slider", { name: "Maximum" }))
      .toHaveAttribute("aria-valuenow", "80");
  });
});
