#!/usr/bin/env node
/** Cross-platform wrapper around PenguinHarness's `scripts/gen-ifaces.mjs` for workspace plugins. */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const harnessRoot = process.env.PENGUIN_HARNESS || path.resolve(repoRoot, "..", "penguin-harness");
const genScript = path.join(harnessRoot, "scripts", "gen-ifaces.mjs");

execFileSync(process.execPath, [genScript, "--project", "tsconfig.json", "--out", "ifaces.json"], {
  stdio: "inherit",
});
