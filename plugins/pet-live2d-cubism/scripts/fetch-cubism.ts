#!/usr/bin/env node
/**
 * Fetches the official Cubism SDK for Web into `vendor/cubism/`, where `src/web/pet-model.ts`
 * (via `/api/plugins/@penguinharness/pet-live2d-cubism/vendor/*`) resolves it. Nothing written
 * there is committed: Core is Live2D's proprietary build and Framework is under the Live2D Open
 * Software License.
 *
 * Modes:
 *   - default (fetch): download pinned archive, verify SHA-256 before unpack, compile Framework
 *   - `--check`: verify `vendor/cubism/` matches the pinned SHA-256 without downloading
 *   - `--ensure`: exit 0 if already matching the pin, otherwise fetch & compile
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const PIN = {
  url: "https://cubism.live2d.com/sdk-web/bin/CubismSdkForWeb-5-r.5.zip",
  sha256: "67064a7fb1812cf502f5c4a03bfe12cc638c75a621bb4acf06bb28763df06ba0",
  release: "CubismSdkForWeb-5-r.5",
} as const;

const ENTRY = `// Compiled by scripts/fetch-cubism.ts via esbuild stdin.
export { CubismFramework, LogLevel } from "./live2dcubismframework";
export { CubismModelSettingJson } from "./cubismmodelsettingjson";
export { CubismMoc } from "./model/cubismmoc";
export { CubismRenderer_WebGL } from "./rendering/cubismrenderer_webgl";
export { CubismPhysics } from "./physics/cubismphysics";
export { CubismPose } from "./effect/cubismpose";
export { CubismExpressionMotion } from "./motion/cubismexpressionmotion";
export { CubismExpressionMotionManager } from "./motion/cubismexpressionmotionmanager";
export { CubismMatrix44 } from "./math/cubismmatrix44";
`;

const REQUIRED_FILES = [
  ".pinned-sha256",
  "live2dcubismcore.js",
  "framework.js",
  "shaders",
  "Core-LICENSE.md",
  "Framework-LICENSE.md",
  "NOTICE.md",
] as const;

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.resolve(here, "..", "vendor");
const cubism = path.join(vendor, "cubism");
const sdkRoot = path.join(vendor, "sdk", PIN.release);

async function checkPinned(): Promise<{ ok: true; recorded: string } | { ok: false; reason: string }> {
  for (const entry of REQUIRED_FILES) {
    if (!existsSync(path.join(cubism, entry))) {
      return {
        ok: false,
        reason: "vendor/cubism is absent or incomplete — run `node scripts/fetch-cubism.ts` first",
      };
    }
  }
  const recorded = (await readFile(path.join(cubism, ".pinned-sha256"), "utf8")).trim();
  if (recorded !== PIN.sha256) {
    return { ok: false, reason: `vendor is ${recorded}, pin says ${PIN.sha256} — refetch` };
  }
  return { ok: true, recorded };
}

function extractZip(zipFile: string, destDir: string): void {
  if (process.platform === "win32") {
    execFileSync("tar", ["-xf", zipFile, "-C", destDir], { stdio: "inherit" });
    return;
  }
  execFileSync("unzip", ["-q", zipFile, "-d", destDir], { stdio: "inherit" });
}

const mode = process.argv[2] ?? "fetch";

if (mode === "--check") {
  const status = await checkPinned();
  if (!status.ok) {
    console.error(status.reason);
    process.exit(1);
  }
  console.log(`vendor ok (${status.recorded})`);
  process.exit(0);
}

if (mode === "--ensure") {
  const status = await checkPinned();
  if (status.ok) {
    console.log(`vendor ok (${status.recorded})`);
    process.exit(0);
  }
}

await rm(vendor, { recursive: true, force: true });
await mkdir(cubism, { recursive: true });
const sdkExtractDir = path.join(vendor, "sdk");
await mkdir(sdkExtractDir, { recursive: true });

const res = await fetch(PIN.url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
if (!res.ok) {
  throw new Error(`Failed to download Cubism SDK (${res.status} ${res.statusText})`);
}
const bytes = Buffer.from(await res.arrayBuffer());
const sha256 = createHash("sha256").update(bytes).digest("hex");
if (sha256 !== PIN.sha256) {
  console.error(`the archive is ${sha256}, the pin says ${PIN.sha256} — refusing to unpack`);
  process.exit(1);
}

const tmpZip = path.join(vendor, "sdk.zip");
await writeFile(tmpZip, bytes);
extractZip(tmpZip, sdkExtractDir);

await copyFile(
  path.join(sdkRoot, "Core", "live2dcubismcore.js"),
  path.join(cubism, "live2dcubismcore.js"),
);

await build({
  stdin: {
    contents: ENTRY,
    resolveDir: path.join(sdkRoot, "Framework", "src"),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  target: "es2022",
  outfile: path.join(cubism, "framework.js"),
  logLevel: "warning",
});

await cp(path.join(sdkRoot, "Framework", "Shaders", "WebGL"), path.join(cubism, "shaders"), {
  recursive: true,
});

await copyFile(path.join(sdkRoot, "Core", "LICENSE.md"), path.join(cubism, "Core-LICENSE.md"));
await copyFile(
  path.join(sdkRoot, "Framework", "LICENSE.md"),
  path.join(cubism, "Framework-LICENSE.md"),
);
await copyFile(path.join(sdkRoot, "NOTICE.md"), path.join(cubism, "NOTICE.md"));

await writeFile(path.join(cubism, ".pinned-sha256"), `${sha256}\n`);
await rm(tmpZip, { force: true });
await rm(sdkExtractDir, { recursive: true, force: true });

console.log(`cubism sdk fetched and pinned: ${sha256}`);
