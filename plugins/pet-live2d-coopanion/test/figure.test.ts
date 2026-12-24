/**
 * Given a pack at rest, when the host reads layout, only explicit rest permits a delay.
 * Given a quiet body, when input arrives, keep rendering through the reaction.
 * Given a late frame, advance the springs in short steps and paint once.
 */
import { afterEach, expect, it, vi } from "vitest";
import { CoopanionFigure } from "../src/web/figure.js";

afterEach(() => vi.restoreAllMocks());

const rest = { mode: "idle", moving: false, pressing: false, busy: false };
const geometry = { hit: [{ x: 100, y: 40, r: 16 }], bubble: { x: 100, y: 20 } };

it("uses the pack's activity flags without a second layout read", () => {
  const layout = vi.fn(() => ({ ...geometry, ...rest }));
  const pet = new CoopanionFigure({ layout }, {} as HTMLElement);
  expect(pet.nextFrameMs()).toBe(0);
  for (const mode of ["idle", "sleep", "sit"]) {
    layout.mockReturnValue({ ...geometry, ...rest, mode });
    expect(pet.layout()).toMatchObject(geometry);
    expect(pet.nextFrameMs()).toBeGreaterThan(0);
    expect(pet.nextFrameMs()).toBeLessThanOrEqual(1000 / 30);
  }
  expect(layout).toHaveBeenCalledTimes(3);
  for (const flags of [{ moving: true }, { pressing: true }, { busy: true }, { mode: "wake" }]) {
    layout.mockReturnValue({ ...geometry, ...rest, ...flags });
    pet.layout();
    expect(pet.nextFrameMs()).toBe(0);
  }
  layout.mockReturnValue({ ...geometry, ...rest });
  pet.step(0.016);
  expect(pet.nextFrameMs()).toBeGreaterThan(0);
  layout.mockReturnValue({ ...geometry, ...rest, moving: true });
  pet.step(0.032);
  expect(pet.nextFrameMs()).toBe(0);
  const unknown = new CoopanionFigure({ layout: () => geometry }, {} as HTMLElement);
  unknown.layout();
  expect(unknown.nextFrameMs()).toBe(0);
});

it("resumes immediately on input and keeps dialogue and speaking live", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(0);
  const pointer = vi.fn();
  const pet = new CoopanionFigure(
    { pointer, layout: () => ({ ...geometry, ...rest }) },
    {} as HTMLElement,
  );
  pet.layout();
  pet.pointer("down", { x: 100, y: 40 });
  expect(pointer).toHaveBeenCalledWith("down", { x: 100, y: 40 });
  expect(pet.nextFrameMs()).toBe(0);
  pet.pointer("up", null);
  clock.mockReturnValue(2000);
  expect(pet.nextFrameMs()).toBeGreaterThan(0);
  pet.cue("bounce");
  expect(pet.nextFrameMs()).toBe(0);
  pet.do("happy");
  clock.mockReturnValue(5000);
  expect(pet.nextFrameMs()).toBe(0);
  pet.set({ state: "speaking" });
  clock.mockReturnValue(10000);
  expect(pet.nextFrameMs()).toBe(0);
  pet.set({ state: "idle", dialogOpen: true });
  clock.mockReturnValue(15000);
  expect(pet.nextFrameMs()).toBe(0);
  pet.set({ dialogOpen: false });
  expect(pet.nextFrameMs()).toBeGreaterThan(0);
});

it("paints once per host step and releases the rig only once", () => {
  const step = vi.fn();
  const dispose = vi.fn();
  const remove = vi.fn();
  const pet = new CoopanionFigure({ step, dispose }, { remove } as unknown as HTMLElement);
  pet.step(0.016);
  pet.step(0.09);
  pet.dispose();
  pet.dispose();
  pet.step(0.016);
  expect(step.mock.calls).toEqual([
    [0.016, true],
    [0.045, false],
    [0.045, true],
  ]);
  expect(dispose).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
});
