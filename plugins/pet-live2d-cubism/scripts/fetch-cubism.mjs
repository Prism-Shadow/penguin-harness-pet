#!/usr/bin/env node
/**
 * Fetches the official Cubism SDK for Web into `vendor/cubism/`, where `src/web/pet-model.ts`
 * (via `/api/plugins/@penguinharness/pet-live2d-cubism/vendor/*`) resolves it. Nothing the
 * script puts there is committed: the SDK's Core is Live2D's proprietary build and its
 * Framework lives under the Live2D Open Software License — both travel under their own
 * terms, from the official download, on the operator's machine.
 *
 * What lands in `vendor/cubism/`:
 *
 *   - `live2dcubismcore.js` — the Core, copied verbatim from the release: a global script
 *     that defines `Live2DCubismCore` (`src/web/pet-model.ts` loads it with a script tag);
 *   - `framework.js` — the Framework COMPILED, in one ES module, by esbuild from the
 *     release's TypeScript sources: the release ships sources only, so the old re-export
 *     shim pointed at files that do not exist. The entry that lists the classes this
 *     driver uses is right here in the script (see ENTRY below) and is compiled through
 *     esbuild's stdin, so no generated file carries it;
 *   - the Core's and the Framework's licences and the release's notices, copied beside
 *     them: compiled artifacts travel with their terms;
 *   - `.pinned-sha256` — the marker naming the archive everything came from.
 *
 * The archive is pinned: the URL below names one release, and its SHA-256 is checked
 * before anything is unpacked, so what runs here is the release the adapter was written
 * against and not whatever the CDN serves that day. A version bump is a new line here AND
 * a pass of the adapter's checks (docs in the README), not a silent float.
 *
 * esbuild resolves from the repository root's devDependencies (Node walks up from this
 * package to find it) — no dependency of this plugin's own, and nothing the browser runs.
 *
 * `--check` verifies without downloading (CI): the artifacts must already be there and
 * carry the marker naming the pinned release, or the step fails.
 * `--ensure` checks first and exits 0 when `vendor/cubism` already matches the pin, or
 * fetches and compiles it when absent or stale.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";

/** One pinned release of the Cubism SDK for Web. Bump with care, per the header. */
const PIN = {
  // Live2D's download page serves this as `CubismSdkForWeb-5-r.5.zip`; the URL is what the
  // page's button resolved to when this pin was written (the CDN keeps old versions).
  url: "https://cubism.live2d.com/sdk-web/bin/CubismSdkForWeb-5-r.5.zip",
  sha256: "67064a7fb1812cf502f5c4a03bfe12cc638c75a621bb4acf06bb28763df06ba0", // recorded by --pin
};

/** The Framework's public surface, as `src/web/pet-model.ts` uses it — TypeScript, compiled. */
const ENTRY = `// Compiled by scripts/fetch-cubism.mjs through esbuild's stdin: the classes the pet's
// Cubism driver uses, re-exported from the release's TypeScript sources. This file is the
// compiler's entry, not a delivered artifact.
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

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.resolve(here, "..", "vendor");
const cubism = path.join(vendor, "cubism");
const release = "CubismSdkForWeb-5-r.5";
const sdkRoot = path.join(vendor, "sdk", release);

const mode = process.argv[2] ?? "fetch";

if (mode === "--pin") {
  // Record a pin: download, hash, rewrite this script's PIN block. One command per bump.
  const tmp = path.join(vendor, "sdk.zip");
  await mkdir(vendor, { recursive: true });
  execFileSync("curl", ["-fSL", "-o", tmp, PIN.url], { stdio: "inherit" });
  const bytes = await readFile(tmp);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const source = await readFile(new URL(import.meta.url), "utf8");
  await writeFile(
    new URL(import.meta.url),
    source.replace('sha256: "", // filled by --pin', `sha256: "${sha256}", // recorded by --pin`),
  );
  console.log(`pinned: ${sha256}`);
  process.exit(0);
}

async function checkPinned() {
  const required = [
    ".pinned-sha256",
    "live2dcubismcore.js",
    "framework.js",
    "shaders",
    "Core-LICENSE.md",
    "Framework-LICENSE.md",
    "NOTICE.md",
  ];
  for (const entry of required) {
    if (!existsSync(path.join(cubism, entry))) {
      return {
        ok: false,
        reason:
          "vendor/cubism is absent or incomplete — run `node scripts/fetch-cubism.mjs` first",
      };
    }
  }
  const marker = path.join(cubism, ".pinned-sha256");
  const recorded = (await readFile(marker, "utf8")).trim();
  if (recorded !== PIN.sha256) {
    return { ok: false, reason: `vendor is ${recorded}, the pin says ${PIN.sha256} — refetch` };
  }
  return { ok: true, recorded };
}

if (mode === "--check") {
  // What this checks: the artifacts pet-model.ts resolves (the Core and the compiled
  // Framework) are there, and the marker records the release this script pins. Their
  // contents are covered by the pin — the marker names the archive they were built from.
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

// fetch (default)
if (PIN.sha256 === "") {
  console.error("the pin carries no sha256 — run `node scripts/fetch-cubism.mjs --pin` first");
  process.exit(1);
}

await rm(vendor, { recursive: true, force: true });
await mkdir(cubism, { recursive: true });
const tmp = path.join(vendor, "sdk.zip");
execFileSync("curl", ["-fSL", "-o", tmp, PIN.url], { stdio: "inherit" });

const bytes = await readFile(tmp);
const sha256 = createHash("sha256").update(bytes).digest("hex");
if (sha256 !== PIN.sha256) {
  console.error(`the archive is ${sha256}, the pin says ${PIN.sha256} — refusing to unpack`);
  process.exit(1);
}

// Unzip with the system tool (no dependency to carry): the SDK's zip holds Framework/,
// Core/ and Shaders/ beside a Samples tree this driver does not use and is not unpacked.
execFileSync("unzip", ["-q", tmp, "-d", path.join(vendor, "sdk")], { stdio: "inherit" });

// The Core: copied verbatim — it is a global script and pet-model.ts loads it with one.
await copyFile(
  path.join(sdkRoot, "Core", "live2dcubismcore.js"),
  path.join(cubism, "live2dcubismcore.js"),
);

// The Framework: compiled from the release's TypeScript sources into one ES module —
// the release ships sources only, so a re-export shim has nothing to point at.
await build({
  stdin: {
    contents: ENTRY,
    // The ENTRY's relative specifiers resolve inside the release's Framework sources.
    resolveDir: path.join(sdkRoot, "Framework", "src"),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  target: "es2022",
  outfile: path.join(cubism, "framework.js"),
  logLevel: "warning",
});

// The Framework's shaders are external files in this release: copied beside the compiled
// bundle, under the same served tree, at the path the adapter passes to loadShaders.
execFileSync(
  "cp",
  ["-r", path.join(sdkRoot, "Framework", "Shaders", "WebGL"), path.join(cubism, "shaders")],
  { stdio: "inherit" },
);

// The compiled artifacts travel with their terms, copied from the release they came from.
await copyFile(path.join(sdkRoot, "Core", "LICENSE.md"), path.join(cubism, "Core-LICENSE.md"));
await copyFile(
  path.join(sdkRoot, "Framework", "LICENSE.md"),
  path.join(cubism, "Framework-LICENSE.md"),
);
await copyFile(path.join(sdkRoot, "NOTICE.md"), path.join(cubism, "NOTICE.md"));

await writeFile(path.join(cubism, ".pinned-sha256"), `${sha256}\n`);
await rm(tmp, { force: true });
await rm(path.join(vendor, "sdk"), { recursive: true, force: true });

console.log(`cubism sdk fetched and pinned: ${sha256}`);
console.log("The Core's licence (Live2D Proprietary Software License) and the Framework's");
console.log("(Live2D Open Software License) sit beside the artifacts they cover.");
