/**
 * Built-in downloadable model recipes and local model directory inspection for `@penguinharness/pet`.
 *
 * No third-party model assets or AGPL code are bundled with this package. Built-in entries are
 * official upstream download recipes fetched on demand into `~/.penguin/pet-models` (or
 * `PENGUIN_PET_MODELS_DIR`).
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type PetEngineId = "coopanion" | "cubism";
export type PetDriverId =
  | "@penguinharness/pet-live2d-coopanion"
  | "@penguinharness/pet-live2d-cubism";

const DRIVER_BY_ENGINE: Record<PetEngineId, PetDriverId> = {
  coopanion: "@penguinharness/pet-live2d-coopanion",
  cubism: "@penguinharness/pet-live2d-cubism",
};

export interface PetModelRecipe {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: PetEngineId;
  driver: PetDriverId;
  pack?: string;
  sampleDir?: string;
  sourceKey: "coopanion-tarball" | "cubism-sdk-zip";
  sourceLabel: string;
  sourceUrl: string;
  previewPageUrl: string;
  downloadUrl: string;
  sha256?: string;
  licenseNote: string;
}

export interface PetModelStatus {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: PetEngineId;
  driver: PetDriverId;
  pack?: string;
  sourceLabel: string;
  sourceUrl: string;
  previewPageUrl: string;
  licenseNote: string;
  installed: boolean;
  hasLocalThumb: boolean;
  localDir: string;
}

export interface DiscoveredCharacter {
  id: string;
  name: string;
  nameZh?: string;
  description: string;
  hasLocalThumb: boolean;
}

export interface ModelDirInspection {
  valid: boolean;
  engine: PetEngineId;
  driver: PetDriverId;
  dir: string;
  characters?: DiscoveredCharacter[];
  entryFile?: string;
  modelName?: string;
  hasPetModelJson?: boolean;
  message: string;
}

const COOPANION_TAG = "v0.2.27";
const COOPANION_TARBALL_URL = `https://github.com/Pal-AI-Lab/Coopanion/archive/refs/tags/${COOPANION_TAG}.tar.gz`;
const COOPANION_SOURCE_URL = "https://github.com/Pal-AI-Lab/Coopanion";
const COOPANION_WEB_TREE_URL = `https://github.com/Pal-AI-Lab/Coopanion/tree/${COOPANION_TAG}/packages/cortico-world-desktop-pet/web`;
const COOPANION_LICENSE = "AGPL-3.0 (code) · third-party art";

const CUBISM_SDK_URL = "https://cubism.live2d.com/sdk-web/bin/CubismSdkForWeb-5-r.5.zip";
const CUBISM_SDK_SHA256 = "67064a7fb1812cf502f5c4a03bfe12cc638c75a621bb4acf06bb28763df06ba0";
const CUBISM_SOURCE_URL = "https://www.live2d.com/en/sdk/download/web/";
const CUBISM_SAMPLE_PREVIEW_URL = "https://www.live2d.com/en/learn/sample/";
const CUBISM_LICENSE = "Live2D Free Material License";

function coopanionRecipe(
  id: string,
  name: string,
  nameZh: string,
  description: string,
  pack: string,
): PetModelRecipe {
  return {
    id,
    name,
    nameZh,
    description,
    engine: "Coopanion",
    engineId: "coopanion",
    driver: DRIVER_BY_ENGINE.coopanion,
    pack,
    sourceKey: "coopanion-tarball",
    sourceLabel: `Pal-AI-Lab/Coopanion ${COOPANION_TAG}`,
    sourceUrl: COOPANION_SOURCE_URL,
    previewPageUrl: `${COOPANION_WEB_TREE_URL}/${pack}`,
    downloadUrl: COOPANION_TARBALL_URL,
    licenseNote: COOPANION_LICENSE,
  };
}

function cubismRecipe(id: string, name: string, nameZh: string, sampleDir: string): PetModelRecipe {
  return {
    id,
    name,
    nameZh,
    description: "Live2D official sample",
    engine: "Live2D Cubism 5",
    engineId: "cubism",
    driver: DRIVER_BY_ENGINE.cubism,
    sampleDir,
    sourceKey: "cubism-sdk-zip",
    sourceLabel: "Live2D SDK 5-r.5",
    sourceUrl: CUBISM_SOURCE_URL,
    previewPageUrl: CUBISM_SAMPLE_PREVIEW_URL,
    downloadUrl: CUBISM_SDK_URL,
    sha256: CUBISM_SDK_SHA256,
    licenseNote: CUBISM_LICENSE,
  };
}

export const BUILTIN_MODEL_RECIPES: readonly PetModelRecipe[] = [
  coopanionRecipe("coopanion-whale", "Sakana", "大肥鱼", "Chibi whale girl", "whale"),
  coopanionRecipe("coopanion-little-gemini", "Little Gemini", "小哈基米", "Chibi cat girl", "little-gemini"),
  coopanionRecipe("coopanion-coo", "Coo", "Coo", "Minimalist C-shaped pet", "coo"),
  cubismRecipe("cubism-haru", "Haru", "小春", "Haru"),
  cubismRecipe("cubism-hiyori", "Hiyori", "日和", "Hiyori"),
  cubismRecipe("cubism-mao", "Mao", "真央", "Mao"),
];

export function defaultModelsRoot(): string {
  const fromEnv = process.env.PENGUIN_PET_MODELS_DIR?.trim();
  return fromEnv ? path.resolve(fromEnv) : path.join(os.homedir(), ".penguin", "pet-models");
}

export function localDirForRecipe(modelsRoot: string, recipe: PetModelRecipe): string {
  if (recipe.engineId === "coopanion") {
    return path.join(modelsRoot, "coopanion", "web");
  }
  return path.join(modelsRoot, "cubism", (recipe.sampleDir ?? recipe.id).toLowerCase());
}

export function isRecipeInstalled(modelsRoot: string, recipe: PetModelRecipe): boolean {
  const dir = localDirForRecipe(modelsRoot, recipe);
  if (!existsSync(dir)) return false;
  if (recipe.engineId === "coopanion") {
    const pack = recipe.pack ?? "";
    return (
      existsSync(path.join(dir, "kit", "body.js")) &&
      existsSync(pack ? path.join(dir, pack, "figure.json") : path.join(dir, "figure.json"))
    );
  }
  return existsSync(path.join(dir, "pet.model3.json"));
}

const PREVIEW_IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function isSafeRelativeThumb(rel: string): boolean {
  if (!rel || rel.startsWith("/") || rel.includes("\\")) return false;
  const segs = rel.split("/");
  if (!segs.every((s) => s !== "" && s !== "." && s !== "..")) return false;
  return path.extname(rel).toLowerCase() in PREVIEW_IMAGE_TYPES;
}

function resolveCoopanionWebDir(baseDir: string): string {
  const resolved = path.resolve(baseDir);
  const nestedWeb = path.join(resolved, "web");
  if (!existsSync(path.join(resolved, "kit")) && existsSync(path.join(nestedWeb, "kit"))) {
    return nestedWeb;
  }
  return resolved;
}

function readCoopanionFigure(packDir: string): {
  raw: Record<string, unknown>;
  relThumb: string;
  hasLocalThumb: boolean;
} | null {
  const manifestPath = path.join(packDir, "figure.json");
  if (!existsSync(manifestPath)) return null;
  try {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    if (typeof raw.entry !== "string" || typeof raw.export !== "string") return null;
    const relThumb = typeof raw.thumb === "string" ? raw.thumb.trim() : "";
    const hasLocalThumb =
      isSafeRelativeThumb(relThumb) && existsSync(path.join(packDir, relThumb));
    return { raw, relThumb, hasLocalThumb };
  } catch {
    return null;
  }
}

/**
 * Resolves a Coopanion pack's declared `thumb` image inside `packDir` safely (no traversal,
 * no symlink escape, image extensions only). Returns null if no declared thumbnail exists.
 */
export async function resolveCoopanionLocalThumb(
  baseDir: string,
  pack: string,
): Promise<{ file: string; contentType: string } | null> {
  if (!baseDir.trim()) return null;
  if (pack && (pack.includes("/") || pack.includes("\\") || pack === "." || pack === "..")) {
    return null;
  }
  const coopDir = resolveCoopanionWebDir(baseDir);
  const packDir = pack ? path.join(coopDir, pack) : coopDir;
  const figure = readCoopanionFigure(packDir);
  if (!figure?.hasLocalThumb) return null;

  try {
    const rootReal = await realpath(packDir);
    const thumbReal = await realpath(path.join(packDir, figure.relThumb));
    if (!thumbReal.startsWith(rootReal + path.sep)) return null;
    if (!(await stat(thumbReal)).isFile()) return null;
    const contentType = PREVIEW_IMAGE_TYPES[path.extname(thumbReal).toLowerCase()];
    return contentType ? { file: thumbReal, contentType } : null;
  } catch {
    return null;
  }
}

export function listModelCatalog(modelsRoot: string = defaultModelsRoot()): PetModelStatus[] {
  return BUILTIN_MODEL_RECIPES.map((recipe) => {
    const localDir = localDirForRecipe(modelsRoot, recipe);
    const installed = isRecipeInstalled(modelsRoot, recipe);
    const hasLocalThumb =
      installed &&
      recipe.engineId === "coopanion" &&
      Boolean(readCoopanionFigure(recipe.pack ? path.join(localDir, recipe.pack) : localDir)?.hasLocalThumb);
    return {
      id: recipe.id,
      name: recipe.name,
      nameZh: recipe.nameZh,
      description: recipe.description,
      engine: recipe.engine,
      engineId: recipe.engineId,
      driver: recipe.driver,
      ...(recipe.pack ? { pack: recipe.pack } : {}),
      sourceLabel: recipe.sourceLabel,
      sourceUrl: recipe.sourceUrl,
      previewPageUrl: recipe.previewPageUrl,
      licenseNote: recipe.licenseNote,
      installed,
      hasLocalThumb,
      localDir,
    };
  });
}

function displayText(field: unknown, fallback: string, prefer: "en" | "zh" = "en"): string {
  if (typeof field === "string" && field.trim()) return field.trim();
  if (typeof field === "object" && field !== null) {
    const rec = field as Record<string, unknown>;
    const order = prefer === "zh" ? (["zh", "en"] as const) : (["en", "zh"] as const);
    for (const key of order) {
      if (typeof rec[key] === "string" && rec[key].trim()) return rec[key].trim();
    }
  }
  return fallback;
}

function discoverCharacter(packDir: string, id: string, fallbackName: string): DiscoveredCharacter | null {
  const figure = readCoopanionFigure(packDir);
  if (!figure) return null;
  const nameFallback =
    typeof figure.raw.id === "string" && figure.raw.id.trim() ? figure.raw.id.trim() : fallbackName;
  const name = displayText(figure.raw.name, nameFallback, "en");
  const nameZh = displayText(figure.raw.name, name, "zh");
  return {
    id,
    name,
    ...(nameZh !== name ? { nameZh } : {}),
    description: displayText(figure.raw.about, ""),
    hasLocalThumb: figure.hasLocalThumb,
  };
}

/**
 * Inspects a local directory for Coopanion character packs or a Live2D Cubism 5 model pack.
 * Never mutates user directories.
 */
export async function inspectLocalModelDir(
  rawDir: string,
  engine?: PetEngineId,
): Promise<ModelDirInspection> {
  const fail = (
    eng: PetEngineId,
    dir: string,
    message: string,
    extra: Partial<ModelDirInspection> = {},
  ): ModelDirInspection => ({
    valid: false,
    engine: eng,
    driver: DRIVER_BY_ENGINE[eng],
    dir,
    message,
    ...extra,
  });

  const fallbackEngine: PetEngineId = engine ?? "coopanion";
  const trimmed = rawDir.trim();
  if (!trimmed) return fail(fallbackEngine, "", "Please enter a local folder path.");

  const resolved = path.resolve(trimmed);
  let dirStat;
  try {
    dirStat = await stat(resolved);
  } catch {
    return fail(fallbackEngine, resolved, `Folder does not exist: ${resolved}`);
  }
  if (!dirStat.isDirectory()) {
    return fail(fallbackEngine, resolved, `Path is not a directory: ${resolved}`);
  }

  let effectiveEngine: PetEngineId = fallbackEngine;
  if (!engine) {
    const entries = await readdir(resolved, { withFileTypes: true }).catch(() => []);
    effectiveEngine = entries.some((e) => e.isFile() && e.name.endsWith(".model3.json"))
      ? "cubism"
      : "coopanion";
  }

  if (effectiveEngine === "cubism") {
    const entries = await readdir(resolved, { withFileTypes: true });
    const modelFiles = entries
      .filter((e) => e.isFile() && e.name.endsWith(".model3.json"))
      .map((e) => e.name)
      .sort();
    const hasPetModelJson = modelFiles.includes("pet.model3.json");
    const entryFile = hasPetModelJson ? "pet.model3.json" : modelFiles[0];
    if (!entryFile) {
      return fail("cubism", resolved, "No .model3.json file found in this folder.");
    }
    try {
      const parsed = JSON.parse(await readFile(path.join(resolved, entryFile), "utf8")) as {
        FileReferences?: { Moc?: unknown };
      };
      if (typeof parsed.FileReferences?.Moc !== "string" || !parsed.FileReferences.Moc) {
        return fail("cubism", resolved, `${entryFile} is missing FileReferences.Moc.`, {
          entryFile,
          hasPetModelJson,
        });
      }
    } catch {
      return fail("cubism", resolved, `Could not parse ${entryFile} as JSON.`, {
        entryFile,
        hasPetModelJson,
      });
    }
    return {
      valid: true,
      engine: "cubism",
      driver: DRIVER_BY_ENGINE.cubism,
      dir: resolved,
      entryFile,
      modelName: entryFile.replace(/\.model3\.json$/i, "") || path.basename(resolved),
      hasPetModelJson,
      message: `Found Live2D model (${entryFile}).`,
    };
  }

  const coopDir = resolveCoopanionWebDir(resolved);
  const characters: DiscoveredCharacter[] = [];
  const rootChar = discoverCharacter(coopDir, "", path.basename(coopDir));
  if (rootChar) characters.push(rootChar);

  for (const entry of await readdir(coopDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const found = discoverCharacter(path.join(coopDir, entry.name), entry.name, entry.name);
    if (found) characters.push(found);
  }
  characters.sort((a, b) => a.id.localeCompare(b.id));

  if (characters.length === 0) {
    return fail("coopanion", coopDir, "No Coopanion character pack (figure.json) found in this folder.", {
      characters: [],
    });
  }

  return {
    valid: true,
    engine: "coopanion",
    driver: DRIVER_BY_ENGINE.coopanion,
    dir: coopDir,
    characters,
    message: `Found ${characters.length} character${characters.length === 1 ? "" : "s"}.`,
  };
}

export interface DownloadDeps {
  modelsRoot?: string;
  downloadArchive?: (url: string, destFile: string) => Promise<void>;
  extractArchive?: (archiveFile: string, format: "tar.gz" | "zip", destDir: string) => Promise<void>;
}

/** Downloads a URL to disk, honoring HTTP_PROXY/HTTPS_PROXY cleanly across platforms. */
export async function defaultDownloadArchive(url: string, destFile: string): Promise<void> {
  const hasProxyEnv = Boolean(
    process.env.HTTPS_PROXY ||
      process.env.https_proxy ||
      process.env.HTTP_PROXY ||
      process.env.http_proxy,
  );
  if (hasProxyEnv && process.env.NODE_USE_ENV_PROXY !== "1") {
    const curlBin = process.platform === "win32" ? "curl.exe" : "curl";
    await execFileAsync(curlBin, ["-fsSL", "--retry", "2", "-o", destFile, url], {
      maxBuffer: 10 * 1024 * 1024,
    });
    return;
  }

  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (${res.status} ${res.statusText}) for ${url}`);
  }
  const readable = Readable.fromWeb(res.body as unknown as import("node:stream/web").ReadableStream);
  await pipeline(readable, createWriteStream(destFile));
}

/** Extracts a `.tar.gz` or `.zip` archive using system tools. */
export async function defaultExtractArchive(
  archiveFile: string,
  format: "tar.gz" | "zip",
  destDir: string,
): Promise<void> {
  await mkdir(destDir, { recursive: true });
  const cwd = path.dirname(archiveFile);
  const archiveName = path.basename(archiveFile);
  const targetName = path.relative(cwd, destDir) || ".";
  const opts = { cwd, maxBuffer: 20 * 1024 * 1024 };
  if (format === "tar.gz") {
    await execFileAsync("tar", ["-xzf", archiveName, "-C", targetName], opts);
  } else if (process.platform === "win32") {
    await execFileAsync("tar", ["-xf", archiveName, "-C", targetName], opts);
  } else {
    await execFileAsync("unzip", ["-q", archiveName, "-d", targetName], opts);
  }
}

/** Copies regular files while skipping symlinks so archives cannot escape `destDir`. */
async function copyRegularTree(srcDir: string, destDir: string): Promise<void> {
  await mkdir(destDir, { recursive: true });
  for (const name of await readdir(srcDir)) {
    const srcPath = path.join(srcDir, name);
    const destPath = path.join(destDir, name);
    const info = await lstat(srcPath);
    if (info.isSymbolicLink()) continue;
    if (info.isDirectory()) {
      await copyRegularTree(srcPath, destPath);
    } else if (info.isFile()) {
      await copyFile(srcPath, destPath);
    }
  }
}

async function replaceDirSafely(stagingDir: string, targetDir: string): Promise<void> {
  await mkdir(path.dirname(targetDir), { recursive: true });
  const backupDir = `${targetDir}.old-${Date.now()}`;
  const hadExisting = existsSync(targetDir);
  if (hadExisting) await rename(targetDir, backupDir);
  try {
    await rename(stagingDir, targetDir);
  } catch (err) {
    if (hadExisting && !existsSync(targetDir) && existsSync(backupDir)) {
      await rename(backupDir, targetDir).catch(() => undefined);
    }
    throw err;
  }
  if (hadExisting) {
    await rm(backupDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function findFirstMatchingDir(
  root: string,
  predicate: (dir: string) => boolean,
  maxDepth = 4,
): Promise<string | null> {
  if (predicate(root)) return root;
  if (maxDepth <= 0) return null;
  for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    const found = await findFirstMatchingDir(path.join(root, entry.name), predicate, maxDepth - 1);
    if (found) return found;
  }
  return null;
}

const inflightDownloads = new Map<string, Promise<void>>();

async function installSourceArchive(
  recipe: PetModelRecipe,
  modelsRoot: string,
  deps: DownloadDeps,
): Promise<void> {
  const download = deps.downloadArchive ?? defaultDownloadArchive;
  const extract = deps.extractArchive ?? defaultExtractArchive;
  const format = recipe.sourceKey === "coopanion-tarball" ? "tar.gz" : "zip";

  const workDir = path.join(
    modelsRoot,
    ".tmp",
    `${recipe.sourceKey}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const extractDir = path.join(workDir, "extracted");
  const archiveFile = path.join(workDir, `archive.${format}`);
  await mkdir(workDir, { recursive: true });

  try {
    await download(recipe.downloadUrl, archiveFile);

    if (recipe.sha256) {
      const actual = createHash("sha256").update(await readFile(archiveFile)).digest("hex");
      if (actual !== recipe.sha256) {
        throw new Error(
          `Archive checksum mismatch for ${recipe.sourceLabel}: expected ${recipe.sha256}, got ${actual}`,
        );
      }
    }

    await extract(archiveFile, format, extractDir);

    if (recipe.sourceKey === "coopanion-tarball") {
      const webDir = await findFirstMatchingDir(
        extractDir,
        (d) =>
          existsSync(path.join(d, "kit", "body.js")) &&
          (existsSync(path.join(d, "whale", "figure.json")) ||
            existsSync(path.join(d, "coo", "figure.json"))),
        5,
      );
      if (!webDir) {
        throw new Error("Downloaded Coopanion archive did not contain desktop-pet web/ assets.");
      }
      const staging = path.join(workDir, "stage-web");
      await copyRegularTree(webDir, staging);
      await replaceDirSafely(staging, path.join(modelsRoot, "coopanion", "web"));
      return;
    }

    const resourcesDir = await findFirstMatchingDir(
      extractDir,
      (d) =>
        path.basename(d) === "Resources" &&
        (existsSync(path.join(d, "Haru")) || existsSync(path.join(d, "Hiyori"))),
      4,
    );
    if (!resourcesDir) {
      throw new Error("Downloaded Cubism SDK archive did not contain Samples/Resources/.");
    }

    for (const item of BUILTIN_MODEL_RECIPES) {
      if (item.sourceKey !== "cubism-sdk-zip" || !item.sampleDir) continue;
      const srcModelDir = path.join(resourcesDir, item.sampleDir);
      if (!existsSync(srcModelDir)) continue;
      const staging = path.join(workDir, `stage-${item.sampleDir.toLowerCase()}`);
      await copyRegularTree(srcModelDir, staging);
      const petModelJson = path.join(staging, "pet.model3.json");
      if (!existsSync(petModelJson)) {
        const entries = await readdir(staging);
        const primary =
          entries.find((f) => f === `${item.sampleDir}.model3.json`) ??
          entries.find((f) => f.endsWith(".model3.json"));
        if (primary) await copyFile(path.join(staging, primary), petModelJson);
      }
      await replaceDirSafely(staging, localDirForRecipe(modelsRoot, item));
    }
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function downloadBuiltinModel(
  modelId: string,
  deps: DownloadDeps = {},
): Promise<PetModelStatus> {
  const recipe = BUILTIN_MODEL_RECIPES.find((r) => r.id === modelId);
  if (!recipe) throw new Error(`Unknown model id: ${modelId}`);
  const modelsRoot = deps.modelsRoot ?? defaultModelsRoot();

  const lockKey = `${modelsRoot}::${recipe.sourceKey}`;
  if (!isRecipeInstalled(modelsRoot, recipe)) {
    let task = inflightDownloads.get(lockKey);
    if (!task) {
      task = installSourceArchive(recipe, modelsRoot, deps).finally(() => {
        inflightDownloads.delete(lockKey);
      });
      inflightDownloads.set(lockKey, task);
    }
    await task;
  }

  if (!isRecipeInstalled(modelsRoot, recipe)) {
    throw new Error(`Model "${recipe.name}" was not found after extracting ${recipe.sourceLabel}.`);
  }

  return listModelCatalog(modelsRoot).find((m) => m.id === recipe.id)!;
}

/**
 * Removes built-in downloaded model packs (`coopanion/` and `cubism/`) under `modelsRoot`,
 * leaving any unrelated user folders untouched, and removes `modelsRoot` itself if empty.
 */
export async function clearDownloadedModels(modelsRoot = defaultModelsRoot()): Promise<string[]> {
  const removed: string[] = [];
  for (const sub of ["coopanion", "cubism"] as const) {
    const target = path.join(modelsRoot, sub);
    if (existsSync(target)) {
      await rm(target, { recursive: true, force: true });
      removed.push(target);
    }
  }
  if (existsSync(modelsRoot)) {
    try {
      const remaining = await readdir(modelsRoot);
      if (remaining.length === 0) {
        await rm(modelsRoot, { recursive: true, force: true });
      }
    } catch {
      // Ignore if root cannot be inspected/removed.
    }
  }
  return removed;
}
