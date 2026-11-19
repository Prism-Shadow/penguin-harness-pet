import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
      "server/index": "src/server/index.ts",
    },
    format: ["esm"],
    target: "node24",
    clean: true,
  },
  {
    entry: {
      "web/index": "src/web/index.ts",
    },
    format: ["esm"],
    target: "es2022",
    platform: "browser",
    external: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "@prismshadow/penguin-ui",
      "@prismshadow/penguin-core",
      "@prismshadow/penguin-core/plugin",
    ],
    clean: false,
  },
]);
