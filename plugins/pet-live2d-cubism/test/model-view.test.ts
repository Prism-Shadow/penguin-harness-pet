/**
 * Given a model on a large stage, walking and mirroring keep its stage projection
 * and pixel density without reallocating the backing store.
 * Given animated geometry beyond the rest pose, expand before painting it.
 * Given a bust at fractional DPR, preserve the waist cutoff through a resize.
 * Given a model load failure, release the figure's context slot immediately.
 */
import { expect, it, vi } from "vitest";
import { CubismPet } from "../src/web/figure.js";
import { ModelView } from "../src/web/model-view.js";

function scene() {
  const vertices = new Float32Array([-1, -2, 2, 2]);
  const mesh = { count: 1, vertexPositions: [vertices], vertexCounts: [2] };
  const view = new ModelView(mesh);
  let width = 0,
    height = 0,
    writes = 0;
  const canvas = {
    style: {},
    get width() {
      return width;
    },
    set width(px: number) {
      width = px;
      writes++;
    },
    get height() {
      return height;
    },
    set height(px: number) {
      height = px;
      writes++;
    },
  } as HTMLCanvasElement;
  return { mesh, vertices, view, canvas, writes: () => writes };
}

const stage = { W: 1920, H: 1080 };
const full = { x: 1200, groundY: 2124, scale: 400, cropRatio: 1 };

it("keeps the same stage pixels and buffer across walks, turns and stage edges", () => {
  const { view, mesh, canvas, writes } = scene();
  for (const x of [1200, 1200.25, 40, 3800]) {
    const local = view.fit(canvas, stage, 2, { ...full, x }, mesh);
    const { width, height, style } = canvas;
    expect(width * height).toBeLessThan(stage.W * stage.H);
    expect(parseFloat(style.width) * 2).toBe(width);
    expect(parseFloat(style.height) * 2).toBe(height);
    const [dx, dy] = style.transform.match(/[-.\d]+/g)!.map(Number) as [number, number];
    expect(dx).toBeGreaterThanOrEqual(0);
    expect(dx + width / 2).toBeLessThanOrEqual(stage.W);
    for (const facing of [1, -1] as const) {
      const m = view.matrix(width, height, local, facing);
      // Probe the rightmost vertex and the foot in stage pixels.
      expect(dx * 2 + ((1 + m[0]! * 2 + m[12]!) * width) / 2).toBeCloseTo(x + facing * 200 - 50);
      expect(dy * 2 + ((1 + m[5]! * 2 - m[13]!) * height) / 2).toBeCloseTo(full.groundY);
    }
  }
  expect(writes()).toBe(2);
});

it("grows for outstretched limbs without shrinking on the return stroke", () => {
  const { view, mesh, vertices, canvas, writes } = scene();
  view.fit(canvas, stage, 2, full, mesh);
  vertices.set([-6, -2, 2, 5]);
  const local = view.fit(canvas, stage, 2, full, mesh);
  for (const facing of [1, -1] as const) {
    const m = view.matrix(canvas.width, canvas.height, local, facing);
    expect(Math.abs(-6 * m[0]! + m[12]!)).toBeLessThan(1);
    expect(Math.abs(5 * m[5]! + m[13]!)).toBeLessThan(1);
  }
  const expanded = writes();
  expect(expanded).toBeGreaterThan(2);
  vertices.set([-1, -2, 2, 2]);
  view.fit(canvas, stage, 2, full, mesh);
  expect(writes()).toBe(expanded);
});

it("keeps the bust crop flush with the stage bottom at fractional DPR and on small stages", () => {
  const { view, mesh, canvas } = scene();
  for (const size of [
    { W: 1537, H: 901 },
    { W: 160, H: 100 },
  ]) {
    const dpr = 1.25;
    const at = { x: (size.W * dpr) / 2, groundY: size.H * dpr, scale: 300, cropRatio: 0.5 };
    const local = view.fit(canvas, size, dpr, at, mesh);
    const m = view.matrix(canvas.width, canvas.height, local, 1);
    const H = Math.round(size.H * dpr);
    expect(canvas.width).toBeLessThanOrEqual(Math.round(size.W * dpr));
    expect(canvas.height).toBeLessThanOrEqual(H);
    expect(H - canvas.height + ((1 - m[13]!) * canvas.height) / 2).toBeCloseTo(at.groundY);
    expect(m[5]! * canvas.height).toBeCloseTo(at.scale);
  }
});

it("releases the dedicated WebGL context once when the model fails to load", async () => {
  const loseContext = vi.fn();
  const remove = vi.fn();
  const canvas = {
    getContext: () => ({
      getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext } : null),
    }),
    remove,
  } as unknown as HTMLCanvasElement;
  const pet = new CubismPet(
    canvas,
    {
      root: {} as HTMLElement,
      bounds: () => ({ ...stage, floorY: stage.H, S: 1 }),
      emit: vi.fn(),
      talk: vi.fn(),
    },
    {},
  );
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  try {
    await expect(pet.load()).rejects.toThrow("404");
    expect(loseContext).toHaveBeenCalledOnce();
    pet.dispose();
    expect(loseContext).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
