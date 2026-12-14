import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    web: "src/web/driver.ts",
    index: "src/index.ts",
    "server/index": "src/server/index.ts",
  },
  format: ["esm"],
  target: "node24",
  clean: true,
  dts: { entry: { web: "src/web/driver.ts" }, resolve: ["@penguinharness/live2d"] },
});
