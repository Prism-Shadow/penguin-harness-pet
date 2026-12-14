import { describe, expect, it } from "vitest";
import { createRegistry, type CreateFigure, type FigureStage } from "../src/web/sdk.js";
import { Live2DWebModule } from "../src/web/index.js";

const stage = {} as FigureStage;
const factory: CreateFigure = async () => ({
  step() {},
  layout: () => ({ hit: [], bubble: { x: 0, y: 0 } }),
});
describe("Live2D as a standalone host", () => {
  it("rejects unknown ids instead of silently substituting another figure", async () => {
    const registry = createRegistry();
    registry.register("demo", factory);
    await expect(registry.create("other", stage)).rejects.toThrow("other");
    expect(() => registry.register("demo", factory)).toThrow("Duplicate");
  });
  it("isolates registries and forwards a caller-owned model unchanged", async () => {
    const registry = createRegistry();
    const source = { settings: {}, read: async () => new ArrayBuffer(0) };
    const unregister = registry.register("model", async (s, config) => {
      expect(s).toBe(stage);
      expect(config.model).toBe(source);
      return factory(s, config);
    });
    const figure = await registry.create("model", stage, { model: source });
    expect(figure.layout().hit).toEqual([]);
    expect(createRegistry().list()).toEqual([]);
    unregister();
    expect(registry.resolve("model")).toBeUndefined();
  });
  it("does not unregister a replacement when a caller disposes twice", () => {
    const registry = createRegistry();
    const release = registry.register("demo", factory);
    release();
    registry.register("demo", factory);
    release();
    expect(registry.resolve("demo")).toBe(factory);
  });
  it("exposes only the contributions of the current browser container", () => {
    const host = new Live2DWebModule();
    host.setup({
      contributions: { drivers: [{ data: { driver: "test" }, code: factory }] },
    } as never);
    const other = new Live2DWebModule();
    other.setup({ contributions: {} } as never);
    expect(host.drivers.listLive2D()).toEqual(["test"]);
    expect(host.drivers.resolveLive2D("test")).toBe(factory);
    expect(other.drivers.listLive2D()).toEqual([]);
  });
});
