/**
 * The pet's state: the merge rules (pet-state.ts) and the pet's own state routes
 * (state-routes.ts) driven through a real Hono mount — the same prefix the contribution
 * declares, so the page's `?v=`-stamped reads and PATCHes answer the way the server mounts
 * them.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import {
  clearDownloadedModels,
  clearPetDriverConfigs,
  mergePetState,
  petStateChannel,
  petStateRoutes,
  type SettingsStore,
} from "../src/index.js";
import { PetWebModule, type CreatePetFigure } from "../src/web/index.js";

describe("mergePetState", () => {
  it("merges a facet shallowly and keeps the other facets", () => {
    const stored = {
      shared: { food: 3 },
      pets: { a: { id: "a", name: "Mochi", fullness: 40, mood: { doing: "walk" } } },
    };
    const next = mergePetState(stored, { pets: { a: { fullness: 60 } } });
    expect(next).toEqual({
      shared: { food: 3 },
      pets: { a: { id: "a", name: "Mochi", fullness: 60, mood: { doing: "walk" } } },
    });
  });

  it("clamps the fullness into 0–100 and rounds it", () => {
    expect(mergePetState({}, { pets: { a: { fullness: 150 } } })).toEqual({
      pets: { a: { fullness: 100 } },
    });
    expect(mergePetState({}, { pets: { a: { fullness: -3 } } })).toEqual({
      pets: { a: { fullness: 0 } },
    });
    expect(mergePetState({}, { pets: { a: { fullness: 33.6 } } })).toEqual({
      pets: { a: { fullness: 34 } },
    });
  });

  it("drops the fullness when the update does not carry a number", () => {
    const stored = { pets: { a: { name: "Mochi", fullness: 40 } } };
    expect(mergePetState(stored, { pets: { a: { fullness: "many" } } })).toEqual({
      pets: { a: { name: "Mochi" } },
    });
  });

  it("keeps portions whole, coins fractional, and both non-negative", () => {
    expect(mergePetState({}, { shared: { food: 2.6 } })).toEqual({ shared: { food: 3 } });
    expect(mergePetState({}, { shared: { food: -1 } })).toEqual({ shared: { food: 0 } });
    expect(mergePetState({}, { shared: { coins: 1.239 } })).toEqual({ shared: { coins: 1.24 } });
    expect(mergePetState({}, { shared: { coins: -5 } })).toEqual({ shared: { coins: 0 } });
    expect(mergePetState({}, { shared: { food: "lots" } })).toEqual({ shared: {} });
  });

  it("caps the counts so they cannot overflow", () => {
    const next = mergePetState({}, { shared: { coins: Number.MAX_VALUE, food: 1e300 } });
    const shared = next.shared as Record<string, unknown> | undefined;
    expect(shared?.coins).toBe(1e9);
    expect(shared?.food).toBe(1e9);
    expect(JSON.parse(JSON.stringify(next)).shared.coins).toBe(1e9);
  });

  it("drops a facet written null, and keeps unknown facets as written", () => {
    const stored = {
      shared: { food: 3 },
      pets: { a: { name: "Mochi" } },
      extra: { note: 1 },
    };
    const next = mergePetState(stored, { shared: null, extra: { note: 2 } });
    expect(next).toEqual({ pets: { a: { name: "Mochi" } }, extra: { note: 2 } });
  });

  it("merges a null inner key as a drop and never upserts a deleted pet on bubble clear", () => {
    const next = mergePetState(
      { pets: { a: { id: "a", mood: { doing: "idle", bubble: "hi" } } } },
      { pets: { a: { mood: { bubble: null } } } },
    );
    expect(next).toEqual({ pets: { a: { id: "a", mood: { doing: "idle" } } } });

    // Clearing a bubble for a pet that was already deleted (or prototype key) must not recreate a stub.
    expect(mergePetState({ pets: {} }, { pets: { deleted: { mood: { bubble: null } } } })).toEqual({
      pets: {},
    });
    expect(
      mergePetState({ pets: {} }, { pets: { constructor: { mood: { bubble: null } } } }),
    ).toEqual({ pets: {} });

    // Server-side hunger decay only updates existing pets, deduplicates rapid multi-tab ticks,
    // and never resurrects deleted ones.
    const decayedOnce = mergePetState(
      { pets: { a: { id: "a", fullness: 50 } } },
      { decayFullness: 1 },
    );
    expect(decayedOnce).toMatchObject({ pets: { a: { id: "a", fullness: 49 } } });
    const decayedTwice = mergePetState(decayedOnce, { decayFullness: 1 });
    expect(decayedTwice).toEqual(decayedOnce);
    expect(mergePetState({ pets: {} }, { decayFullness: 1 })).toEqual({ pets: {} });
  });

  it("starts from nothing when the stored document is not an object", () => {
    expect(mergePetState(null, { pets: { a: { name: "Mochi" } } })).toEqual({
      pets: { a: { name: "Mochi" } },
    });
    expect(mergePetState("old", { pets: { a: { name: "Mochi" } } })).toEqual({
      pets: { a: { name: "Mochi" } },
    });
  });
});

/** The settings store, in memory: the shape `setup` is injected with. */
function fakeSettings(store: Map<string, string>): SettingsStore {
  return {
    get: (key) => store.get(key) ?? null,
    set: (key, value) => void store.set(key, value),
    watch: () => () => {},
  };
}

describe("petStateChannel over the settings store", () => {
  it("reads an absent key as an empty document and keeps the merged document under one key", () => {
    const store = new Map<string, string>();
    const state = petStateChannel(fakeSettings(store), "@penguinharness/pet");
    expect(state.read()).toEqual({});
    const next = state.merge({ pet: { name: "Mochi", fullness: 40 } });
    expect(next).toEqual({ pet: { name: "Mochi", fullness: 40 } });
    expect(store.get("plugin-state:@penguinharness/pet")).toBe(
      JSON.stringify({ pet: { name: "Mochi", fullness: 40 } }),
    );
    expect(state.read()).toEqual({ pet: { name: "Mochi", fullness: 40 } });
  });

  it("reads an unparsable stored document as empty, and a merge overwrites it", () => {
    const store = new Map<string, string>([["plugin-state:@penguinharness/pet", "{oops"]]);
    const state = petStateChannel(fakeSettings(store), "@penguinharness/pet");
    expect(state.read()).toEqual({});
    expect(state.merge({ pet: { name: "Mochi" } })).toEqual({ pet: { name: "Mochi" } });
  });
});

describe("the pet's state routes", () => {
  /** The app, mounted the way the server mounts a contributed route group. */
  function appWith(state: ReturnType<typeof petStateChannel>) {
    const app = new Hono();
    app.route("/api/plugins/@penguinharness/pet/state", petStateRoutes({ state }));
    return app;
  }

  it("answers GET with the document and PATCH merges and reads back what it wrote", async () => {
    const store = new Map<string, string>();
    const state = petStateChannel(fakeSettings(store), "@penguinharness/pet");
    const app = appWith(state);

    const first = await app.request("/api/plugins/@penguinharness/pet/state");
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ package: "@penguinharness/pet", state: {} });

    const patch = await app.request("/api/plugins/@penguinharness/pet/state", {
      method: "PATCH",
      body: JSON.stringify({ pets: { a: { name: "Mochi", fullness: 40 } } }),
      headers: { "content-type": "application/json" },
    });
    expect(patch.status).toBe(200);
    expect(await patch.json()).toEqual({
      package: "@penguinharness/pet",
      state: { pets: { a: { name: "Mochi", fullness: 40 } } },
    });

    const second = await app.request("/api/plugins/@penguinharness/pet/state", {
      method: "PATCH",
      body: JSON.stringify({ pets: { a: { mood: { doing: "walk" } } } }),
      headers: { "content-type": "application/json" },
    });
    expect(await second.json()).toEqual({
      package: "@penguinharness/pet",
      state: { pets: { a: { name: "Mochi", fullness: 40, mood: { doing: "walk" } } } },
    });
  });

  it("clamps through the merge: a PATCHed fullness lands in 0–100", async () => {
    const app = appWith(petStateChannel(fakeSettings(new Map()), "@penguinharness/pet"));
    const patch = await app.request("/api/plugins/@penguinharness/pet/state", {
      method: "PATCH",
      body: JSON.stringify({ pets: { a: { fullness: 150 } } }),
      headers: { "content-type": "application/json" },
    });
    expect(await patch.json()).toEqual({
      package: "@penguinharness/pet",
      state: { pets: { a: { fullness: 100 } } },
    });
  });

  it("answers 400 when the PATCH body is not a JSON object", async () => {
    const app = appWith(petStateChannel(fakeSettings(new Map()), "@penguinharness/pet"));
    for (const body of ["[1,2]", "5", "null", "{oops", `"text"`]) {
      const res = await app.request("/api/plugins/@penguinharness/pet/state", {
        method: "PATCH",
        body,
        headers: { "content-type": "application/json" },
      });
      expect(res.status).toBe(400);
    }
  });

  it("rejects POST /cleanup when body is invalid or no option is selected", async () => {
    const app = appWith(petStateChannel(fakeSettings(new Map()), "@penguinharness/pet"));
    for (const body of ["null", "[]", "{}", JSON.stringify({ petState: false })]) {
      const res = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      });
      expect(res.status).toBe(400);
    }
  });

  const endpoint = "/api/plugins/@penguinharness/pet/state";
  function write(app: Hono, method: "PATCH" | "POST", body: unknown) {
    return app.request(method === "POST" ? endpoint + "/cleanup" : endpoint, {
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
  }

  it("rejects late stage writes after removal without changing focus or spending food", async () => {
    const state = petStateChannel(fakeSettings(new Map()), "@penguinharness/pet");
    const app = appWith(state);
    const shared = { food: 3 };
    const b = { id: "b", chatSessionId: "keep" };
    state.merge({ shared, pets: { a: { id: "a", chatSessionId: "gone" }, b }, activePetId: "a" });
    const cleanup = { petId: "a", petState: true };
    const remaining = { shared, pets: { b }, activePetId: "b" };
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await write(app, "POST", cleanup);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ state: remaining });
      expect(state.read()).toEqual(remaining);
    }
    for (const delta of [
      { chatSessionId: "late", chatFigureKey: "whale" },
      { slotX: 0.4 },
      { fullness: 90, mood: { doing: "eat" } },
    ]) {
      const res = await write(app, "PATCH", {
        pets: { a: { id: "a", ...delta } },
        activePetId: "a",
        shared: { food: 2 },
      });
      expect(res.status).toBe(409);
      expect(state.read()).toEqual(remaining);
    }
    const created = await write(app, "PATCH", {
      pets: { c: { id: "c", name: "Mochi", onboarded: true } },
      activePetId: "c",
    });
    expect(created.status).toBe(200);
    expect(state.read()).toMatchObject({ pets: { c: { name: "Mochi" }, b }, activePetId: "c" });
  });

  it("unlinks a missing session locally and preserves other bindings", async () => {
    const state = petStateChannel(fakeSettings(new Map()), "@penguinharness/pet");
    const app = appWith(state);
    const b = { chatSessionId: "keep", chatFigureKey: "whale" };
    state.merge({ pets: { a: { name: "Mochi", chatFigureKey: "old" }, b } });
    const res = await write(app, "POST", { petId: "a", chatSession: true });
    expect(res.status).toBe(200);
    expect(state.read()).toEqual({ pets: { a: { name: "Mochi" }, b } });
  });

  it("keeps pet state on model cleanup errors and propagates the failure", async () => {
    const state = petStateChannel(fakeSettings(new Map()), "@penguinharness/pet");
    const before = state.merge({ pets: { a: { id: "a" } }, activePetId: "a" });
    const app = new Hono();
    app.onError((error, c) => c.json({ message: error.message }, 500));
    app.route(
      endpoint,
      petStateRoutes({
        state,
        clearDownloadedModels: async () => {
          throw new Error("Cannot remove model");
        },
      }),
    );
    const res = await write(app, "POST", { petId: "a", petState: true, downloadedModels: true });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ message: "Cannot remove model" });
    expect(state.read()).toEqual(before);
  });

  it("does not report success when a selected cleanup handler is absent", async () => {
    const state = petStateChannel(fakeSettings(new Map()), "@penguinharness/pet");
    const before = state.merge({ pets: { a: { id: "a" } } });
    const app = appWith(state);
    for (const option of ["driverConfigs", "downloadedModels"]) {
      const res = await write(app, "POST", { petState: true, [option]: true });
      expect(res.status).toBe(500);
      expect(state.read()).toEqual(before);
    }
  });

  it("clears only driver directory fields and leaves invalid settings intact", () => {
    const key = "plugin-config:pet-live2d-coopanion";
    const store = new Map([[key, JSON.stringify({ packDir: "/pack", other: true })]]);
    const group = "pet-live2d-cubism";
    const cubism = "plugin-config:" + group;
    store.set(cubism, JSON.stringify({ [group]: { modelDir: "/model", other: 42 } }));
    const settings = fakeSettings(store);
    expect(clearPetDriverConfigs(settings)).toEqual([key, cubism]);
    expect(JSON.parse(store.get(cubism)!)).toEqual({ [group]: { other: 42 } });
    expect(JSON.parse(store.get(key)!)).toEqual({ other: true });
    expect(clearPetDriverConfigs(settings)).toEqual([]);
    store.set(key, "{broken");
    expect(() => clearPetDriverConfigs(settings)).toThrow();
    expect(store.get(key)).toBe("{broken");
  });

  it("selectively cleans chat session, companion state, driver configs, and downloaded models", async () => {
    const store = new Map<string, string>([
      ["plugin-config:pet-live2d-coopanion", JSON.stringify({ packDir: "/tmp/whale" })],
      ["plugin-config:pet-live2d-cubism", JSON.stringify({ modelDir: "/tmp/haru" })],
    ]);
    const settings = fakeSettings(store);
    const state = petStateChannel(settings, "@penguinharness/pet");
    state.merge({
      shared: { coins: 4 },
      activePetId: "p1",
      pets: {
        p1: {
          id: "p1",
          name: "Whale",
          fullness: 95,
          chatSessionId: "sess-1",
          chatFigureKey: "coopanion-whale",
        },
      },
    });

    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "pet-cleanup-test-"));
    try {
      await mkdir(path.join(tmpRoot, "coopanion", "web"), { recursive: true });
      await writeFile(path.join(tmpRoot, "coopanion", "web", "marker.txt"), "ok");
      await mkdir(path.join(tmpRoot, "custom-keep"), { recursive: true });
      await writeFile(path.join(tmpRoot, "custom-keep", "keep.txt"), "keep");

      const app = new Hono();
      app.route(
        "/api/plugins/@penguinharness/pet/state",
        petStateRoutes({
          state,
          clearDriverConfigs: () => clearPetDriverConfigs(settings),
          clearDownloadedModels: () => clearDownloadedModels(tmpRoot),
        }),
      );

      // 1) Clear only chatSession: keeps name/fullness/coins and driver configs untouched.
      const chatOnly = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
        method: "POST",
        body: JSON.stringify({ chatSession: true }),
        headers: { "content-type": "application/json" },
      });
      expect(chatOnly.status).toBe(200);
      expect(await chatOnly.json()).toMatchObject({
        cleaned: {
          chatSession: true,
          petState: false,
          driverConfigs: false,
          downloadedModels: false,
        },
        state: {
          shared: { coins: 4 },
          activePetId: "p1",
          pets: { p1: { id: "p1", name: "Whale", fullness: 95 } },
        },
      });
      expect(store.get("plugin-config:pet-live2d-coopanion")).toContain("/tmp/whale");

      // 2) Clear petState + sharedState + driverConfigs + downloadedModels: preserves unrelated user dir.
      const fullClean = await app.request("/api/plugins/@penguinharness/pet/state/cleanup", {
        method: "POST",
        body: JSON.stringify({
          petState: true,
          sharedState: true,
          driverConfigs: true,
          downloadedModels: true,
        }),
        headers: { "content-type": "application/json" },
      });
      expect(fullClean.status).toBe(200);
      const body = (await fullClean.json()) as {
        state: Record<string, unknown>;
        cleaned: { clearedDriverConfigs: string[]; removedModelDirs: string[] };
      };
      expect(body.state).toEqual({});
      expect(body.cleaned.clearedDriverConfigs).toEqual([
        "plugin-config:pet-live2d-coopanion",
        "plugin-config:pet-live2d-cubism",
      ]);
      expect(store.get("plugin-config:pet-live2d-coopanion")).toBe("{}");
      expect(store.get("plugin-config:pet-live2d-cubism")).toBe("{}");
      expect(body.cleaned.removedModelDirs).toEqual([path.join(tmpRoot, "coopanion")]);
      expect(existsSync(path.join(tmpRoot, "coopanion"))).toBe(false);
      expect(existsSync(path.join(tmpRoot, "custom-keep", "keep.txt"))).toBe(true);
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("mines token rewards atomically onto the latest stored balance without overwriting spends", () => {
    const state = petStateChannel(fakeSettings(new Map()), "@penguinharness/pet");
    state.merge({ shared: { coins: 2, mined: 1_000_000 } });
    // Simulate a spend down to 1 coin before mining 1.5M new tokens (+1.5 coins).
    state.merge({ shared: { coins: 1 } });
    const after = state.merge({ shared: { mineTokens: 2_500_000 } }) as {
      shared?: { coins?: number; mined?: number; mineTokens?: unknown };
    };
    expect(after.shared?.coins).toBe(2.5);
    expect(after.shared?.mined).toBe(2_500_000);
    expect(after.shared?.mineTokens).toBeUndefined();
    // Stale lower waterline does not add coins twice.
    const repeat = state.merge({ shared: { mineTokens: 2_000_000 } }) as {
      shared?: { coins?: number; mined?: number };
    };
    expect(repeat.shared?.coins).toBe(2.5);
    // Atomic purchase deducts against the latest mined balance without erasing mined rewards.
    const bought = state.merge({ shared: { buyFood: 1 } }) as {
      shared?: { coins?: number; food?: number; buyFood?: unknown };
    };
    expect(bought.shared?.coins).toBe(1.5);
    expect(bought.shared?.food).toBe(2);
    expect(bought.shared?.buyFood).toBeUndefined();
  });
});

describe("PetWebModule", () => {
  it("isolates contributed figure drivers per module instance", () => {
    const driverA: CreatePetFigure = async () => ({
      step() {},
      layout: () => ({ hit: [], bubble: { x: 0, y: 0 } }),
    });
    const driverB: CreatePetFigure = async () => ({
      step() {},
      layout: () => ({ hit: [], bubble: { x: 0, y: 0 } }),
    });

    const mod1 = new PetWebModule();
    mod1.setup({
      contributions: {
        drivers: [{ id: "a", data: { driver: "pkg-a" }, code: driverA }],
      },
      resources: { register: () => () => {}, claim: () => undefined },
    } as never);

    const mod2 = new PetWebModule();
    mod2.setup({
      contributions: {
        drivers: [{ id: "b", data: { driver: "pkg-b" }, code: driverB }],
      },
      resources: { register: () => () => {}, claim: () => undefined },
    } as never);

    expect(mod1.drivers.list()).toEqual(["pkg-a"]);
    expect(mod1.drivers.resolve("pkg-a")).toBe(driverA);
    expect(mod1.drivers.resolve("pkg-b")).toBeUndefined();

    expect(mod2.drivers.list()).toEqual(["pkg-b"]);
    expect(mod2.drivers.resolve("pkg-b")).toBe(driverB);
    expect(mod2.drivers.resolve("pkg-a")).toBeUndefined();
  });
});
