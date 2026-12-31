import { describe, expect, it } from "vitest";
import { defineConfig } from "./config";
import type { Plugin, PluginDef } from "./plugin";

/**
 * Checked by `tsc`: a `@ts-expect-error` that is not needed is an error too.
 */

type Data = { theme: "light" | "dark" };
type Context = { count: number };

const typed: Plugin<{ url: string }, Data, Context> = (options) => ({
  name: "typed",
  description: "Uses every type parameter",
  discover: async () => [
    { id: "home", url: options?.url ?? "", data: { theme: "dark" } },
  ],
  initPage: async () => ({ count: 1 }),
  execute: async (task, _page, _tool, context) => {
    const theme: Data["theme"] | undefined = task.data?.theme;
    return { success: true, theme, count: context.count.toFixed() };
  },
  watch: {
    paths: [],
    resolve: (_file, tasks) => tasks.flatMap(({ data }) => data?.theme ?? []),
  },
});

const base = {
  name: "base",
  description: "",
  discover: async () => [{ id: "home", url: "" }],
};

describe("plugin types", () => {
  it("accept a plugin with types of its own in a config", () => {
    const config = defineConfig({ plugins: [typed, typed({ url: "/" })] });

    expect(config).toHaveProperty("plugins.length", 2);
  });

  it("let execute return nothing, or more than cappa reads", () => {
    const plugins: PluginDef[] = [
      { ...base, execute: async () => {} },
      { ...base, execute: async () => ({ skipped: true, reason: "later" }) },
      { ...base, execute: async () => ({ error: new Error("boom") }) },
    ];

    expect(plugins).toHaveLength(3);
  });

  it("reject a result cappa would misread", () => {
    const plugins: PluginDef[] = [
      // @ts-expect-error `success` is a boolean
      { ...base, execute: async () => ({ success: "no" }) },
      // @ts-expect-error a path belongs in `filepath`
      { ...base, execute: async () => "home.png" },
    ];

    expect(plugins).toHaveLength(2);
  });

  it("make a plugin say what its data and context are", () => {
    const plugin: PluginDef = {
      ...base,
      execute: async (task, _page, _tool, context) => {
        // @ts-expect-error `data` is unknown
        task.data?.theme;
        // @ts-expect-error so is the context
        context.count;
      },
    };

    expect(plugin.name).toBe("base");
  });

  it("reject task data of another type", () => {
    const plugin: PluginDef<Data> = {
      ...base,
      // @ts-expect-error not a theme
      discover: async () => [{ id: "a", url: "", data: { theme: "blue" } }],
      execute: async () => {},
    };

    expect(plugin.name).toBe("base");
  });
});
