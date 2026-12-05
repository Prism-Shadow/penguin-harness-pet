/**
 * The pet's CLI command contribution: the data half as the class declares it (the page, the
 * command and the routes), and the code half (`registerPetCommands`) against a fake state
 * channel — the same shape `setup` closes over, the commander node the server would locate
 * for the `pet` key.
 */
import { describe, expect, it } from "vitest";
import { Command } from "commander";
import { cliCommandKeyFault } from "@prismshadow/penguin-core/cli";
import { Pet } from "../src/index.js";
import { registerPetCommands } from "../src/server/cli-commands.js";
import { mergePetState } from "../src/server/pet-state.js";
import type { PetStateChannel } from "../src/server/settings.js";
import { PetPage, PetStageLayer, PetWebModule, type CreatePetFigure } from "../src/web/index.js";

const META = Symbol.for("@prismshadow/penguin-core/kernel:meta");
const FIELDS = Symbol.for("@prismshadow/penguin-core/kernel:fields");

/** Captures the process streams for the duration of one fn, the way a server run does. */
async function capture(fn: () => Promise<unknown> | unknown) {
  const out = { text: "" };
  const err = { text: "" };
  const stdout = process.stdout.write;
  const stderr = process.stderr.write;
  const priorExit = process.exitCode;
  process.stdout.write = ((c: unknown) => {
    out.text += String(c);
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((c: unknown) => {
    err.text += String(c);
    return true;
  }) as typeof process.stderr.write;
  process.exitCode = 0;
  try {
    await fn();
    return { out: out.text, err: err.text, exitCode: process.exitCode ?? 0 };
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    process.exitCode = priorExit;
  }
}

/** The state channel, as `setup` builds it over the settings store: in-memory here. */
function fakeState(initial: Record<string, unknown> = {}): PetStateChannel & {
  doc: Record<string, unknown>;
  merges: Array<Record<string, unknown>>;
} {
  const fake = {
    doc: structuredClone(initial),
    merges: [] as Array<Record<string, unknown>>,
  };
  return {
    doc: fake.doc,
    merges: fake.merges,
    read: () => structuredClone(fake.doc),
    merge(update) {
      fake.merges.push(structuredClone(update));
      fake.doc = mergePetState(fake.doc, update);
      return structuredClone(fake.doc);
    },
    reset() {
      fake.doc = {};
      return {};
    },
  };
}

function registered(state: PetStateChannel, language: "en" | "zh" = "en") {
  const program = new Command();
  program.name("penguin").exitOverride();
  registerPetCommands(program as never, state, language);
  return program;
}

describe("the data half", () => {
  it("contributes a card, a command and its own state routes on the server, with no iframe page", () => {
    void new Pet();
    const meta = (Pet as unknown as Record<symbol, { contributes: Record<string, unknown[]> }>)[
      META
    ]!;
    expect(meta.contributes["WebModule.pages"]).toBeUndefined();

    const commands = meta.contributes["PluginCliCommandsProvider.commands"] as Array<
      Record<string, unknown>
    >;
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      id: "pet.cmd",
      key: "pet",
      summary: { en: expect.any(String), zh: expect.any(String) },
    });

    const routes = meta.contributes["HttpModule.routes"] as Array<Record<string, unknown>>;
    expect(routes).toHaveLength(2);
    expect(routes[0]).toMatchObject({
      id: "PetStateRoutes.routes",
      prefix: "/api/plugins/@penguinharness/pet/state",
      auth: "user",
      order: 69,
    });
    expect(routes[1]).toMatchObject({
      id: "PetModelRoutes.routes",
      prefix: "/api/plugins/@penguinharness/pet/models",
      auth: "user",
      order: 69,
    });

    const bind = (Pet as unknown as Record<symbol, { bind: Map<string, string> }>)[FIELDS]!.bind;
    expect(bind.get("pet")).toBe("pet.cmd");
    expect(bind.get("routes")).toBe("PetStateRoutes.routes");
    expect(bind.get("modelRoutes")).toBe("PetModelRoutes.routes");
  });

  it("PetWebModule contributes the stage layer and /pet page to WebAppModule, and collects figure drivers", () => {
    const webMod = new PetWebModule();
    expect(webMod.layer).toBe(PetStageLayer);
    expect(webMod.page).toBe(PetPage);

    const meta = (
      PetWebModule as unknown as Record<symbol, { contributes: Record<string, unknown[]> }>
    )[META]!;
    expect(meta.contributes["WebAppModule.layers"]).toEqual([{ id: "pet.layer", order: 30 }]);
    expect(meta.contributes["WebAppModule.pages"]).toEqual([
      {
        id: "pet.page",
        key: "pet",
        path: "/pet",
        frame: "shell",
        nav: "none",
        admin: false,
        released: true,
        order: 95,
        title: "Pet",
        titleZh: "宠物",
      },
      {
        id: "pet.embed",
        key: "pet-embed",
        path: "/pet/embed",
        frame: "bare",
        nav: "none",
        admin: false,
        released: true,
        order: 96,
        title: "Pet",
        titleZh: "宠物",
      },
    ]);

    const fakeDriver: CreatePetFigure = async () => ({
      step: () => {},
      layout: () => ({ hit: [], bubble: { x: 0, y: 0 } }),
    });
    webMod.setup({
      contributions: {
        drivers: [
          {
            id: "test.driver",
            from: "/TestDriver",
            data: { driver: "@test/pet-driver" },
            code: fakeDriver,
          },
        ],
      },
    } as never);
    expect(webMod.drivers.resolve("@test/pet-driver")).toBe(fakeDriver);
    expect(webMod.drivers.list()).toContain("@test/pet-driver");
  });

  it("the key is a valid command path", () => {
    expect(cliCommandKeyFault("pet")).toBeNull();
  });
});

describe("the code half", () => {
  it("status prints the name and fullness from the state", async () => {
    const state = fakeState({ pets: { p1: { name: "Mochi", fullness: 42 } } });
    const program = registered(state);
    const run = await capture(() => program.parseAsync(["status"], { from: "user" }));
    expect(run.exitCode).toBe(0);
    expect(run.out).toContain("Mochi");
    expect(run.out).toContain("42/100");
    expect(state.merges).toHaveLength(0);
  });

  it("status speaks the language the server resolved", async () => {
    const state = fakeState({ pets: { p1: { fullness: 42 } } });
    const program = registered(state, "zh");
    const run = await capture(() => program.parseAsync(["status"], { from: "user" }));
    expect(run.out).toContain("饱食度");
    expect(run.out).toContain("宠物");
  });

  it("feed eats a portion from the pantry and prints what the merge kept", async () => {
    const state = fakeState({
      shared: { food: 2 },
      pets: { p1: { name: "Mochi", fullness: 90 } },
    });
    const program = registered(state);
    const run = await capture(() => program.parseAsync(["feed"], { from: "user" }));
    expect(run.exitCode).toBe(0);
    expect(state.merges).toEqual([{ shared: { food: 1 }, pets: { p1: { fullness: 100 } } }]);
    expect(run.out).toContain("100/100");
    expect(run.out).toContain("1 portion");
  });

  it("feed takes several portions at once", async () => {
    const state = fakeState({
      shared: { food: 3 },
      pets: { p1: { fullness: 10 } },
    });
    const program = registered(state);
    const run = await capture(() =>
      program.parseAsync(["feed", "--portions", "2"], { from: "user" }),
    );
    expect(run.exitCode).toBe(0);
    expect(state.merges).toEqual([{ shared: { food: 1 }, pets: { p1: { fullness: 50 } } }]);
  });

  it("feed refuses a short pantry and a portion count that is not a positive whole number", async () => {
    const state = fakeState({
      shared: { food: 1 },
      pets: { p1: { fullness: 10 } },
    });
    const program = registered(state);
    const short = await capture(() =>
      program.parseAsync(["feed", "--portions", "2"], { from: "user" }),
    );
    expect(short.exitCode).toBe(1);
    expect(short.err).toContain("not enough food");
    expect(state.merges).toHaveLength(0);

    const bad = await capture(() =>
      program.parseAsync(["feed", "--portions", "0"], { from: "user" }),
    );
    expect(bad.exitCode).toBe(1);
    expect(bad.err).toContain("positive whole number");
  });

  it("name merges the name, say merges the bubble", async () => {
    const state = fakeState({ pets: { p1: { name: "Init" } } });
    const program = registered(state);
    await capture(() => program.parseAsync(["name", "Mochi"], { from: "user" }));
    expect(state.merges[0]).toEqual({ pets: { p1: { name: "Mochi" } } });
    await capture(() => program.parseAsync(["say", "hello"], { from: "user" }));
    expect(state.merges[1]).toEqual({ pets: { p1: { mood: { bubble: "hello", doing: "idle" } } } });
  });

  it("unknown subcommands fail the run", async () => {
    const state = fakeState();
    const program = registered(state);
    const run = await capture(() => program.parseAsync(["typo"], { from: "user" }).catch(() => {}));
    expect(run.err).toContain("typo");
    expect(state.merges).toHaveLength(0);
  });

  it("a state channel that throws fails the command on stderr, not the module", async () => {
    const program = new Command();
    program.name("penguin").exitOverride();
    registerPetCommands(
      program as never,
      {
        read: () => {
          throw new Error("store gone");
        },
        merge: () => {
          throw new Error("store gone");
        },
        reset: () => {
          throw new Error("store gone");
        },
      },
      "en",
    );
    const run = await capture(async () => {
      // A handler's throw rejects the parse (commander does not print it itself).
      await expect(program.parseAsync(["status"], { from: "user" })).rejects.toThrow("store gone");
    });
    expect(run.out).toBe("");
  });

  it("reads and writes shared pantry and active pet in multi-pet state", async () => {
    const state = fakeState({
      shared: { food: 4, coins: 2.5 },
      activePetId: "default_project/pet",
      pets: {
        "default_project/pet": { id: "default_project/pet", name: "Sakana", fullness: 50 },
      },
    });
    const program = registered(state);
    const feedRun = await capture(() => program.parseAsync(["feed"], { from: "user" }));
    expect(feedRun.exitCode).toBe(0);
    expect(feedRun.out).toContain("Sakana");
    expect(feedRun.out).toContain("70/100");
    expect(feedRun.out).toContain("3 portion(s) left");
    expect(state.merges[0]).toMatchObject({
      shared: { food: 3 },
      pets: { "default_project/pet": { fullness: 70 } },
    });

    await capture(() => program.parseAsync(["name", "Mochi"], { from: "user" }));
    expect(state.merges[1]).toEqual({
      pets: { "default_project/pet": { name: "Mochi" } },
    });

    // When `pets` is an empty authoritative map, `name` and `say` fail instead of writing legacy facets.
    const emptyMulti = fakeState({ shared: { food: 2 }, pets: {} });
    const emptyProg = registered(emptyMulti);
    const emptyName = await capture(() => emptyProg.parseAsync(["name", "Ghost"], { from: "user" }));
    const emptySay = await capture(() => emptyProg.parseAsync(["say", "hi"], { from: "user" }));
    expect(emptyName.exitCode).toBe(1);
    expect(emptySay.exitCode).toBe(1);
    expect(emptyMulti.merges).toHaveLength(0);
  });
});
