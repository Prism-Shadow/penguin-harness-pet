import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  BUILTIN_MODEL_RECIPES,
  downloadBuiltinModel,
  inspectLocalModelDir,
  listModelCatalog,
} from "../src/server/model-catalog.js";
import { petModelRoutes } from "../src/server/model-routes.js";

const tmpDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe("pet model catalog & inspector", () => {
  it("lists built-in recipes with engine labels and uninstalled status on empty root", async () => {
    const root = await makeTempDir("pet-models-empty-");
    const list = listModelCatalog(root);
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(list.every((m) => m.installed === false)).toBe(true);
    expect(
      list.some(
        (m) => m.id === "coopanion-whale" && m.engine === "Coopanion" && m.pack === "whale",
      ),
    ).toBe(true);
    expect(
      list.some(
        (m) =>
          m.id === "coopanion-little-gemini" &&
          m.engine === "Coopanion" &&
          m.pack === "little-gemini",
      ),
    ).toBe(true);
    expect(list.some((m) => m.id === "cubism-haru" && m.engine === "Live2D Cubism 5")).toBe(true);
  });

  it("inspects a local Coopanion web directory and discovers characters", async () => {
    const base = await makeTempDir("pet-coop-inspect-");
    const webDir = path.join(base, "web");
    await mkdir(path.join(webDir, "kit"), { recursive: true });
    await mkdir(path.join(webDir, "whale"), { recursive: true });
    await mkdir(path.join(webDir, "coo"), { recursive: true });
    await writeFile(path.join(webDir, "kit", "body.js"), "export function createBody() {}");
    await writeFile(
      path.join(webDir, "whale", "figure.json"),
      JSON.stringify({
        api: 2,
        id: "whale",
        name: { en: "DeepSeek Chan", zh: "DeepSeek 大肥鱼" },
        entry: "figure.js",
        export: "createWhaleBody",
      }),
    );
    await writeFile(
      path.join(webDir, "coo", "figure.json"),
      JSON.stringify({
        api: 2,
        id: "coo",
        name: { en: "Coo", zh: "Coo" },
        entry: "figure.js",
        export: "createCooBody",
      }),
    );

    // Passing the parent directory automatically resolves down to `web/`.
    const inspected = await inspectLocalModelDir(base, "coopanion");
    expect(inspected.valid).toBe(true);
    expect(inspected.dir).toBe(webDir);
    expect(inspected.characters?.map((c) => c.id)).toEqual(["coo", "whale"]);
    expect(inspected.characters?.find((c) => c.id === "whale")?.name).toBe("DeepSeek Chan");
  });

  it("inspects a local Live2D Cubism 5 folder even without pet.model3.json", async () => {
    const dir = await makeTempDir("pet-cubism-inspect-");
    await writeFile(
      path.join(dir, "Hiyori.model3.json"),
      JSON.stringify({ Version: 3, FileReferences: { Moc: "Hiyori.moc3" } }),
    );
    const inspected = await inspectLocalModelDir(dir, "cubism");
    expect(inspected.valid).toBe(true);
    expect(inspected.entryFile).toBe("Hiyori.model3.json");
    expect(inspected.hasPetModelJson).toBe(false);
    expect(inspected.modelName).toBe("Hiyori");
  });

  it("rejects missing or invalid local folders cleanly", async () => {
    const empty = await makeTempDir("pet-empty-inspect-");
    const res1 = await inspectLocalModelDir(empty, "cubism");
    expect(res1.valid).toBe(false);
    expect(res1.message).toContain(".model3.json");

    const res2 = await inspectLocalModelDir(path.join(empty, "does-not-exist"), "coopanion");
    expect(res2.valid).toBe(false);
    expect(res2.message).toContain("does not exist");
  });

  it("downloads and installs a Coopanion built-in recipe into modelsRoot", async () => {
    const root = await makeTempDir("pet-dl-coop-");
    const fakeBytes = "fake-tarball";
    const fakeSha = createHash("sha256").update(fakeBytes).digest("hex");
    const recipes = BUILTIN_MODEL_RECIPES.map((r) =>
      r.id === "coopanion-whale" ? { ...r, sha256: fakeSha } : r,
    );
    const status = await downloadBuiltinModel("coopanion-whale", {
      modelsRoot: root,
      recipes,
      async downloadArchive(_url, destFile) {
        await writeFile(destFile, fakeBytes);
      },
      async extractArchive(_archive, format, destDir) {
        expect(format).toBe("tar.gz");
        const webDir = path.join(
          destDir,
          "Coopanion-0.2.27",
          "packages",
          "cortico-world-desktop-pet",
          "web",
        );
        await mkdir(path.join(webDir, "kit"), { recursive: true });
        await mkdir(path.join(webDir, "whale"), { recursive: true });
        await mkdir(path.join(webDir, "little-gemini"), { recursive: true });
        await writeFile(path.join(webDir, "kit", "body.js"), "export const ok = true;");
        await writeFile(
          path.join(webDir, "whale", "figure.json"),
          JSON.stringify({ api: 2, entry: "figure.js", export: "createWhaleBody" }),
        );
        await writeFile(
          path.join(webDir, "little-gemini", "figure.json"),
          JSON.stringify({ api: 2, entry: "figure.js", export: "createLittleGeminiBody" }),
        );
        await symlink(path.join(webDir, "kit", "body.js"), path.join(webDir, "escape.js")).catch(
          () => undefined,
        );
      },
    });

    expect(status.installed).toBe(true);
    expect(status.pack).toBe("whale");
    expect(existsSync(path.join(status.localDir, "kit", "body.js"))).toBe(true);
    expect(existsSync(path.join(status.localDir, "escape.js"))).toBe(false);

    // Downloading once installs all Coopanion characters in the shared web/ folder.
    const catalog = listModelCatalog(root);
    expect(catalog.find((m) => m.id === "coopanion-little-gemini")?.installed).toBe(true);
  });

  it("installs only the requested Cubism sample without overwriting sibling models", async () => {
    const root = await makeTempDir("pet-dl-cubism-single-");
    const hiyoriDir = path.join(root, "cubism", "hiyori");
    await mkdir(hiyoriDir, { recursive: true });
    await writeFile(path.join(hiyoriDir, "pet.model3.json"), '{"custom":"keep"}');

    const fakeBytes = "fake-cubism-zip";
    const fakeSha = createHash("sha256").update(fakeBytes).digest("hex");
    const recipes = BUILTIN_MODEL_RECIPES.map((r) =>
      r.id === "cubism-haru" ? { ...r, sha256: fakeSha } : r,
    );
    const status = await downloadBuiltinModel("cubism-haru", {
      modelsRoot: root,
      recipes,
      async downloadArchive(_url, destFile) {
        await writeFile(destFile, fakeBytes);
      },
      async extractArchive(_archive, _format, destDir) {
        const res = path.join(destDir, "Sdk", "Samples", "Resources");
        await mkdir(path.join(res, "Haru"), { recursive: true });
        await mkdir(path.join(res, "Hiyori"), { recursive: true });
        await writeFile(
          path.join(res, "Haru", "Haru.model3.json"),
          '{"FileReferences":{"Moc":"Haru.moc3"}}',
        );
        await writeFile(
          path.join(res, "Hiyori", "Hiyori.model3.json"),
          '{"FileReferences":{"Moc":"overwritten"}}',
        );
      },
    });
    expect(status.installed).toBe(true);
    expect(await readFile(path.join(hiyoriDir, "pet.model3.json"), "utf8")).toBe(
      '{"custom":"keep"}',
    );
  });

  it("enforces SHA-256 verification for pinned built-in archives", async () => {
    const root = await makeTempDir("pet-dl-cubism-bad-");
    for (const id of ["cubism-haru", "coopanion-whale"]) {
      await expect(
        downloadBuiltinModel(id, {
          modelsRoot: root,
          async downloadArchive(_url, destFile) {
            await writeFile(destFile, "corrupted-bytes");
          },
          async extractArchive() {
            throw new Error("should not extract when sha256 mismatches");
          },
        }),
      ).rejects.toThrow(/checksum mismatch/i);
    }
  });

  it("serves catalog, inspect, and download via HTTP routes", async () => {
    const root = await makeTempDir("pet-routes-");
    const fakeBytes = "fake";
    const fakeSha = createHash("sha256").update(fakeBytes).digest("hex");
    const recipes = BUILTIN_MODEL_RECIPES.map((r) =>
      r.id === "coopanion-whale" ? { ...r, sha256: fakeSha } : r,
    );
    const app = petModelRoutes({
      modelsRoot: root,
      recipes,
      async downloadArchive(_url, destFile) {
        await writeFile(destFile, fakeBytes);
      },
      async extractArchive(_archive, _format, destDir) {
        const webDir = path.join(
          destDir,
          "Coopanion",
          "packages",
          "cortico-world-desktop-pet",
          "web",
        );
        await mkdir(path.join(webDir, "kit"), { recursive: true });
        await mkdir(path.join(webDir, "whale"), { recursive: true });
        await writeFile(path.join(webDir, "kit", "body.js"), "export {};");
        await writeFile(
          path.join(webDir, "whale", "figure.json"),
          '{"api":2,"entry":"f.js","export":"x"}',
        );
      },
    });

    const listRes = await app.request("/");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { models: Array<{ id: string }> };
    expect(listBody.models.length).toBe(BUILTIN_MODEL_RECIPES.length);

    const notFound = await app.request("/unknown-id/download", { method: "POST" });
    expect(notFound.status).toBe(404);

    const dlRes = await app.request("/coopanion-whale/download", { method: "POST" });
    expect(dlRes.status).toBe(200);
    const dlBody = (await dlRes.json()) as { localDir: string; pack: string; driver: string };
    expect(dlBody.pack).toBe("whale");
    expect(dlBody.driver).toBe("@penguinharness/live2d-coopanion");

    const inspectRes = await app.request("/inspect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dir: dlBody.localDir, engine: "coopanion" }),
    });
    expect(inspectRes.status).toBe(200);
    const inspectBody = (await inspectRes.json()) as {
      valid: boolean;
      characters: Array<{ id: string }>;
    };
    expect(inspectBody.valid).toBe(true);
    expect(inspectBody.characters.map((c) => c.id)).toContain("whale");

    // Verify Cubism sample recipe has expected pinned sha256 format.
    const haru = BUILTIN_MODEL_RECIPES.find((r) => r.id === "cubism-haru")!;
    expect(haru.sha256).toHaveLength(64);
    const fakeHash = createHash("sha256").update("x").digest("hex");
    expect(fakeHash).not.toBe(haru.sha256);
    expect(await readFile(path.join(dlBody.localDir, "kit", "body.js"), "utf8")).toBe("export {};");
  });

  it("serves only figure.json-declared local image thumbnails via GET /preview", async () => {
    const root = await makeTempDir("pet-preview-");
    const webDir = path.join(root, "coopanion", "web");
    await mkdir(path.join(webDir, "kit"), { recursive: true });
    await mkdir(path.join(webDir, "whale", "thumbs"), { recursive: true });
    await mkdir(path.join(webDir, "evil"), { recursive: true });
    await writeFile(path.join(webDir, "kit", "body.js"), "export {};");
    await writeFile(path.join(webDir, "secret.png"), "SECRET");
    await writeFile(path.join(webDir, "whale", "thumbs", "deepseek.png"), "PNGDATA");
    await writeFile(
      path.join(webDir, "whale", "figure.json"),
      JSON.stringify({
        api: 2,
        entry: "figure.js",
        export: "createWhaleBody",
        thumb: "thumbs/deepseek.png",
      }),
    );
    await writeFile(
      path.join(webDir, "evil", "figure.json"),
      JSON.stringify({
        api: 2,
        entry: "figure.js",
        export: "x",
        thumb: "../secret.png",
      }),
    );

    const app = petModelRoutes({ modelsRoot: root });
    // Built-in model local thumbnail
    const okBuiltin = await app.request("/preview?model=coopanion-whale");
    expect(okBuiltin.status).toBe(200);
    expect(okBuiltin.headers.get("content-type")).toBe("image/png");
    expect(await okBuiltin.text()).toBe("PNGDATA");

    // Local custom directory thumbnail
    const okCustom = await app.request(`/preview?dir=${encodeURIComponent(webDir)}&pack=whale`);
    expect(okCustom.status).toBe(200);
    expect(await okCustom.text()).toBe("PNGDATA");

    // Traversal in figure.json thumb is rejected
    const badThumb = await app.request(`/preview?dir=${encodeURIComponent(webDir)}&pack=evil`);
    expect(badThumb.status).toBe(404);

    // Traversal in pack query param is rejected
    const badPack = await app.request(`/preview?dir=${encodeURIComponent(webDir)}&pack=..`);
    expect(badPack.status).toBe(404);
  });
});
