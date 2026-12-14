import { afterEach, describe, expect, it, vi } from "vitest";
import type { FigureStage, ModelSource } from "@penguinharness/live2d/sdk";
import { createFigure } from "../src/web/driver.js";

const model = vi.hoisted(() => ({ apply: vi.fn(), dispose: vi.fn() }));
vi.mock("../src/web/cubism-model.js", () => ({
  CubismFigureModel: class {
    constructor(
      _gl: unknown,
      private readonly options: ModelSource,
    ) {}
    async load() {
      await this.options.read("body.moc3");
    }
    resize() {}
    draw() {}
    apply = model.apply;
    dispose = model.dispose;
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function setup() {
  const canvas = { setAttribute: vi.fn(), style: {}, getContext: () => ({}), remove: vi.fn() };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("devicePixelRatio", 1);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const stage: FigureStage = {
    root: { appendChild: vi.fn() } as unknown as HTMLElement,
    bounds: () => ({ W: 900, H: 500, S: 48, floorY: 500 }),
    emit() {},
    talk() {},
  };
  return { canvas, stage, request };
}

describe("Cubism with a host-owned model", () => {
  it("uses only the supplied model reader and releases manual mouth drive", async () => {
    const { canvas, stage, request } = setup();
    const read = vi.fn(async () => new ArrayBuffer(16));
    const figure = await createFigure(stage, {
      model: { settings: { FileReferences: { Moc: "body.moc3" } }, read },
      figure: { heightRatio: 0.9 },
    });
    expect(read).toHaveBeenCalledWith("body.moc3");
    expect(request).not.toHaveBeenCalled();
    expect(figure.layout().hit[0]?.x).toBe(450);
    for (const level of [2, 0.42, Number.NaN, null]) {
      figure.setMouth(level);
      figure.step(1 / 60);
    }
    expect(model.apply.mock.calls.map(([v]) => v.mouth)).toEqual([1, 0.42, 0, 0]);
    figure.dispose();
    expect(canvas.remove).toHaveBeenCalled();
  });
  it("does not fall back to a server model when a local resource is missing", async () => {
    const { canvas, stage, request } = setup();
    await expect(
      createFigure(stage, {
        model: {
          settings: { FileReferences: { Moc: "body.moc3" } },
          read: async () => {
            throw Error("missing body");
          },
        },
      }),
    ).rejects.toThrow("missing body");
    expect(request).not.toHaveBeenCalled();
    expect(canvas.remove).toHaveBeenCalled();
  });
});
