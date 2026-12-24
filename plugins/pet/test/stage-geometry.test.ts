/**
 * Given a bottom-aligned figure, resizing it also moves the hit target and speech anchor.
 * Given a figure near either edge, its panel stays inside the actual visual viewport.
 * Given a streaming reply, its size never moves the composer or covers its input.
 * Given a keyboard or small screen, the panels share the usable space.
 */
import { describe, expect, it, vi } from "vitest";
import { placeSurfaces, projectFigure, scaleFigure } from "../src/web/stage-geometry.js";
import { newPetSlot, type PetRecord } from "../src/web/multi-pet.js";

const view = { width: 1024, height: 768, top: 0, left: 0 };
const layout = { hit: [{ x: 400, y: 690, r: 50 }], bubble: { x: 400, y: 620 } };
const input = { width: 320, height: 52 };
const short = { width: 136, height: 40 };

describe("Stage layout", () => {
  it.each([0.5, 1, 1.5, 2])("keeps a %sx pet and its hit targets on the same baseline", (scale) => {
    const projected = projectFigure(layout, view, scale);
    const hit = projected.layout.hit[0]!;
    expect(hit.r).toBe(50 * scale);
    expect(view.height - hit.y).toBe(78 * scale);
    expect(projected.inverse(hit)).toEqual({ x: 400, y: 690 });
    expect(projected.inverse(projected.layout.bubble)).toEqual(layout.bubble);
    const { input: box } = placeSurfaces(projected.layout, view, input, null);
    expect(box!.x + input.width / 2).toBe(hit.x);
    expect(box!.y + input.height).toBeLessThan(projected.layout.bubble.y);
  });

  it.each([-50, 1020, 1630])("keeps a previously saved x of %s reachable after a resize", (x) => {
    const projected = projectFigure(
      { hit: [{ ...layout.hit[0]!, x }], bubble: { x, y: 620 } },
      view,
      2,
    );
    const hit = projected.layout.hit[0]!;
    expect(hit.x - hit.r).toBeGreaterThanOrEqual(0);
    expect(hit.x + hit.r).toBeLessThanOrEqual(view.width);
    expect(projected.inverse(hit).x).toBe(x);
    const { input: box, bubble } = placeSurfaces(projected.layout, view, input, short);
    expect(box!.x).toBeGreaterThan(0);
    expect(box!.x + input.width).toBeLessThan(view.width);
    expect(bubble!.y + short.height).toBeLessThan(box!.y);
  });

  it("holds the input still when the response grows", () => {
    const a = placeSurfaces(layout, view, input, short);
    const b = placeSurfaces(layout, view, input, { width: 300, height: 210 });
    expect(a.input).toEqual(b.input);
    expect(b.bubble!.y + 210).toBeLessThan(a.input!.y);
  });

  it("uses measured error height and the visible area above the keyboard", () => {
    const screen = { width: 320, height: 320, left: 130, top: 80 };
    const { input: box, bubble } = placeSurfaces(
      layout,
      screen,
      { width: 300, height: 104 },
      short,
    );
    expect(box!.x).toBe(140);
    expect(box!.y + 104).toBeLessThan(400);
    expect(bubble!.y + short.height).toBeLessThan(box!.y);
  });

  it("places a reply below the input when the figure fills the viewport", () => {
    const projected = projectFigure(layout, { ...view, height: 768 }, 12);
    const { input: box, bubble } = placeSurfaces(projected.layout, view, input, short);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(bubble!.y).toBeGreaterThan(box!.y + input.height);
  });
});

it("gives a new pet its own slot after the fourth pet and respects manual moves", () => {
  const pets: PetRecord[] = [];
  for (let i = 0; i < 6; i++) {
    const slotX = newPetSlot(pets);
    expect(pets.every((p) => Math.abs(p.slotX! - slotX) > 0.09)).toBe(true);
    pets.push({ id: String(i), slotX });
  }
  expect(newPetSlot([{ id: "manual", slotX: 0.64 }])).not.toBe(0.64);
});

it("keeps separate pet anchors proportional when the window narrows", () => {
  vi.stubGlobal("window", { innerWidth: 1440, innerHeight: 900 });
  try {
    const place = vi.fn();
    const scaled = scaleFigure(
      { step: vi.fn(), layout: () => ({ ...layout, hit: [{ x: 1080, y: 600, r: 50 }] }), place },
      { style: {} } as HTMLElement,
      () => 1,
      vi.fn(),
    );
    vi.stubGlobal("window", { innerWidth: 1024, innerHeight: 900 });
    scaled.resize!();
    expect(place).toHaveBeenCalledWith(768, -1);
  } finally {
    vi.unstubAllGlobals();
  }
});
