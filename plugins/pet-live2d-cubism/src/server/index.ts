/**
 * @penguinharness/pet-live2d-cubism — the pet's official Cubism figure driver (server half).
 *
 * A PLUGIN PACKAGE, not part of the platform: it draws the pet the web app mounts for
 * `@penguinharness/pet`, behind that package's figure contract (`src/web/contract.ts` —
 * the whole interface, and the only thing this package knows of the pet). Nothing here
 * reads the pet's state, speaks, or keeps score: the web layer does all of that, and hands
 * this package a stage and the pet's `figure` configuration block, verbatim.
 *
 * What this package owns:
 *
 *   - `src/web/` (`PetCubismWebModule`) — the browser half: an adapter over the official
 *     Cubism Web SDK (`vendor/cubism/`, fetched by `scripts/fetch-cubism.ts`, never
 *     committed — Core is Live2D's proprietary build, the Framework its Open Software
 *     License). It loads the model pack the configuration names, maps the pet's vocabulary
 *     onto the model's parameters through `src/web/parameter-map.json`, and answers the
 *     contract.
 *   - `PluginLibraryModule.cards` + `PluginConfigProvider.groups` — the Plugins page card
 *     and the settings: which model pack to serve, and where it lives on the server.
 *   - `HttpModule.routes` — `GET /api/plugins/@penguinharness/pet-live2d-cubism/model/*`
 *     (serving the configured pack's files from the server's disk) and
 *     `GET /api/plugins/@penguinharness/pet-live2d-cubism/vendor/*` (serving the fetched
 *     Cubism Web SDK runtime files from `vendor/cubism/`).
 */
import { Bind, Component, Interface, Use } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";
import { Hono } from "hono";
import { existsSync } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The settings group this driver declares (its contribution id), read by the routes. */
export const CUBISM_GROUP = "pet-live2d-cubism";

/**
 * What this driver requires of plugin configuration: to read the group it declares. The
 * interface is the consumer's own, so the package depends on no harness type.
 */
@Interface()
export abstract class CubismConfigReader {
  abstract get(name: string): Record<string, unknown>;
}

/** The driver's settings, as the routes read them. */
export interface CubismSettings {
  /** Absolute directory of the model pack on the server; empty = no model configured. */
  modelDir: string;
}

/** Reads the group's stored values onto the declared defaults. */
export function settingsOf(config: Record<string, unknown> | undefined): CubismSettings {
  const nested = config?.[CUBISM_GROUP];
  const source = typeof nested === "object" && nested !== null ? nested : config;
  const dir =
    typeof source === "object" && source !== null
      ? (source as Record<string, unknown>).modelDir
      : undefined;
  return { modelDir: typeof dir === "string" ? dir : "" };
}

/** Resolves `vendor/cubism` whether running from `dist/index.js` or `dist/server/index.js`. */
export function defaultVendorDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const oneUp = path.resolve(here, "..", "vendor", "cubism");
  if (existsSync(oneUp)) return oneUp;
  return path.resolve(here, "..", "..", "vendor", "cubism");
}

/**
 * The plugin's server module: the card and the settings group, and the routes that serve the
 * configured pack and the fetched Cubism Web SDK vendor files. Created per App, so a settings
 * edit and a hot swap get fresh routes.
 */
@Component({
  contributes: {
    // How the Plugins page shows this driver (read from ifaces.json, never by booting it).
    "PluginLibraryModule.cards": [
      {
        id: "pet-live2d-cubism.card",
        title: "Pet · Live2D (Cubism)",
        titleZh: "宠物 · Live2D（Cubism）",
        descriptionZh:
          "用 Live2D 官方 Cubism Web SDK 画宠物：模型包由使用方自行准备，放在服务器本地目录，不随本插件分发。",
        shortDescription: "Draw the pet with the official Cubism SDK and your own model pack.",
        shortDescriptionZh: "用官方 Cubism SDK 与自备模型包画宠物。",
        category: "pet",
        icon: "icon.svg",
        preinstall: false,
      },
    ],
    "PluginConfigProvider.groups": [
      {
        id: "pet-live2d-cubism",
        parent: "pet",
        title: "Live2D (Cubism)",
        properties: {
          modelDir: {
            type: "string",
            title: "Model pack directory",
            titleZh: "模型包目录",
            description:
              "An absolute path on the server to a Cubism 3/5 model pack: a directory whose pet.model3.json is the entry (its textures, physics, motions and expressions beside it). Served, never redistributed — the pack stays yours.",
            descriptionZh:
              "服务器上的绝对路径，指向一个 Cubism 3/5 模型包：目录以 pet.model3.json 为入口（纹理、物理、动作、表情放在旁边）。只在本机服务，不随插件再分发——模型仍是你的。",
            placeholder: "/var/lib/penguin/pet-model",
          },
        },
      },
    ],
    "HttpModule.routes": [
      {
        id: "CubismModelRoutes.routes",
        prefix: "/api/plugins/@penguinharness/pet-live2d-cubism/model",
        auth: "user",
        order: 69,
      },
      {
        id: "CubismVendorRoutes.routes",
        prefix: "/api/plugins/@penguinharness/pet-live2d-cubism/vendor",
        auth: "user",
        order: 69,
      },
    ],
  },
})
export class PetLive2dCubism {
  /** The routes this module registers: serving the configured pack's files. */
  @Bind("CubismModelRoutes.routes") routes!: Hono;
  /** The routes serving the fetched Cubism Web SDK vendor files (`vendor/cubism/*`). */
  @Bind("CubismVendorRoutes.routes") vendorRoutes!: Hono;
  /** The plugin configuration, as the host publishes it. */
  @Use() private readonly config!: CubismConfigReader;

  setup() {
    const config = this.config;
    this.routes = cubismModelRoutes({
      settings: () => settingsOf(config.get(CUBISM_GROUP)),
    });
    this.vendorRoutes = cubismVendorRoutes({
      vendorDir: defaultVendorDir,
    });
  }
}

/**
 * GET /api/plugins/@penguinharness/pet-live2d-cubism/model/<safe-relative-path> — one file of
 * the configured model pack. A pack without a configured directory answers 404 on every path,
 * and so does anything the path check refuses: no traversal, no symlink out, no absolute or
 * backslash path.
 */
export function cubismModelRoutes(deps: { settings: () => CubismSettings }): Hono {
  const app = new Hono();
  app.get("/*", async (c) => {
    const dir = deps.settings().modelDir;
    if (dir === "") return c.json({ error: "no_model" }, 404);
    const raw = c.req.path.split("/model/")[1] ?? "";
    if (raw === "pet.model3.json") {
      const direct = await containedFile(dir, raw);
      if (direct === null) {
        const fallback = await findFallbackModelJson(dir);
        if (fallback !== null) return serveContainedFile(c, dir, fallback);
      }
    }
    return serveContainedFile(c, dir, raw);
  });
  return app;
}

/** Falls back to the first `*.model3.json` in `dir` when `pet.model3.json` is absent. */
async function findFallbackModelJson(dir: string): Promise<string | null> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const match = entries
      .filter((e) => e.isFile() && e.name.endsWith(".model3.json"))
      .map((e) => e.name)
      .sort()[0];
    return match ?? null;
  } catch {
    return null;
  }
}

/**
 * GET /api/plugins/@penguinharness/pet-live2d-cubism/vendor/<safe-relative-path> — one file of
 * the fetched Cubism Web SDK (`live2dcubismcore.js`, `framework.js`, `shaders/*`).
 */
export function cubismVendorRoutes(deps: { vendorDir: () => string }): Hono {
  const app = new Hono();
  app.get("/*", async (c) => {
    const dir = deps.vendorDir();
    if (dir === "") return c.json({ error: "no_vendor" }, 404);
    const raw = c.req.path.split("/vendor/")[1] ?? "";
    return serveContainedFile(c, dir, raw);
  });
  return app;
}

async function serveContainedFile(
  c: {
    req: { header(name: string): string | undefined };
    json(data: unknown, status: 404): Response;
    header(name: string, value: string): void;
    body(data: ArrayBuffer | null, status?: 304): Response;
  },
  dir: string,
  raw: string,
): Promise<Response> {
  let rel: string;
  try {
    rel = decodeURIComponent(raw);
  } catch {
    return c.json({ error: "not_found" }, 404);
  }
  const file = await containedFile(dir, rel);
  if (file === null) return c.json({ error: "not_found" }, 404);
  const info = await stat(file);
  const etag = `W/"${info.size}-${Math.trunc(info.mtimeMs)}"`;
  c.header("etag", etag);
  c.header("cache-control", "no-cache");
  if (c.req.header("if-none-match") === etag) {
    return c.body(null, 304);
  }
  const bytes = await readFileBytes(file);
  c.header("content-type", contentTypeOf(file));
  return c.body(bytes);
}

/**
 * The file `rel` names under `dir`, or null: `rel` must be a safe relative path, the file
 * must exist and be a regular file, and — symlinks resolved on both sides — it must still
 * lie inside `dir`, so a link inside the pack directory cannot hand out a file outside it.
 */
async function containedFile(dir: string, rel: string): Promise<string | null> {
  if (!isSafeRelPath(rel)) return null;
  try {
    const root = await realpath(dir);
    const file = await realpath(path.join(dir, rel));
    if (!file.startsWith(root + path.sep)) return null;
    return (await stat(file)).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** A relative path of plain segments: no leading slash, no backslash, no empty, `.` or `..` segment. */
function isSafeRelPath(rel: string): boolean {
  if (rel === "" || rel.startsWith("/") || rel.includes("\\")) return false;
  return rel.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

async function readFileBytes(file: string): Promise<ArrayBuffer> {
  const bytes = await readFile(file);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function contentTypeOf(file: string): string {
  const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  return (
    {
      json: "application/json",
      js: "text/javascript",
      mjs: "text/javascript",
      frag: "text/plain; charset=utf-8",
      vert: "text/plain; charset=utf-8",
      md: "text/markdown; charset=utf-8",
      moc3: "application/octet-stream",
      webp: "image/webp",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      wav: "audio/wav",
      ogg: "audio/ogg",
    }[ext] ?? "application/octet-stream"
  );
}

const plugin: Plugin = { modules: [PetLive2dCubism] };
export default plugin;
