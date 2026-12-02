/**
 * HTTP routes for `@penguinharness/pet` model catalog, on-demand upstream model download,
 * and local model folder inspection.
 *
 * Mounted at `/api/plugins/@penguinharness/pet/models`:
 *   - GET  `/`             — list built-in downloadable models with local install status
 *   - POST `/inspect`      — inspect a user-supplied local folder for Coopanion packs or Cubism `.model3.json`
 *   - POST `/:id/download` — download & extract a built-in model from its official upstream source
 */
import { Hono } from "hono";
import {
  BUILTIN_MODEL_RECIPES,
  defaultModelsRoot,
  downloadBuiltinModel,
  inspectLocalModelDir,
  listModelCatalog,
  type DownloadDeps,
  type PetEngineId,
} from "./model-catalog.js";

export function petModelRoutes(deps: DownloadDeps = {}): Hono {
  const app = new Hono();
  const rootOf = () => deps.modelsRoot ?? defaultModelsRoot();

  app.get("/", (c) => {
    const modelsRoot = rootOf();
    return c.json({
      modelsRoot,
      models: listModelCatalog(modelsRoot),
    });
  });

  app.post("/inspect", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "bad_request", message: "Body must be a JSON object." }, 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return c.json({ error: "bad_request", message: "Body must be a JSON object." }, 400);
    }
    const rec = body as Record<string, unknown>;
    const dir = typeof rec.dir === "string" ? rec.dir : "";
    const rawEngine = rec.engine;
    const engine: PetEngineId | undefined =
      rawEngine === "coopanion" || rawEngine === "cubism" ? rawEngine : undefined;
    const result = await inspectLocalModelDir(dir, engine);
    return c.json(result, result.valid ? 200 : 422);
  });

  app.post("/:id/download", async (c) => {
    const id = c.req.param("id");
    if (!BUILTIN_MODEL_RECIPES.some((r) => r.id === id)) {
      return c.json({ error: "not_found", message: `Unknown built-in model "${id}".` }, 404);
    }
    try {
      const model = await downloadBuiltinModel(id, { ...deps, modelsRoot: rootOf() });
      return c.json({
        model,
        localDir: model.localDir,
        driver: model.driver,
        ...(model.pack ? { pack: model.pack } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: "download_failed", message }, 502);
    }
  });

  return app;
}
