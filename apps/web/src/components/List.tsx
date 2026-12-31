import type { Screenshot, ScreenshotCategory } from "@cappa/protocol";
import type { RowSelectionState, Updater } from "@tanstack/react-table";
import { Checkbox } from "@ui/components/checkbox";
import { Link } from "react-router";
import { AgentVerdictBadge } from "./AgentVerdictBadge";
import { DataTable, type DataTableColumnDef } from "./DataTable";
import { EmptyState } from "./EmptyState";

export interface ScreenshotListSelectionProps {
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
}

interface ListProps {
  screenshots: Screenshot[];
  /** Only used to pick the empty-state copy; rows carry their own category. */
  category?: ScreenshotCategory;
  selection?: ScreenshotListSelectionProps;
  showCheckboxes?: boolean;
}

// Defined once: a cell renderer recreated on every render is a new component to
// React, and remounting the checkbox would drop keyboard focus on each toggle.
const selectColumn: DataTableColumnDef<Screenshot> = {
  id: "select",
  header: () => <span className="sr-only">Select</span>,
  cell: ({ row }) => (
    <Checkbox
      checked={row.getIsSelected()}
      onCheckedChange={(checked) => row.toggleSelected(checked === true)}
      aria-label={`Select ${row.original.name}`}
    />
  ),
};

const nameColumn: DataTableColumnDef<Screenshot> = {
  accessorKey: "name",
  header: "Name",
  cell: ({ row }) => (
    <Link
      className="text-card-foreground hover:underline"
      to={`/screenshots/${row.original.id}`}
    >
      {row.original.name}
    </Link>
  ),
};

const reviewColumn: DataTableColumnDef<Screenshot> = {
  id: "review",
  header: "Review",
  cell: ({ row }) =>
    row.original.category === "changed" && row.original.review ? (
      <AgentVerdictBadge review={row.original.review} />
    ) : null,
};

export const List = ({
  screenshots,
  category,
  selection,
  showCheckboxes = false,
}: ListProps) => {
  const canSelect = showCheckboxes && selection;
  const rowSelection: RowSelectionState = canSelect
    ? Object.fromEntries(
        screenshots
          .filter((s) => selection.selectedIds.has(s.id))
          .map((s) => [s.id, true]),
      )
    : {};

  const columns: DataTableColumnDef<Screenshot>[] = canSelect
    ? [selectColumn, nameColumn]
    : [nameColumn];

  // Only when there is something to show: an empty column on every page of
  // a project that never ran `cappa agent check` is noise.
  if (
    screenshots.some((s) => s.category === "changed" && s.review !== undefined)
  ) {
    columns.push(reviewColumn);
  }

  return (
    <DataTable
      columns={columns}
      data={screenshots}
      getRowId={(row) => row.id}
      empty={<EmptyState category={category} className="border-none" />}
      rowSelection={canSelect ? rowSelection : undefined}
      onRowSelectionChange={
        canSelect && selection
          ? (
              updaterOrValue: Updater<RowSelectionState> | RowSelectionState,
            ) => {
              const next =
                typeof updaterOrValue === "function"
                  ? updaterOrValue(rowSelection)
                  : updaterOrValue;
              selection.onSelectionChange(
                new Set(screenshots.filter((s) => next[s.id]).map((s) => s.id)),
              );
            }
          : undefined
      }
    />
  );
};
