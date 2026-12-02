/**
 * Built-in downloadable model recipes and local model directory inspection for `@penguinharness/pet`.
 *
 * No third-party model assets or AGPL code are bundled with this package. Each built-in entry is a
 * pure metadata + official upstream download recipe fetched on demand onto the user's own machine
 * into a local user-owned models directory (`~/.penguin/pet-models` by default, or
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

export interface PetModelRecipe {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: PetEngineId;
  driver: "@penguinharness/pet-live2d-coopanion" | "@penguinharness/pet-live2d-cubism";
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
  descriptionZh: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: PetEngineId;
  driver: "@penguinharness/pet-live2d-coopanion" | "@penguinharness/pet-live2d-cubism";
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
  nameZh: string;
  description: string;
  descriptionZh: string;
  hasLocalThumb: boolean;
}

export interface ModelDirInspection {
  valid: boolean;
  engine: PetEngineId;
  driver: "@penguinharness/pet-live2d-coopanion" | "@penguinharness/pet-live2d-cubism";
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
const COOPANION_LICENSE =
  "Downloaded locally from Pal-AI-Lab/Coopanion (AGPL-3.0 code; character art by original creators). Not bundled with Penguin.";

const CUBISM_SDK_URL = "https://cubism.live2d.com/sdk-web/bin/CubismSdkForWeb-5-r.5.zip";
const CUBISM_SDK_SHA256 = "67064a7fb1812cf502f5c4a03bfe12cc638c75a621bb4acf06bb28763df06ba0";
const CUBISM_SOURCE_URL = "https://www.live2d.com/en/sdk/download/web/";
const CUBISM_SAMPLE_PREVIEW_URL = "https://www.live2d.com/en/learn/sample/";
const CUBISM_LICENSE =
  "Downloaded locally from the official Live2D Cubism SDK for Web (Live2D Free Material License). Not bundled with Penguin.";

export const BUILTIN_MODEL_RECIPES: readonly PetModelRecipe[] = [
  {
    id: "coopanion-whale",
    name: "DeepSeek Chan",
    nameZh: "DeepSeek 大肥鱼",
    description: "Chibi whale girl with outfits and color themes.",
    descriptionZh: "Q 版鲸鱼娘，支持多套配色与服装。",
    engine: "Coopanion",
    engineId: "coopanion",
    driver: "@penguinharness/pet-live2d-coopanion",
    pack: "whale",
    sourceKey: "coopanion-tarball",
    sourceLabel: `Pal-AI-Lab/Coopanion (${COOPANION_TAG})`,
    sourceUrl: COOPANION_SOURCE_URL,
    previewPageUrl: `${COOPANION_WEB_TREE_URL}/whale`,
    downloadUrl: COOPANION_TARBALL_URL,
    licenseNote: COOPANION_LICENSE,
  },
  {
    id: "coopanion-little-gemini",
    name: "Little Gemini",
    nameZh: "小哈基米",
    description: "Chibi cat girl with star hairpins and color themes.",
    descriptionZh: "Q 版猫娘，星形发饰与多套配色。",
    engine: "Coopanion",
    engineId: "coopanion",
    driver: "@penguinharness/pet-live2d-coopanion",
    pack: "little-gemini",
    sourceKey: "coopanion-tarball",
    sourceLabel: `Pal-AI-Lab/Coopanion (${COOPANION_TAG})`,
    sourceUrl: COOPANION_SOURCE_URL,
    previewPageUrl: `${COOPANION_WEB_TREE_URL}/little-gemini`,
    downloadUrl: COOPANION_TARBALL_URL,
    licenseNote: COOPANION_LICENSE,
  },
  {
    id: "coopanion-coo",
    name: "Coo",
    nameZh: "Coo",
    description: "Playful minimalist C-shaped desktop companion.",
    descriptionZh: "俏皮简约的 C 形桌面小同伴。",
    engine: "Coopanion",
    engineId: "coopanion",
    driver: "@penguinharness/pet-live2d-coopanion",
    pack: "coo",
    sourceKey: "coopanion-tarball",
    sourceLabel: `Pal-AI-Lab/Coopanion (${COOPANION_TAG})`,
    sourceUrl: COOPANION_SOURCE_URL,
    previewPageUrl: `${COOPANION_WEB_TREE_URL}/coo`,
    downloadUrl: COOPANION_TARBALL_URL,
    licenseNote: COOPANION_LICENSE,
  },
  {
    id: "cubism-haru",
    name: "Haru",
    nameZh: "Haru",
    description: "Official Live2D Cubism 5 sample bust portrait.",
    descriptionZh: "Live2D Cubism 5 官方示例半身立绘。",
    engine: "Live2D Cubism 5",
    engineId: "cubism",
    driver: "@penguinharness/pet-live2d-cubism",
    sampleDir: "Haru",
    sourceKey: "cubism-sdk-zip",
    sourceLabel: "Live2D Cubism SDK 5-r.5",
    sourceUrl: CUBISM_SOURCE_URL,
    previewPageUrl: CUBISM_SAMPLE_PREVIEW_URL,
    downloadUrl: CUBISM_SDK_URL,
    sha256: CUBISM_SDK_SHA256,
    licenseNote: CUBISM_LICENSE,
  },
  {
    id: "cubism-hiyori",
    name: "Hiyori",
    nameZh: "Hiyori",
    description: "Official Live2D Cubism 5 sample bust portrait.",
    descriptionZh: "Live2D Cubism 5 官方示例半身立绘。",
    engine: "Live2D Cubism 5",
    engineId: "cubism",
    driver: "@penguinharness/pet-live2d-cubism",
    sampleDir: "Hiyori",
    sourceKey: "cubism-sdk-zip",
    sourceLabel: "Live2D Cubism SDK 5-r.5",
    sourceUrl: CUBISM_SOURCE_URL,
    previewPageUrl: CUBISM_SAMPLE_PREVIEW_URL,
    downloadUrl: CUBISM_SDK_URL,
    sha256: CUBISM_SDK_SHA256,
    licenseNote: CUBISM_LICENSE,
  },
  {
    id: "cubism-mao",
    name: "Mao",
    nameZh: "Mao",
    description: "Official Live2D Cubism 5 sample bust portrait.",
    descriptionZh: "Live2D Cubism 5 官方示例半身立绘。",
    engine: "Live2D Cubism 5",
    engineId: "cubism",
    driver: "@penguinharness/pet-live2d-cubism",
    sampleDir: "Mao",
    sourceKey: "cubism-sdk-zip",
    sourceLabel: "Live2D Cubism SDK 5-r.5",
    sourceUrl: CUBISM_SOURCE_URL,
    previewPageUrl: CUBISM_SAMPLE_PREVIEW_URL,
    downloadUrl: CUBISM_SDK_URL,
    sha256: CUBISM_SDK_SHA256,
    licenseNote: CUBISM_LICENSE,
  },
];

export function defaultModelsRoot(): string {
  const fromEnv = process.env.PENGUIN_PET_MODELS_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(os.homedir(), ".penguin", "pet-models");
}

export function localDirForRecipe(modelsRoot: string, recipe: PetModelRecipe): string {
  if (recipe.engineId === "coopanion") {
    return path.join(modelsRoot, "coopanion", "web");
  }
  const slug = (recipe.sampleDir ?? recipe.id).toLowerCase();
  return path.join(modelsRoot, "cubism", slug);
}

export function isRecipeInstalled(modelsRoot: string, recipe: PetModelRecipe): boolean {
  const dir = localDirForRecipe(modelsRoot, recipe);
  if (!existsSync(dir)) return false;
  if (recipe.engineId === "coopanion") {
    const pack = recipe.pack ?? "";
    return (
      existsSync(path.join(dir, "kit", "body.js")) &&
      (pack === "" ? existsSync(path.join(dir, "figure.json")) : existsSync(path.join(dir, pack, "figure.json")))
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
  let coopDir = path.resolve(baseDir);
  const nestedWeb = path.join(coopDir, "web");
  if (!existsSync(path.join(coopDir, "kit")) && existsSync(path.join(nestedWeb, "kit"))) {
    coopDir = nestedWeb;
  }
  const packDir = pack ? path.join(coopDir, pack) : coopDir;
  const manifestPath = path.join(packDir, "figure.json");
  if (!existsSync(manifestPath)) return null;

  try {
    const parsed = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
    if (typeof parsed.entry !== "string" || typeof parsed.export !== "string") return null;
    const relThumb = typeof parsed.thumb === "string" ? parsed.thumb.trim() : "";
    if (!isSafeRelativeThumb(relThumb)) return null;
    const rootReal = await realpath(packDir);
    const thumbReal = await realpath(path.join(packDir, relThumb));
    if (!thumbReal.startsWith(rootReal + path.sep)) return null;
    if (!(await stat(thumbReal)).isFile()) return null;
    const contentType = PREVIEW_IMAGE_TYPES[path.extname(thumbReal).toLowerCase()];
    if (!contentType) return null;
    return { file: thumbReal, contentType };
  } catch {
    return null;
  }
}

function recipeHasLocalThumbSync(modelsRoot: string, recipe: PetModelRecipe): boolean {
  if (recipe.engineId !== "coopanion") return false;
  const dir = localDirForRecipe(modelsRoot, recipe);
  const packDir = recipe.pack ? path.join(dir, recipe.pack) : dir;
  const manifestPath = path.join(packDir, "figure.json");
  if (!existsSync(manifestPath)) return false;
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    const relThumb = typeof parsed.thumb === "string" ? parsed.thumb.trim() : "";
    return isSafeRelativeThumb(relThumb) && existsSync(path.join(packDir, relThumb));
  } catch {
    return false;
  }
}

export function listModelCatalog(modelsRoot: string = defaultModelsRoot()): PetModelStatus[] {
  return BUILTIN_MODEL_RECIPES.map((recipe) => {
    const installed = isRecipeInstalled(modelsRoot, recipe);
    return {
      id: recipe.id,
      name: recipe.name,
      nameZh: recipe.nameZh,
      description: recipe.description,
      descriptionZh: recipe.descriptionZh,
      engine: recipe.engine,
      engineId: recipe.engineId,
      driver: recipe.driver,
      ...(recipe.pack ? { pack: recipe.pack } : {}),
      sourceLabel: recipe.sourceLabel,
      sourceUrl: recipe.sourceUrl,
      previewPageUrl: recipe.previewPageUrl,
      licenseNote: recipe.licenseNote,
      installed,
      hasLocalThumb: installed && recipeHasLocalThumbSync(modelsRoot, recipe),
      localDir: localDirForRecipe(modelsRoot, recipe),
    };
  });
}

function localizedText(field: unknown, lang: "en" | "zh", fallback: string): string {
  if (typeof field === "string" && field.trim()) return field.trim();
  if (typeof field === "object" && field !== null) {
    const rec = field as Record<string, unknown>;
    const preferred = rec[lang];
    if (typeof preferred === "string" && preferred.trim()) return preferred.trim();
    const other = rec[lang === "zh" ? "en" : "zh"];
    if (typeof other === "string" && other.trim()) return other.trim();
  }
  return fallback;
}

async function readCoopanionManifest(
  manifestFile: string,
  fallbackId: string,
): Promise<DiscoveredCharacter | null> {
  try {
    const raw = await readFile(manifestFile, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.entry !== "string" || typeof parsed.export !== "string") return null;
    const id = typeof parsed.id === "string" && parsed.id.trim() ? parsed.id.trim() : fallbackId;
    const relThumb = typeof parsed.thumb === "string" ? parsed.thumb.trim() : "";
    const packDir = path.dirname(manifestFile);
    const hasLocalThumb =
      isSafeRelativeThumb(relThumb) && existsSync(path.join(packDir, relThumb));
    return {
      id,
      name: localizedText(parsed.name, "en", id),
      nameZh: localizedText(parsed.name, "zh", id),
      description: localizedText(parsed.about, "en", ""),
      descriptionZh: localizedText(parsed.about, "zh", ""),
      hasLocalThumb,
    };
  } catch {
    return null;
  }
}

/**
 * Inspects a local directory for Coopanion character packs or a Live2D Cubism 5 model pack.
 * Never mutates user directories.
 */
export async function inspectLocalModelDir(
  rawDir: string,
  engine?: PetEngineId,
): Promise<ModelDirInspection> {
  const trimmed = rawDir.trim();
  const fallbackEngine: PetEngineId = engine ?? "coopanion";
  const driverOf = (e: PetEngineId) =>
    e === "coopanion"
      ? ("@penguinharness/pet-live2d-coopanion" as const)
      : ("@penguinharness/pet-live2d-cubism" as const);

  if (!trimmed) {
    return {
      valid: false,
      engine: fallbackEngine,
      driver: driverOf(fallbackEngine),
      dir: "",
      message: "Please enter a local folder path.",
    };
  }

  const resolved = path.resolve(trimmed);
  let dirStat;
  try {
    dirStat = await stat(resolved);
  } catch {
    return {
      valid: false,
      engine: fallbackEngine,
      driver: driverOf(fallbackEngine),
      dir: resolved,
      message: `Folder does not exist: ${resolved}`,
    };
  }
  if (!dirStat.isDirectory()) {
    return {
      valid: false,
      engine: fallbackEngine,
      driver: driverOf(fallbackEngine),
      dir: resolved,
      message: `Path is not a directory: ${resolved}`,
    };
  }

  // Auto-detect engine when omitted: look for *.model3.json first, then figure.json / web/kit.
  let effectiveEngine: PetEngineId = fallbackEngine;
  if (!engine) {
    const entries = await readdir(resolved, { withFileTypes: true }).catch(() => []);
    const hasCubism = entries.some((e) => e.isFile() && e.name.endsWith(".model3.json"));
    effectiveEngine = hasCubism ? "cubism" : "coopanion";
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
      return {
        valid: false,
        engine: "cubism",
        driver: "@penguinharness/pet-live2d-cubism",
        dir: resolved,
        message: "No .model3.json file found in this folder.",
      };
    }
    try {
      const parsed = JSON.parse(await readFile(path.join(resolved, entryFile), "utf8")) as {
        FileReferences?: { Moc?: unknown };
      };
      if (typeof parsed.FileReferences?.Moc !== "string" || !parsed.FileReferences.Moc) {
        return {
          valid: false,
          engine: "cubism",
          driver: "@penguinharness/pet-live2d-cubism",
          dir: resolved,
          entryFile,
          hasPetModelJson,
          message: `${entryFile} is missing FileReferences.Moc.`,
        };
      }
    } catch {
      return {
        valid: false,
        engine: "cubism",
        driver: "@penguinharness/pet-live2d-cubism",
        dir: resolved,
        entryFile,
        hasPetModelJson,
        message: `Could not parse ${entryFile} as JSON.`,
      };
    }
    const modelName = entryFile.replace(/\.model3\.json$/i, "") || path.basename(resolved);
    return {
      valid: true,
      engine: "cubism",
      driver: "@penguinharness/pet-live2d-cubism",
      dir: resolved,
      entryFile,
      modelName,
      hasPetModelJson,
      message: `Found Live2D model (${entryFile}).`,
    };
  }

  // Coopanion: if user pointed at parent `cortico-world-desktop-pet`, descend into `web/`.
  let coopDir = resolved;
  const nestedWeb = path.join(resolved, "web");
  if (!existsSync(path.join(resolved, "kit")) && existsSync(path.join(nestedWeb, "kit"))) {
    coopDir = nestedWeb;
  }

  const characters: DiscoveredCharacter[] = [];
  const rootManifest = await readCoopanionManifest(
    path.join(coopDir, "figure.json"),
    path.basename(coopDir),
  );
  if (rootManifest) {
    characters.push({ ...rootManifest, id: "" });
  }

  const entries = await readdir(coopDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(coopDir, entry.name, "figure.json");
    if (!existsSync(manifestPath)) continue;
    const found = await readCoopanionManifest(manifestPath, entry.name);
    if (found) {
      characters.push({ ...found, id: entry.name });
    }
  }
  characters.sort((a, b) => a.id.localeCompare(b.id));

  if (characters.length === 0) {
    return {
      valid: false,
      engine: "coopanion",
      driver: "@penguinharness/pet-live2d-coopanion",
      dir: coopDir,
      characters: [],
      message: "No Coopanion character pack (figure.json) found in this folder.",
    };
  }

  return {
    valid: true,
    engine: "coopanion",
    driver: "@penguinharness/pet-live2d-coopanion",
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
    // System curl automatically honors HTTP_PROXY / HTTPS_PROXY even when Node was launched
    // without NODE_USE_ENV_PROXY=1.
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

/** Extracts a `.tar.gz` or `.zip` archive using system tools (same pattern as fetch-cubism.mjs). */
export async function defaultExtractArchive(
  archiveFile: string,
  format: "tar.gz" | "zip",
  destDir: string,
): Promise<void> {
  await mkdir(destDir, { recursive: true });
  const cwd = path.dirname(archiveFile);
  const archiveName = path.basename(archiveFile);
  const targetName = path.relative(cwd, destDir) || ".";
  if (format === "tar.gz") {
    await execFileAsync("tar", ["-xzf", archiveName, "-C", targetName], {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
    });
    return;
  }
  if (process.platform === "win32") {
    // Windows ships bsdtar (`tar.exe`), which extracts zip archives directly.
    await execFileAsync("tar", ["-xf", archiveName, "-C", targetName], {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
    });
  } else {
    await execFileAsync("unzip", ["-q", archiveName, "-d", targetName], {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
    });
  }
}

/** Copies a regular file tree safely while skipping symlinks so archives cannot escape targetDir. */
async function copyRegularTree(srcDir: string, destDir: string): Promise<void> {
  await mkdir(destDir, { recursive: true });
  const entries = await readdir(srcDir);
  for (const name of entries) {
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
  if (hadExisting) {
    await rename(targetDir, backupDir);
  }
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
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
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

  const workDir = path.join(modelsRoot, ".tmp", `${recipe.sourceKey}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const extractDir = path.join(workDir, "extracted");
  const archiveFile = path.join(
    workDir,
    recipe.sourceKey === "coopanion-tarball" ? "archive.tar.gz" : "archive.zip",
  );
  await mkdir(workDir, { recursive: true });

  try {
    await download(recipe.downloadUrl, archiveFile);

    if (recipe.sha256) {
      const bytes = await readFile(archiveFile);
      const actual = createHash("sha256").update(bytes).digest("hex");
      if (actual !== recipe.sha256) {
        throw new Error(
          `Archive checksum mismatch for ${recipe.sourceLabel}: expected ${recipe.sha256}, got ${actual}`,
        );
      }
    }

    await extract(
      archiveFile,
      recipe.sourceKey === "coopanion-tarball" ? "tar.gz" : "zip",
      extractDir,
    );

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

    // Cubism SDK zip: install all built-in sample models present under Samples/Resources/.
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

    const cubismRecipes = BUILTIN_MODEL_RECIPES.filter((r) => r.sourceKey === "cubism-sdk-zip");
    for (const item of cubismRecipes) {
      const sampleName = item.sampleDir;
      if (!sampleName) continue;
      const srcModelDir = path.join(resourcesDir, sampleName);
      if (!existsSync(srcModelDir)) continue;
      const staging = path.join(workDir, `stage-${sampleName.toLowerCase()}`);
      await copyRegularTree(srcModelDir, staging);
      const petModelJson = path.join(staging, "pet.model3.json");
      if (!existsSync(petModelJson)) {
        const entries = await readdir(staging);
        const primary =
          entries.find((f) => f === `${sampleName}.model3.json`) ??
          entries.find((f) => f.endsWith(".model3.json"));
        if (primary) {
          await copyFile(path.join(staging, primary), petModelJson);
        }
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
  if (!recipe) {
    throw new Error(`Unknown model id: ${modelId}`);
  }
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
