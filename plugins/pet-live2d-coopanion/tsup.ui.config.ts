/**
 * Builds the driver's browser half — `ui/figure.ts` — into `ui/figure.js`, the module the
 * pet's page imports (`GET /api/plugins/<package>/ui/figure.js`). It stays at `ui/`'s top
 * level, not `ui/dist/`: its own imports resolve relative to `ui/`, and everything the
 * figure loads — the pack's manifest, entry and kit — comes from this package's own route
 * at run time, nothing fetched or vendored at build time. The page's cross-package import
 * names this path. `clean: false` — the directory holds sources and served files, not only
 * builds.
 */
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["ui/figure.ts"],
  format: ["esm"],
  target: "es2022",
  outDir: "ui",
  clean: false,
});
