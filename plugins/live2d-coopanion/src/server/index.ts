/** @penguinharness/live2d-coopanion — driver-owned asset routes and settings.
 * The model directory is configured by the operator, not by a consuming app.
 */
import { Bind, Component, Interface, Use } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";
import { Hono } from "hono";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

/** The settings group this driver declares (its contribution id), read by the routes. */
export const COOPANION_GROUP = "live2d-coopanion";

/**
 * What this driver requires of plugin configuration: to read the group it declares. The
 * interface is the consumer's own, so the package depends on no harness type.
 */
@Interface()
export abstract class CoopanionConfigReader {
  abstract get(name: string): Record<string, unknown>;
}

/** The driver's settings, as the routes read them. */
export interface CoopanionSettings {
  /**
   * Absolute directory of a Coopanion figure pack (the desktop-pet package's `web/` on an
   * installation of Coopanion, or a pack directory laid out the same way); empty = none.
   */
  packDir: string;
}

/** Reads the group's stored values onto the declared defaults. */
export function settingsOf(config: Record<string, unknown> | undefined): CoopanionSettings {
  const nested = config?.[COOPANION_GROUP];
  const source = typeof nested === "object" && nested !== null ? nested : config;
  const dir =
    typeof source === "object" && source !== null
      ? (source as Record<string, unknown>).packDir
      : undefined;
  return { packDir: typeof dir === "string" ? dir : "" };
}

/**
 * The plugin's server module: the card and the settings group, and the routes that serve the
 * named installation's pack files. Created per App, so a settings edit and a hot swap get
 * fresh routes.
 */
@Component({
  contributes: {
    // How the Plugins page shows this driver (read from ifaces.json, never by booting it).
    "PluginLibraryModule.cards": [
      {
        id: "live2d-coopanion.card",
        title: "Live2D · Coopanion",
        titleZh: "Live2D · Coopanion",
        descriptionZh:
          "用 Coopanion 的形象包绘制形象：运行时从本机安装的 Coopanion 加载，本插件不携带、不复制其任何代码或资源。",
        shortDescription: "Draw a figure with a Coopanion figure pack from your installation.",
        shortDescriptionZh: "用本机安装的 Coopanion 形象包绘制形象。",
        category: "pet",
        icon: "icon.svg",
        preinstall: false,
      },
    ],
    "PluginConfigProvider.groups": [
      {
        id: "live2d-coopanion",
        parent: "live2d",
        title: "Coopanion",
        properties: {
          packDir: {
            type: "string",
            title: "Coopanion figure pack directory",
            titleZh: "Coopanion 形象包目录",
            description:
              "An absolute path to the `web/` directory of the cortico-world-desktop-pet package in a trusted local Coopanion installation (a directory with figure.json, kit/ and a pack). Loaded at run time as trusted ES modules in the web app — point only at an administrator-controlled directory.",
            descriptionZh:
              "指向本机受信任的 Coopanion 安装中 cortico-world-desktop-pet 包的 web/ 目录的绝对路径（一个含 figure.json、kit/ 与形象包的目录）。运行时作为受信任的 ES 模块在 Web 应用中加载——仅可指向管理员控制的本地目录。",
            placeholder: "/opt/coopanion/packages/cortico-world-desktop-pet/web",
          },
        },
      },
    ],
    "HttpModule.routes": [
      {
        id: "CoopanionPackRoutes.routes",
        prefix: "/api/plugins/@penguinharness/live2d-coopanion/pack",
        auth: "user",
        order: 69,
      },
    ],
  },
})
export class Live2dCoopanion {
  /** The routes this module registers: serving the named installation's pack files. */
  @Bind("CoopanionPackRoutes.routes") routes!: Hono;
  /** The plugin configuration, as the host publishes it. */
  @Use() private readonly config!: CoopanionConfigReader;

  setup() {
    const config = this.config;
    this.routes = coopanionPackRoutes({
      settings: () => settingsOf(config.get(COOPANION_GROUP)),
    });
  }
}

/**
 * GET /api/plugins/@penguinharness/live2d-coopanion/pack/<safe-relative-path> — one file
 * of the named installation. Same rule as the Cubism driver's model route: 404 on everything
 * the path check refuses, no directory listing, revalidated (the installation can change
 * under a running server).
 */
export function coopanionPackRoutes(deps: { settings: () => CoopanionSettings }): Hono {
  const app = new Hono();
  app.get("/*", async (c) => {
    const dir = deps.settings().packDir;
    if (dir === "") return c.json({ error: "no_pack" }, 404);
    const raw = c.req.path.split("/pack/")[1] ?? "";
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
    const bytes = await readFile(file);
    c.header("content-type", contentTypeOf(file));
    return c.body(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  });
  return app;
}

/**
 * The file `rel` names under `dir`, or null — the same twenty lines the Cubism driver
 * carries, and for the same reason (a builtin plugin bundles what it runs). See there.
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

function contentTypeOf(file: string): string {
  const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  return (
    {
      json: "application/json",
      js: "text/javascript",
      mjs: "text/javascript",
      webp: "image/webp",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      svg: "image/svg+xml",
      wav: "audio/wav",
      ogg: "audio/ogg",
    }[ext] ?? "application/octet-stream"
  );
}

const plugin: Plugin = { modules: [Live2dCoopanion] };
export default plugin;
