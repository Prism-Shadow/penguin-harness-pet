/**
 * The pack route's security surface: a safe relative path only, no traversal, no symlink
 * out, no installation configured no file at all — the twenty lines the module header
 * calls the installation's only door. The routes run against a real temp tree, the way
 * the server's own static file tests do.
 */
import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { coopanionPackRoutes, settingsOf, COOPANION_GROUP } from "../src/index.js";
import {
  COOPANION_DRIVER_ID,
  CoopanionFigure,
  Live2DCoopanionWebModule,
  createFigure,
} from "../src/web/index.js";

const META = Symbol.for("@prismshadow/penguin-core/kernel:meta");
const FIELDS = Symbol.for("@prismshadow/penguin-core/kernel:fields");

/** A Hono app driven by fetch, the way the browser drives it. */
function drive(app: unknown, p: string): Promise<Response> {
  // Hono's fetch: Promise<Response | undefined> — the routes here always answer.
  return (app as { fetch(r: Request): Promise<Response | undefined> }).fetch(
    new Request(`http://localhost/pack/${p}`),
  ) as Promise<Response>;
}

/** A stand-in installation: the manifest, a kit module and a texture's layout. */
async function pack() {
  const dir = await mkdtemp(path.join(tmpdir(), "pet-coopanion-"));
  await writeFile(
    path.join(dir, "figure.json"),
    '{"api":2,"entry":"figure.js","export":"createBody"}',
  );
  await mkdir(path.join(dir, "kit"));
  await writeFile(path.join(dir, "kit", "body.js"), "export const createBody = () => ({});");
  await mkdir(path.join(dir, "tex"));
  await writeFile(path.join(dir, "tex", "face.png"), "PNG");
  return dir;
}

describe("coopanionPackRoutes", () => {
  it("serves a named file of the configured installation", async () => {
    const dir = await pack();
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    const res = await drive(app, "kit/body.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("export const createBody = () => ({});");
    expect(res.headers.get("content-type")).toBe("text/javascript");
  });

  it("names the content type by extension", async () => {
    const dir = await pack();
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    expect((await drive(app, "figure.json")).headers.get("content-type")).toBe("application/json");
    expect((await drive(app, "tex/face.png")).headers.get("content-type")).toBe("image/png");
  });

  it("revalidates rather than caching for good", async () => {
    const dir = await pack();
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    expect((await drive(app, "figure.json")).headers.get("cache-control")).toBe("no-cache");
  });

  it("answers 404 on every path when no installation is configured", async () => {
    const app = coopanionPackRoutes({ settings: () => ({ packDir: "" }) });
    expect((await drive(app, "figure.json")).status).toBe(404);
  });

  it("answers 404 on a path that leaves the installation (.., absolute, backslash, empty)", async () => {
    const dir = await pack();
    const outside = await mkdtemp(path.join(tmpdir(), "pet-outside-"));
    await writeFile(path.join(outside, "secret"), "no");
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    for (const bad of ["../secret", "/etc/passwd", "a\\b", "", "."]) {
      expect((await drive(app, bad)).status, bad).toBe(404);
    }
  });

  it("answers 404 through a symlink that leaves the installation", async () => {
    const dir = await pack();
    const outside = await mkdtemp(path.join(tmpdir(), "pet-outside-"));
    await writeFile(path.join(outside, "secret"), "no");
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    if (process.platform === "win32") {
      // Directory junctions work without admin/Developer Mode privileges on Windows and still
      // exercise the real realpath containment rejection.
      await symlink(outside, path.join(dir, "link"), "junction");
      expect((await drive(app, "link/secret")).status).toBe(404);
    } else {
      await symlink(path.join(outside, "secret"), path.join(dir, "link"));
      expect((await drive(app, "link")).status).toBe(404);
    }
  });

  it("answers 404 on a path that does not exist or is a directory", async () => {
    const dir = await pack();
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    expect((await drive(app, "no-such-file")).status).toBe(404);
    expect((await drive(app, "kit")).status).toBe(404);
  });

  it("answers 404 on a percent-encoding that does not survive decoding", async () => {
    const dir = await pack();
    const app = coopanionPackRoutes({ settings: () => ({ packDir: dir }) });
    expect((await drive(app, "%")).status).toBe(404);
  });
});

describe("settingsOf", () => {
  it("reads the group's packDir and defaults to empty", () => {
    expect(settingsOf({ [COOPANION_GROUP]: { packDir: "/opt/coopanion/web" } })).toEqual({
      packDir: "/opt/coopanion/web",
    });
    expect(settingsOf({})).toEqual({ packDir: "" });
    expect(settingsOf(undefined)).toEqual({ packDir: "" });
    expect(settingsOf({ [COOPANION_GROUP]: { packDir: 42 } })).toEqual({ packDir: "" });
  });
});

describe("Live2DCoopanionWebModule", () => {
  it("contributes its figure driver to Live2DWebModule.drivers", () => {
    const mod = new Live2DCoopanionWebModule();
    expect(mod.driver).toBe(createFigure);
    const meta = (
      Live2DCoopanionWebModule as unknown as Record<
        symbol,
        { contributes: Record<string, unknown[]> }
      >
    )[META]!;
    expect(meta.contributes["Live2DWebModule.drivers"]).toEqual([
      {
        id: "live2d-coopanion.driver",
        driver: COOPANION_DRIVER_ID,
      },
    ]);
    const bind = (
      Live2DCoopanionWebModule as unknown as Record<symbol, { bind: Map<string, string> }>
    )[FIELDS]!.bind;
    expect(bind.get("driver")).toBe("live2d-coopanion.driver");
  });

  it("translates the PetFigureInstance contract onto a Coopanion pack body", () => {
    const calls: Array<[string, unknown]> = [];
    let removed = false;
    const fakeRoot = {
      remove() {
        removed = true;
      },
    } as unknown as HTMLElement;

    const fig = new CoopanionFigure(
      {
        words: ["happy", "dance"],
        step: (dt) => calls.push(["step", dt]),
        layout: () => ({ hit: [{ x: 100, y: 200, r: 90 }], bubble: { x: 100, y: 80 } }),
        do: (w) => calls.push(["do", w]),
        cue: (k) => calls.push(["cue", k]),
        walk: (x, run) => {
          calls.push(["walk", { x, run }]);
          return true;
        },
        stopWalk: () => calls.push(["stopWalk", null]),
        pointer: (type, at) => calls.push(["pointer", { type, at }]),
        place: (x, facing, y) => calls.push(["place", { x, facing, y }]),
        set: (s) => calls.push(["set", s]),
        talk: () => calls.push(["talk", null]),
        resize: () => calls.push(["resize", null]),
        dispose: () => calls.push(["dispose", null]),
      },
      fakeRoot,
    );

    expect(fig.words).toEqual(["happy", "dance"]);
    expect(fig.layout()).toEqual({ hit: [{ x: 100, y: 200, r: 90 }], bubble: { x: 100, y: 80 } });
    fig.step(1 / 60);
    fig.do("happy");
    fig.cue("bounce");
    expect(fig.walk(320, true)).toBe(true);
    fig.stopWalk();
    fig.pointer("down", { x: 100, y: 200 });
    fig.place(240, -1, 500);
    fig.set({ roam: "free", dark: true });
    fig.set({ roam: "off", dark: false });
    fig.talk();
    fig.resize();
    fig.dispose();
    fig.step(1 / 60); // ignored after dispose

    expect(removed).toBe(true);
    expect(calls).toEqual([
      ["step", 1 / 60],
      ["do", "happy"],
      ["cue", "bounce"],
      ["walk", { x: 320, run: true }],
      ["stopWalk", null],
      ["pointer", { type: "down", at: { x: 100, y: 200 } }],
      ["place", { x: 240, facing: -1, y: 500 }],
      ["set", { roam: "free", dark: true, theme: "dark" }],
      ["set", { roam: "off", dark: false, theme: "light" }],
      ["talk", null],
      ["resize", null],
      ["dispose", null],
    ]);
  });
});

describe("settingsOf flat group values", () => {
  it("reads packDir directly from PluginConfig.get(group)", () => {
    expect(settingsOf({ packDir: "/srv/assets" })).toEqual({ packDir: "/srv/assets" });
  });
});
