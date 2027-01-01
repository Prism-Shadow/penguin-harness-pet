import { afterEach, expect, it, vi } from "vitest";
import { StageClock } from "../src/web/stage-clock.js";
import { createSurfacePainter } from "../src/web/stage-surfaces.js";
import type { PetFigureInstance } from "../src/web/contract.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = Object.assign(new EventTarget(), {
    setTimeout,
    clearTimeout,
    innerWidth: 800,
    innerHeight: 600,
  });
  const pending = new Map<number, FrameRequestCallback>();
  let next = 0;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pending.set(++next, callback);
    return next;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  const tick = (ms = 16) => {
    vi.advanceTimersByTime(ms);
    const callbacks = Array.from(pending.values());
    pending.clear();
    for (const cb of callbacks) cb(performance.now());
  };
  const clock = new StageClock();
  const pet = (delay?: number) =>
    ({
      step: vi.fn(),
      resize: vi.fn(),
      layout: () => ({ hit: [], bubble: { x: 400, y: 400 } }),
      ...(delay !== undefined && { nextFrameMs: () => delay }),
    }) satisfies PetFigureInstance;
  return { doc, win, pending, tick, clock, pet };
}

it("shares one frame across pets, suspends idle ones and wakes a single pet on demand", () => {
  const { clock, pending, pet, tick } = setup();
  const pets = Array.from({ length: 8 }, () => pet(Infinity));
  const paint = vi.fn();
  const remove = pets.map((p) => clock.add(p, paint));
  expect(pending.size).toBe(1);
  tick();
  expect(paint).toHaveBeenCalledTimes(8);
  expect(pending.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  tick(5000);
  clock.wake(pets[0]!);
  clock.wake(pets[0]!);
  tick();
  expect(paint).toHaveBeenCalledTimes(9);
  expect(pets[0]!.step).toHaveBeenLastCalledWith(0.016);
  for (const stop of remove) stop();
});

it("keeps legacy drivers running, suspends hidden pages and detaches after the last pet", () => {
  const { clock, pending, doc, win, pet, tick } = setup();
  const live = pet();
  const stop = clock.add(live, vi.fn());
  tick();
  tick();
  expect(live.step).toHaveBeenCalledTimes(2);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  clock.wake(live);
  tick(10000);
  expect(pending.size).toBe(0);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  tick();
  expect(live.step).toHaveBeenLastCalledWith(0.016);
  win.dispatchEvent(new Event("resize"));
  expect(live.resize).toHaveBeenCalledTimes(1);
  stop();
  win.dispatchEvent(new Event("resize"));
  expect(live.resize).toHaveBeenCalledTimes(1);
  expect(pending.size).toBe(0);
});

it("cancels an idle alarm for immediate input and cleans it up on disposal", () => {
  const { clock, pending, tick, pet } = setup();
  const slow = pet(500);
  const stop = clock.add(slow, vi.fn());
  tick();
  expect(pending.size).toBe(0);
  expect(vi.getTimerCount()).toBe(1);
  tick(500);
  expect(slow.step).toHaveBeenCalledTimes(2);
  clock.wake(slow);
  expect(vi.getTimerCount()).toBe(0);
  tick();
  expect(slow.step).toHaveBeenCalledTimes(3);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});

it("isolates a failed driver without stopping its neighbors", () => {
  const { clock, pet, tick } = setup();
  const broken = pet(),
    live = pet();
  vi.spyOn(console, "error").mockImplementation(() => {});
  broken.step.mockImplementation(() => {
    throw Error("Driver failed");
  });
  const remove = clock.add(broken, vi.fn());
  const stop = clock.add(live, vi.fn());
  tick();
  tick();
  expect(broken.step).toHaveBeenCalledTimes(1);
  expect(live.step).toHaveBeenCalledTimes(2);
  remove();
  stop();
});

it("does not synchronously measure chat on every moving frame", () => {
  setup();
  const read = vi.fn(() => 320);
  const el = {
    style: {},
    get offsetWidth() {
      return read();
    },
    offsetHeight: 48,
  } as unknown as HTMLElement;
  const surfaces = createSurfacePainter();
  const paint = (x: number) => surfaces.paint({ hit: [], bubble: { x, y: 400 } }, null, el, null);
  paint(400);
  paint(500);
  expect(read).toHaveBeenCalledTimes(1);
  expect(el.style.translate).toBe("340px 342px");
  surfaces.invalidate();
  paint(510);
  expect(read).toHaveBeenCalledTimes(2);
});
