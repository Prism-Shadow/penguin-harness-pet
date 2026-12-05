import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import {
  Pet,
  mergePetState,
  petIdOf,
  petStateChannel,
  petStateRoutes,
  type SettingsStore,
} from "../src/index.js";
import {
  PetWebModule,
  buildMultiPetPatch,
  createPetId,
  defaultSlotX,
  normalizeMultiPet,
  resolveEffectiveHabits,
} from "../src/web/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const META = Symbol.for("@prismshadow/penguin-core/kernel:meta");

function fakeSettings(store: Map<string, string>): SettingsStore {
  return {
    get: (key) => store.get(key) ?? null,
    set: (key, value) => void store.set(key, value),
    watch: () => () => {},
  };
}

describe("multi-pet & shared state", () => {
  it("returns an empty pet list for a fresh or reset store so native onboarding shows", () => {
    const empty = normalizeMultiPet({});
    expect(empty.pets).toEqual([]);
    expect(empty.activePetId).toBeNull();
  });

  it("supports weak-bound multiple pets sharing the same Agent with unique ids", () => {
    const id1 = createPetId(new Set());
    const id2 = createPetId(new Set([id1]));
    expect(id2).not.toBe(id1);

    const doc = mergePetState(
      {},
      {
        pets: {
          [id1]: { id: id1, projectId: "p1", agentId: "shared-agent", name: "大肥鱼" },
          [id2]: { id: id2, projectId: "p1", agentId: "shared-agent", name: "小哈基米" },
        },
      },
    );
    const pool = normalizeMultiPet(doc);
    expect(pool.pets).toHaveLength(2);
    expect(pool.pets.every((p) => p.agentId === "shared-agent")).toBe(true);
  });

  it("migrates a legacy single-pet document transparently into shared + pets", () => {
    const pool = normalizeMultiPet({
      pet: {
        name: "大肥鱼",
        fullness: 70,
        food: 5,
        coins: 2.5,
        area: "dock",
        talk: "rare",
        projectId: "default_project",
        agentId: "pet",
      },
    });
    expect(pool.shared).toMatchObject({
      food: 5,
      coins: 2.5,
      area: "dock",
      talk: "rare",
    });
    expect(pool.pets).toHaveLength(1);
    expect(pool.pets[0]).toMatchObject({
      id: "default_project/pet",
      name: "大肥鱼",
      fullness: 70,
      visible: true,
    });
  });

  it("supports multiple pets inheriting shared habits or setting individual overrides", () => {
    const doc = mergePetState(
      {},
      {
        shared: { food: 4, coins: 3.25, area: "lower", talk: "rare" },
        activePetId: "p1/pet-a",
        pets: {
          "p1/pet-a": { id: "p1/pet-a", projectId: "p1", agentId: "pet-a", name: "大肥鱼", fullness: 90 },
          "p1/pet-b": {
            id: "p1/pet-b",
            projectId: "p1",
            agentId: "pet-b",
            name: "小哈基米",
            fullness: 120,
            area: "spot",
            talk: "chatty",
          },
        },
      },
    );
    const pool = normalizeMultiPet(doc);
    expect(pool.pets).toHaveLength(2);
    expect(pool.shared.food).toBe(4);
    expect(pool.shared.coins).toBe(3.25);

    const petA = pool.pets.find((p) => p.id === "p1/pet-a")!;
    const petB = pool.pets.find((p) => p.id === "p1/pet-b")!;
    expect(petB.fullness).toBe(100); // clamped

    expect(resolveEffectiveHabits(petA, pool.shared)).toEqual({
      area: "lower",
      talk: "rare",
      inheritsArea: true,
      inheritsTalk: true,
    });
    expect(resolveEffectiveHabits(petB, pool.shared)).toEqual({
      area: "spot",
      talk: "chatty",
      inheritsArea: false,
      inheritsTalk: false,
    });
  });

  it("staggers default slotX positions so multiple pets do not overlap", () => {
    expect(defaultSlotX(0, 1)).toBe(0.82);
    expect(defaultSlotX(0, 2)).not.toBe(defaultSlotX(1, 2));
    const xs = [0, 1, 2, 3].map((i) => defaultSlotX(i, 4));
    expect(new Set(xs).size).toBe(4);
  });

  it("builds atomic multi-pet patches and allows scoped cleanup of one pet without wiping others", async () => {
    const store = new Map<string, string>();
    const state = petStateChannel(fakeSettings(store), "@penguinharness/pet");
    const app = new Hono();
    app.route("/api/plugins/@penguinharness/pet/state", petStateRoutes({ state }));

    const petAId = petIdOf("p1", "a");
    const petBId = petIdOf("p1", "b");

    state.merge(
      buildMultiPetPatch({}, petAId, {
        pet: { name: "Sakana", fullness: 80, projectId: "p1", agentId: "a" },
        shared: { food: 6, coins: 2 },
        makeActive: true,
      }),
    );
    state.merge(
      buildMultiPetPatch(state.read() as never, petBId, {
        pet: { name: "Little Gemini", fullness: 75, projectId: "p1", agentId: "b" },
      }),
    );

    // Removing only petB keeps petA and shared pantry intact.
    const res = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
      method: "POST",
      body: JSON.stringify({ petId: petBId, petState: true }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { state: Record<string, unknown> };
    const after = normalizeMultiPet(body.state as never);
    expect(after.pets.map((p) => p.id)).toEqual([petAId]);
    expect(after.shared.food).toBe(6);
    expect(after.shared.coins).toBe(2);

    // Reject blank petId instead of widening to full reset.
    const badScope = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
      method: "POST",
      body: JSON.stringify({ petId: "   ", petState: true }),
      headers: { "content-type": "application/json" },
    });
    expect(badScope.status).toBe(400);

    // sharedState alone resets shared pantry without deleting pets or creating an empty legacy `pet` facet.
    const sharedOnly = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
      method: "POST",
      body: JSON.stringify({ sharedState: true }),
      headers: { "content-type": "application/json" },
    });
    expect(sharedOnly.status).toBe(200);
    const sharedOnlyState = ((await sharedOnly.json()) as { state: Record<string, unknown> }).state;
    expect(sharedOnlyState.pet).toBeUndefined();
    const afterShared = normalizeMultiPet(sharedOnlyState as never);
    expect(afterShared.pets.map((p) => p.id)).toEqual([petAId]);
    expect(afterShared.shared.coins).toBe(0);

    // Legacy migration: shared-only writes keep the legacy pet intact, and a stale browser
    // migration patch preserves newer server-side mined/wallet values while backfilling the rest.
    const legacyDoc = {
      pet: {
        name: "LegacyFish",
        fullness: 88,
        food: 5,
        coins: 4.5,
        mined: 4_500_000,
        figure: { driver: "@penguinharness/pet-live2d-coopanion", pack: "whale" },
      },
    };
    const afterGift = mergePetState(
      legacyDoc,
      buildMultiPetPatch(legacyDoc, "default", { shared: { gift: true } }),
    );
    expect(normalizeMultiPet(afterGift as never).pets.map((p) => p.name)).toEqual(["LegacyFish"]);

    const serverMined = mergePetState(legacyDoc, {
      shared: { mineTokens: 7_000_000 },
      pet: { name: "RenamedByCli" },
    });
    const migrated = mergePetState(
      serverMined,
      buildMultiPetPatch(legacyDoc, "default", { mood: { doing: "walk" } }),
    );
    const pool = normalizeMultiPet(migrated as never);
    expect(pool.pets).toHaveLength(1);
    expect(pool.pets[0]!.name).toBe("RenamedByCli");
    expect(pool.pets[0]!.figure).toEqual({ driver: "@penguinharness/pet-live2d-coopanion", pack: "whale" });
    expect(pool.shared.coins).toBe(7);
    expect(pool.shared.mined).toBe(7_000_000);
    expect(pool.shared.food).toBe(5);
    expect(migrated.pet).toBeUndefined();
    expect(normalizeMultiPet({ pets: {}, pet: { name: "Ghost" } }).pets).toEqual([]);

    // Non-map `pets: []` still migrates legacy pet fields cleanly on first pet write.
    const arrayPetsMigrated = mergePetState(
      { ...legacyDoc, pets: [] as unknown as Record<string, never> },
      buildMultiPetPatch(legacyDoc, "default", { mood: { doing: "sit" } }),
    );
    const arrayPool = normalizeMultiPet(arrayPetsMigrated as never);
    expect(arrayPool.pets).toHaveLength(1);
    expect(arrayPool.pets[0]!.name).toBe("LegacyFish");
    expect(arrayPool.pets[0]!.figure).toEqual({
      driver: "@penguinharness/pet-live2d-coopanion",
      pack: "whale",
    });

    // Legacy doc with only shared fields (no pet) migrates shared pantry without conjuring a default pet.
    const sharedOnlyLegacy = mergePetState(
      { pet: { food: 5, coins: 2 } },
      buildMultiPetPatch({}, "pet_first", { pet: { name: "First" } }),
    );
    const firstPool = normalizeMultiPet(sharedOnlyLegacy as never);
    expect(firstPool.pets.map((p) => p.id)).toEqual(["pet_first"]);
    expect(firstPool.shared.food).toBe(5);
    expect(firstPool.shared.coins).toBe(2);

    const addedSecond = mergePetState(
      legacyDoc,
      buildMultiPetPatch(legacyDoc, "pet-new-2", { pet: { name: "Second" } }),
    );
    expect(normalizeMultiPet(addedSecond as never).pets.map((p) => p.name).sort()).toEqual([
      "LegacyFish",
      "Second",
    ]);

    // Unscoped petState cleanup deletes every pet while preserving shared wallet/pantry.
    const wipePets = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
      method: "POST",
      body: JSON.stringify({ petState: true }),
      headers: { "content-type": "application/json" },
    });
    expect(wipePets.status).toBe(200);
    const afterWipe = normalizeMultiPet(((await wipePets.json()) as { state: never }).state);
    expect(afterWipe.pets).toEqual([]);
  });
});

describe("Pet workbench ownership (Agent workbench, not System Agent)", () => {
  it("does not declare any System App (`app`) on PetWebModule pages", () => {
    const meta = (PetWebModule as unknown as Record<symbol, { contributes?: Record<string, unknown[]> }>)[META];
    const pages = (meta?.contributes?.["WebAppModule.pages"] ?? []) as Array<Record<string, unknown>>;
    expect(pages.some((p) => p.path === "/pet")).toBe(true);
    expect(pages.some((p) => p.path === "/pet/embed" && p.frame === "bare")).toBe(true);
    for (const page of pages) {
      expect(page.app).toBeUndefined();
    }
  });

  it("declares only the unified `pet` Agent workbench with onboarding pointed at `pet`", () => {
    const meta = (Pet as unknown as Record<symbol, { contributes?: Record<string, unknown[]> }>)[META];
    const cards = (meta?.contributes?.["PluginLibraryModule.cards"] ?? []) as Array<
      Record<string, unknown>
    >;
    expect(cards[0]?.onboarding).toBe("pet");

    const workbenches = (meta?.contributes?.["PluginLibraryModule.workbenches"] ?? []) as Array<
      Record<string, unknown>
    >;
    expect(workbenches).toEqual([
      { id: "pet.workbench.pet", name: "pet", path: "workbenches/pet" },
    ]);

    const pkg = JSON.parse(
      readFileSync(path.resolve(HERE, "../workbenches/pet/package.json"), "utf8"),
    ) as { type?: string; penguin?: { appCenter?: { show?: boolean } } };
    expect(pkg.type).toBe("module");
    expect(pkg.penguin?.appCenter?.show).toBe(true);
  });
});
