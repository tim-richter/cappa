import { fn, userEvent, within } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./Button";

// CSF Next: `parameters.cappa` is type-checked through the cappa addon in
// .storybook/preview.ts.
const meta = preview.meta({
  title: "Example/Button",
  component: Button,
  parameters: {
    // Optional parameter to center the component in the Canvas. More info: https://storybook.js.org/docs/configure/story-layout
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    backgroundColor: { control: "color" },
  },
  args: { onClick: fn() },
});

export const Primary = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
  },
  args: {
    primary: true,
    label: "Button",
  },
  parameters: {
    cappa: {
      viewport: {
        width: 200,
        height: 200,
      },
      variants: [
        {
          id: "small",
          label: "Small",
          options: {
            args: {
              size: "small",
            },
          },
        },
      ],
    },
  },
});

export const Secondary = meta.story({
  args: {
    label: "Button",
  },
});

export const Large = meta.story({
  args: {
    size: "large",
    label: "Button",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button"));
  },
});

export const Small = meta.story({
  args: {
    size: "small",
    label: "Button",
  },
  parameters: {
    cappa: {
      skip: true,
    },
  },
});
