/**
 * GET /api/plugins/@penguinharness/pet/state — the pet's stored state; PATCH merges an
 * update into it and answers the merged document; POST /cleanup selectively removes chosen
 * pet data (chat session link, companion state, Live2D driver paths, downloaded models).
 * The plugin's own route group: the pet's web module reads and writes its state here with
 * the user's cookie, and the `pet` CLI commands reach the same document through the same
 * channel in-process, so every face of the pet sees one state.
 */
import { Hono } from "hono";
import type { PetStateChannel } from "./settings.js";

const PACKAGE_NAME = "@penguinharness/pet";

export interface PetCleanupRequest {
  chatSession?: boolean;
  petState?: boolean;
  driverConfigs?: boolean;
  downloadedModels?: boolean;
}

export interface PetStateRouteDeps {
  state: PetStateChannel;
  clearDriverConfigs?: () => string[];
  clearDownloadedModels?: () => Promise<string[]>;
}

export function petStateRoutes(deps: PetStateRouteDeps): Hono {
  const app = new Hono();

  app.get("/", (c) => c.json({ package: PACKAGE_NAME, state: deps.state.read() }));

  app.patch("/", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(
        { error: "bad_request", message: "The state update must be a JSON object." },
        400,
      );
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return c.json(
        { error: "bad_request", message: "The state update must be a JSON object." },
        400,
      );
    }
    const next = deps.state.merge(body as Record<string, unknown>);
    return c.json({ package: PACKAGE_NAME, state: next });
  });

  app.post("/cleanup", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(
        { error: "bad_request", message: "Cleanup options must be a JSON object." },
        400,
      );
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return c.json(
        { error: "bad_request", message: "Cleanup options must be a JSON object." },
        400,
      );
    }
    const opts = body as PetCleanupRequest;
    const chatSession = opts.chatSession === true;
    const petState = opts.petState === true;
    const driverConfigs = opts.driverConfigs === true;
    const downloadedModels = opts.downloadedModels === true;

    if (!chatSession && !petState && !driverConfigs && !downloadedModels) {
      return c.json(
        { error: "bad_request", message: "Select at least one cleanup option." },
        400,
      );
    }

    let stateDoc: unknown = deps.state.read();
    if (petState) {
      stateDoc = deps.state.reset();
    } else if (chatSession) {
      stateDoc = deps.state.merge({
        pet: { chatSessionId: null, chatFigureKey: null },
      });
    }

    const clearedDriverConfigs = driverConfigs ? (deps.clearDriverConfigs?.() ?? []) : [];
    const removedModelDirs = downloadedModels
      ? await (deps.clearDownloadedModels?.() ?? Promise.resolve([]))
      : [];

    return c.json({
      package: PACKAGE_NAME,
      cleaned: {
        chatSession: chatSession || petState,
        petState,
        driverConfigs,
        downloadedModels,
        clearedDriverConfigs,
        removedModelDirs,
      },
      state: stateDoc,
    });
  });

  return app;
}
