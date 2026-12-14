import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    sdk: "src/web/sdk.ts",
    index: "src/index.ts",
    "server/index": "src/server/index.ts",
  },
  format: ["esm"],
  target: "node24",
  clean: true,
  dts: { entry: { index: "src/index.ts" } },
});
