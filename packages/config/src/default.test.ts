import { defineConfig, type UserConfig } from "@cappa/core";
import { initLogger } from "@cappa/logger";
import { expect, it } from "vitest";
import { defaultConfig } from "./default";
import { getConfig } from "./getConfig";

/** The config `cappa init` writes, as an object. */
const load = (source: string): UserConfig =>
  new Function(
    "defineConfig",
    source.replace(/^import .*$/m, "").replace("export default", "return"),
  )(defineConfig);

it("writes a config that changes no default", async () => {
  initLogger(0);
  const resolve = (config: UserConfig) =>
    getConfig({ config, filepath: "./cappa.config.ts" });

  expect(await resolve(load(defaultConfig))).toEqual(await resolve({}));
});
