/**
 * GET /api/plugins/@penguinharness/pet/state — the pet's stored state; PATCH merges an
 * update into it and answers the merged document; POST /cleanup selectively removes chosen
 * pet data (chat session link, companion state, shared wallet/pantry, Live2D driver paths,
 * downloaded models).
 */
import { Hono } from "hono";
import type { PetStateChannel } from "./settings.js";

const PACKAGE_NAME = "@penguinharness/pet";

export interface PetCleanupRequest {
  /** Optional target petId when cleaning a single pet instead of all pets. */
  petId?: string;
  chatSession?: boolean;
  petState?: boolean;
  sharedState?: boolean;
  driverConfigs?: boolean;
  downloadedModels?: boolean;
}

export interface PetStateRouteDeps {
  state: PetStateChannel;
  clearDriverConfigs?: () => string[];
  clearDownloadedModels?: () => Promise<string[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The stage sends the pet id with each delta. Only the creator marks a new pet
// as onboarded. Reject the entire stale write, including focus and pantry changes.
function targetsMissingPet(state: unknown, updates: Record<string, unknown>): boolean {
  const pets = isRecord(state) && isRecord(state.pets) ? state.pets : {};
  return Object.entries(updates).some(
    ([id, patch]) =>
      !Object.hasOwn(pets, id) &&
      isRecord(patch) &&
      patch.onboarded !== true &&
      (patch.id === id || typeof patch.chatSessionId === "string"),
  );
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
    if (!isRecord(body)) {
      return c.json(
        { error: "bad_request", message: "The state update must be a JSON object." },
        400,
      );
    }
    if (isRecord(body.pets) && targetsMissingPet(deps.state.read(), body.pets)) {
      return c.json({ error: "pet_not_found", message: "The pet no longer exists." }, 409);
    }
    const next = deps.state.merge(body);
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
    if (!isRecord(body)) {
      return c.json(
        { error: "bad_request", message: "Cleanup options must be a JSON object." },
        400,
      );
    }
    const opts = body as PetCleanupRequest;
    const hasPetIdField = "petId" in opts && opts.petId !== undefined;
    if (hasPetIdField && (typeof opts.petId !== "string" || opts.petId.trim() === "")) {
      return c.json(
        { error: "bad_request", message: "petId must be a non-empty string when provided." },
        400,
      );
    }
    const petId = hasPetIdField ? (opts.petId as string).trim() : null;
    const chatSession = opts.chatSession === true;
    const petState = opts.petState === true;
    const sharedState = opts.sharedState === true;
    const driverConfigs = opts.driverConfigs === true;
    const downloadedModels = opts.downloadedModels === true;

    if (!chatSession && !petState && !sharedState && !driverConfigs && !downloadedModels) {
      return c.json(
        { error: "bad_request", message: "Select at least one cleanup option." },
        400,
      );
    }

    if (
      (driverConfigs && !deps.clearDriverConfigs) ||
      (downloadedModels && !deps.clearDownloadedModels)
    ) {
      return c.json({ error: "cleanup_unavailable", message: "Cleanup is unavailable." }, 500);
    }

    // Finish fallible external work before removing pets. Read after the await
    // so concurrent changes to the roster and active pet are respected.
    const removedModelDirs = downloadedModels ? await deps.clearDownloadedModels!() : [];
    const clearedDriverConfigs = driverConfigs ? deps.clearDriverConfigs!() : [];
    let stateDoc = deps.state.read();
    if (sharedState && petState && petId === null) {
      stateDoc = deps.state.reset();
    } else if (sharedState || petState || chatSession) {
      const cur = isRecord(stateDoc) ? stateDoc : {};
      const existingPets = isRecord(cur.pets) ? cur.pets : null;
      const patch: Record<string, unknown> = {};
      const petsPatch: Record<string, unknown> = Object.create(null);

      if (sharedState) {
        patch.shared = null;
      }

      if (petState && petId === null) {
        patch.pets = null;
        patch.activePetId = null;
      } else if (petState && petId !== null) {
        if (existingPets !== null && Object.hasOwn(existingPets, petId)) {
          const remainingIds = Object.keys(existingPets).filter((id) => id !== petId);
          petsPatch[petId] = null;
          if (remainingIds.length === 0) {
            patch.activePetId = null;
          } else if (cur.activePetId === petId) {
            patch.activePetId = remainingIds[0]!;
          }
        }
      } else if (chatSession && existingPets !== null) {
        if (petId !== null) {
          if (Object.hasOwn(existingPets, petId)) {
            petsPatch[petId] = { chatSessionId: null, chatFigureKey: null };
          }
        } else {
          for (const id of Object.keys(existingPets)) {
            petsPatch[id] = { chatSessionId: null, chatFigureKey: null };
          }
        }
      }

      if (patch.pets === undefined && Object.keys(petsPatch).length > 0) {
        patch.pets = petsPatch;
      }
      if (Object.keys(patch).length > 0) {
        stateDoc = deps.state.merge(patch);
      }
    }

    return c.json({
      package: PACKAGE_NAME,
      cleaned: {
        chatSession: chatSession || petState,
        petState,
        sharedState,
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
