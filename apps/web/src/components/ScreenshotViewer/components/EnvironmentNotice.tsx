import { TriangleAlert } from "lucide-react";

const OS_LABELS: Record<string, string> = {
  linux: "Linux",
  macos: "macOS",
  windows: "Windows",
};

/** `linux chromium/159.0.1` → `Linux, Chromium 159.0.1` */
function formatEnvironment(environment: string) {
  const [os = "", browser = ""] = environment.split(" ");
  const [name = "", version = ""] = browser.split("/");
  return `${OS_LABELS[os] ?? os}, ${name.charAt(0).toUpperCase()}${name.slice(1)} ${version}`;
}

/**
 * Why a changed screenshot may not be a real change: its baseline was rendered
 * on another OS or by another browser build.
 */
export function EnvironmentNotice({
  expected,
  actual,
}: {
  expected: string;
  actual: string;
}) {
  return (
    <section
      aria-label="Rendered in different environments"
      className="mb-4 flex gap-3 rounded-lg border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-medium">
          Baseline rendered on {formatEnvironment(expected)}, this screenshot on{" "}
          {formatEnvironment(actual)}
        </p>
        <p className="mt-1 opacity-90">
          Text and shadows differ between them, so this may not be a real
          change. Render both in one place, or approve again after a browser
          update.
        </p>
      </div>
    </section>
  );
}
