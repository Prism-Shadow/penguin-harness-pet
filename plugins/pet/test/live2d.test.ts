import { describe, it, expect } from "vitest";
import { live2DId } from "../src/web/contract.js";
describe("saved figure drivers", () => {
  it("only maps the former first-party drivers", () => {
    for (const engine of ["coopanion", "cubism"]) {
      expect(live2DId("@penguinharness/pet-live2d-" + engine)).toBe(
        "@penguinharness/live2d-" + engine,
      );
    }
    for (const id of [
      "none",
      "",
      "@thirdparty/pet-live2d-cubism",
      "@penguinharness/live2d-cubism",
    ]) {
      expect(live2DId(id)).toBe(id);
    }
  });
});
