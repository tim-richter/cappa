import type { Screenshot } from "@cappa/core";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { mockAgentReview } from "@/mocks/review";
import { List } from "./List";

const screenshots: Screenshot[] = [
  {
    id: "1",
    name: "Screenshot One",
    category: "new",
    actualPath: "/actual1.png",
  },
  {
    id: "2",
    name: "Screenshot Two",
    category: "changed",
    actualPath: "/actual2.png",
    expectedPath: "/expected2.png",
    diffPath: "/diff2.png",
  },
];

function renderList(props: Partial<React.ComponentProps<typeof List>> = {}) {
  return render(
    <MemoryRouter>
      <List screenshots={screenshots} {...props} />
    </MemoryRouter>,
  );
}

function SelectableList({
  onSelectionChange,
}: {
  onSelectionChange?: (ids: Set<string>) => void;
}) {
  const [selectedIds, setSelectedIds] = useState(new Set<string>());
  return (
    <List
      screenshots={screenshots}
      showCheckboxes
      selection={{
        selectedIds,
        onSelectionChange: (ids) => {
          setSelectedIds(ids);
          onSelectionChange?.(ids);
        },
      }}
    />
  );
}

function renderSelectableList(onSelectionChange?: (ids: Set<string>) => void) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route
          path="/"
          element={<SelectableList onSelectionChange={onSelectionChange} />}
        />
        <Route path="/screenshots/:id" element={<p>Detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("List", () => {
  it("renders all screenshot names", async () => {
    const screen = await renderList();
    await expect.element(screen.getByText("Screenshot One")).toBeVisible();
    await expect.element(screen.getByText("Screenshot Two")).toBeVisible();
  });

  it("renders links to screenshot detail pages", async () => {
    const { container } = await renderList();
    const links = container.querySelectorAll("a[href]");
    const hrefs = Array.from(links).map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/screenshots/1");
    expect(hrefs).toContain("/screenshots/2");
  });

  it("renders a header row with Name column", async () => {
    const { container } = await renderList();
    const th = container.querySelector("th");
    expect(th?.textContent?.trim()).toBe("Name");
  });

  it("has no Review column when nothing was reviewed", async () => {
    const { container } = await renderList();
    expect(container.querySelectorAll("th")).toHaveLength(1);
  });

  it("shows the agent verdict in a Review column", async () => {
    const reviewed = screenshots.map((s) =>
      s.category === "changed" ? { ...s, review: mockAgentReview } : s,
    );
    const screen = await renderList({ screenshots: reviewed });

    await expect.element(screen.getByText("Regression likely")).toBeVisible();
    const headers = Array.from(screen.container.querySelectorAll("th"), (th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual(["Name", "Review"]);
  });

  it("has no checkboxes outside select mode", async () => {
    const { container } = await renderList();
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
  });

  it("selects and deselects rows with a named checkbox", async () => {
    const screen = await renderSelectableList();
    const one = screen.getByRole("checkbox", { name: "Select Screenshot One" });
    const two = screen.getByRole("checkbox", { name: "Select Screenshot Two" });

    await userEvent.click(one);
    await expect.element(one).toBeChecked();
    await expect.element(two).not.toBeChecked();

    await userEvent.click(two);
    await userEvent.click(one);
    await expect.element(one).not.toBeChecked();
    await expect.element(two).toBeChecked();
  });

  it("keeps focus on the checkbox when toggled by keyboard", async () => {
    const screen = await renderSelectableList();
    const one = screen.getByRole("checkbox", { name: "Select Screenshot One" });

    (one.element() as HTMLElement).focus();
    await userEvent.keyboard(" ");
    await expect.element(one).toBeChecked();
    await expect.element(one).toHaveFocus();

    await userEvent.keyboard(" ");
    await expect.element(one).not.toBeChecked();
  });

  it("the name link still navigates in select mode", async () => {
    const onSelectionChange = vi.fn();
    const screen = await renderSelectableList(onSelectionChange);

    await userEvent.click(screen.getByRole("link", { name: "Screenshot One" }));

    await expect.element(screen.getByText("Detail page")).toBeVisible();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it("explains the empty category rather than saying 'No results.'", async () => {
    const screen = await renderList({ screenshots: [], category: "changed" });
    await expect
      .element(screen.getByText("No changed screenshots"))
      .toBeVisible();
    await expect
      .element(screen.getByText("Everything matches the baseline."))
      .toBeVisible();
  });

  it("falls back to uncategorised empty copy without a category", async () => {
    const screen = await renderList({ screenshots: [] });
    await expect.element(screen.getByText("No screenshots")).toBeVisible();
  });

  it("table has expected number of rows for screenshots", async () => {
    const screen = await renderList();
    const rows = await screen.getByRole("row").elements();
    // header row + one row per screenshot
    expect(rows.length).toBe(screenshots.length + 1);
  });
});
