/** Run after build: use the actual generated manifests and Penguin kernel, not a mock slot. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bootModules, defineModule, moduleDefOf } from "@prismshadow/penguin-core/kernel";
import host, { type Live2DDrivers } from "../plugins/live2d/src/web/index.js";
import cubism, {
  CUBISM_DRIVER_ID,
  createFigure as makeCubism,
} from "../plugins/live2d-cubism/src/web/index.js";
import coopanion, {
  COOPANION_DRIVER_ID,
  createFigure as makeCoopanion,
} from "../plugins/live2d-coopanion/src/web/index.js";

async function boot(withPet = false) {
  const packages = [
    ["live2d", host],
    ["live2d-cubism", cubism],
    ["live2d-coopanion", coopanion],
  ] as const;
  const plugins = [
    ...packages,
    ...(withPet
      ? [["pet", (await import("../plugins/pet/src/web/index.js")).default] as const]
      : []),
  ];
  const ifaces = {},
    types = {},
    manifests = {};
  for (const [name] of plugins) {
    const table = JSON.parse(
      readFileSync(
        fileURLToPath(new URL("../plugins/" + name + "/ifaces.json", import.meta.url)),
        "utf8",
      ),
    );
    Object.assign(ifaces, table.ifaces);
    Object.assign(types, table.types);
    Object.assign(manifests, table.modules);
  }
  const children = plugins.map(([, entry]) => {
    const child = moduleDefOf(entry.modules[0], { manifests });
    // No WebApp pages in this headless tree. Keep the real Pet consumer wiring.
    if (child.manifest.name === "PetWebModule")
      return { ...child, manifest: { ...child.manifest, contributes: {} } };
    return child;
  });
  const root = defineModule(
    { name: "Host", kind: "module", requires: {}, provides: {}, contributes: {}, children: ["*"] },
    { create: () => ({ api: {} }), children },
  );
  return bootModules(root, {
    ifaces: { ifaces, types },
    resources: { register: () => () => {}, claim: () => undefined },
  });
}
describe("Penguin Live2D browser plugins", () => {
  it("boots both drivers without Pet", async () => {
    const tree = await boot();
    try {
      const api = tree.api<Live2DDrivers>("Live2DWebModule", "drivers");
      expect(tree.has("PetWebModule")).toBe(false);
      expect(api.resolveLive2D(CUBISM_DRIVER_ID)).toBe(makeCubism);
      expect(api.resolveLive2D(COOPANION_DRIVER_ID)).toBe(makeCoopanion);
    } finally {
      tree.dispose();
    }
  });
  it("makes the same factories available to Pet when installed", async () => {
    const tree = await boot(true);
    try {
      const api = tree.api<{ resolve(id: string): unknown }>("PetWebModule", "drivers");
      expect(api.resolve(CUBISM_DRIVER_ID)).toBe(makeCubism);
      expect(api.resolve(COOPANION_DRIVER_ID)).toBe(makeCoopanion);
    } finally {
      tree.dispose();
    }
  });
});
