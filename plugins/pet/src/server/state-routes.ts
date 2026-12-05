/**
 * GET /api/plugins/@penguinharness/pet/state — the pet's stored state; PATCH merges an
 * update into it and answers the merged document; POST /cleanup selectively removes chosen
 * pet data (chat session link, companion state, Live2D driver paths, downloaded models).
 * The plugin's own route group: the pet's web module reads and writes its state here with
 * the user's cookie, and the `pet` CLI commands reach the same document through the same
 * channel in-process, so every face of the pet sees one state.
 */
import { Hono } from "hono";
import { petIdOf } from "./pet-state.js";
import type { PetStateChannel } from "./settings.js";

const PACKAGE_NAME = "@penguinharness/pet";

export interface PetCleanupRequest {
  /** Optional target petId when cleaning a single pet instead of the whole store. */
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

    let stateDoc: unknown = deps.state.read();
    if (sharedState && petState && petId === null) {
      stateDoc = deps.state.reset();
    } else if (sharedState || petState || chatSession) {
      const cur = (stateDoc && typeof stateDoc === "object" ? stateDoc : {}) as Record<
        string,
        unknown
      >;
      const existingPets =
        cur.pets && typeof cur.pets === "object" && !Array.isArray(cur.pets)
          ? (cur.pets as Record<string, unknown>)
          : null;
      const legacyPet =
        cur.pet && typeof cur.pet === "object" && !Array.isArray(cur.pet)
          ? (cur.pet as Record<string, unknown>)
          : null;
      const existingShared =
        cur.shared && typeof cur.shared === "object" && !Array.isArray(cur.shared)
          ? (cur.shared as Record<string, unknown>)
          : {};
      const SHARED_KEYS = ["food", "coins", "mined", "gift", "checkin", "area", "talk"] as const;
      const preserveLegacyShared = () => {
        if (sharedState || !legacyPet) return;
        const preserved: Record<string, unknown> = {};
        for (const k of SHARED_KEYS) {
          if (legacyPet[k] !== undefined && existingShared[k] === undefined) {
            preserved[k] = legacyPet[k];
          }
        }
        if (Object.keys(preserved).length > 0) {
          patch.shared = preserved;
        }
      };

      const patch: Record<string, unknown> = {};
      const petsPatch: Record<string, unknown> = {};
      const legacyPetPatch: Record<string, unknown> = {};

      if (sharedState) {
        patch.shared = null;
        for (const k of SHARED_KEYS) {
          legacyPetPatch[k] = null;
        }
      }

      if (petState && petId === null) {
        preserveLegacyShared();
        for (const id of Object.keys(existingPets ?? {})) {
          petsPatch[id] = null;
        }
        patch.pets = petsPatch;
        patch.pet = null;
        patch.mood = null;
        patch.activePetId = null;
      } else if (petState && petId !== null) {
        if (existingPets !== null) {
          if (Object.hasOwn(existingPets, petId)) {
            const remainingIds = Object.keys(existingPets).filter((id) => id !== petId);
            petsPatch[petId] = null;
            if (remainingIds.length === 0) {
              preserveLegacyShared();
              patch.pet = null;
              patch.mood = null;
              patch.activePetId = null;
            } else if (cur.activePetId === petId) {
              patch.activePetId = remainingIds[0]!;
            }
          }
        } else if (legacyPet !== null) {
          const legacyId = petIdOf(
            typeof legacyPet.projectId === "string" ? legacyPet.projectId : undefined,
            typeof legacyPet.agentId === "string" ? legacyPet.agentId : undefined,
          );
          if (petId === legacyId) {
            preserveLegacyShared();
            patch.pets = {};
            patch.pet = null;
            patch.mood = null;
            patch.activePetId = null;
          }
        }
      } else if (chatSession) {
        if (petId !== null) {
          if (existingPets && Object.hasOwn(existingPets, petId)) {
            petsPatch[petId] = { chatSessionId: null, chatFigureKey: null };
          }
          if (!existingPets || cur.activePetId === petId) {
            legacyPetPatch.chatSessionId = null;
            legacyPetPatch.chatFigureKey = null;
          }
        } else {
          legacyPetPatch.chatSessionId = null;
          legacyPetPatch.chatFigureKey = null;
          if (existingPets) {
            for (const id of Object.keys(existingPets)) {
              petsPatch[id] = { chatSessionId: null, chatFigureKey: null };
            }
          }
        }
      }

      if (patch.pets === undefined && Object.keys(petsPatch).length > 0) {
        patch.pets = petsPatch;
      }
      if (patch.pet === undefined && legacyPet !== null && Object.keys(legacyPetPatch).length > 0) {
        patch.pet = legacyPetPatch;
      }
      if (Object.keys(patch).length > 0) {
        stateDoc = deps.state.merge(patch);
      }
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
