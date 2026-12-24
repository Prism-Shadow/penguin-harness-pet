/**
 * - Walking either way, each foot stays planted while its partner swings and the torso leans over it.
 * - Stopping mid-stride settles the feet and permits a new walk in the opposite direction.
 * - Multiple pets blink independently without stage frames and cancel pending blinks on sleep or disposal.
 * - Dragging interrupts a walk, release drops the pet, and opening chat cancels further travel.
 * - At rest the host can sleep through blinks, wake for speech, and sleep after the wave.
 * - Cheering lifts both feet off the shadow. Sleep interrupts the jump and closes the eyes.
 * - With reduced motion, placement and travel still turn the pet without any follow-up frames.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { penguinFigure } from "../src/web/penguin-figure.js";
import { PenguinPreview } from "../src/web/penguin-preview.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(reduced = false, animate?: () => { cancel(): void }, scale = 1) {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const svg = renderToStaticMarkup(createElement(PenguinPreview, { size: 128 }));
  const styles = new Map<string, CSSStyleDeclaration>();
  function layer(name: string) {
    const style = styles.get(name) ?? ({} as CSSStyleDeclaration);
    styles.set(name, style);
    return style;
  }
  const body = {
    style: {},
    querySelector(selector: string) {
      const attribute = selector.slice(1, -1);
      if (!svg.includes(attribute)) return null;
      return {
        style: layer(attribute.slice("data-penguin-".length)),
        animate: attribute === "data-penguin-eyes" ? animate : undefined,
      };
    },
  } as unknown as HTMLElement;
  const emit = vi.fn();
  const fig = penguinFigure(
    {
      root: body,
      displayScale: () => scale,
      bounds: () => ({ W: 800, H: 480, floorY: 460, S: 1 }),
      emit,
      talk: () => {},
    },
    body,
  );
  fig.step(0);
  return { fig, layer, emit, x: () => fig.layout().hit[0]!.x };
}

function translation(style: CSSStyleDeclaration) {
  const [, x, y] = /translate\(([-\d.e+]+)px, ([-\d.e+]+)px\)/.exec(style.transform)!;
  return { x: Number(x), y: Number(y) };
}

it.each([
  [-1, 1],
  [1, 1],
  [-1, 0.5],
  [1, 0.5],
  [-1, 2],
  [1, 2],
] as const)("plants each step in direction %i at scale %f", (direction, scale) => {
  const { fig, x, layer } = setup(false, undefined, scale);
  const goal = x() + direction * 120 * scale;
  expect(fig.walk!(goal)).toBe(true);
  const contacts: string[] = [];
  let plantedX = 0;
  let samples = 0;
  for (let frame = 0; frame < 180 && fig.nextFrameMs() === 0; frame++) {
    fig.step(1 / 60);
    if (fig.nextFrameMs() === Infinity) break;
    const left = translation(layer('foot="left"'));
    const right = translation(layer('foot="right"'));
    expect(Math.max(left.y, right.y)).toBe(0);
    if (Math.min(left.y, right.y) > -0.1) continue;
    const foot = left.y === 0 ? "left" : "right";
    const contactX = x() + scale * (foot === "left" ? left.x : right.x);
    if (contacts.at(-1) !== foot) {
      contacts.push(foot);
      plantedX = contactX;
    } else {
      expect(contactX).toBeCloseTo(plantedX);
      samples++;
    }
    expect(Math.sign(translation(layer("torso")).x)).toBe(foot === "left" ? -1 : 1);
    expect(Math.sign(translation(layer("face")).x)).toBe(direction);
  }
  expect(samples).toBeGreaterThan(10);
  expect(contacts.length).toBeGreaterThan(3);
  expect(x()).toBe(goal);
  expect(layer('foot="left"').transform).toBe("");
  expect(layer('foot="right"').transform).toBe("");
  expect(fig.nextFrameMs()).toBe(Infinity);
});

it("plants both feet on stop and can run back the other way", () => {
  const { fig, layer, x } = setup();
  fig.walk!(600);
  fig.step(0.12);
  fig.stopWalk!();
  const stopped = x();
  fig.step(0);
  expect(layer('foot="left"').transform).toBe("");
  expect(layer('foot="right"').transform).toBe("");
  expect(fig.nextFrameMs()).toBe(Infinity);
  expect(x()).toBe(stopped);
  fig.walk!(stopped);
  expect(fig.nextFrameMs()).toBe(Infinity);
  fig.walk!(200, true);
  fig.step(0.2);
  expect(x()).toBeLessThan(stopped);
  expect(translation(layer("face")).x).toBeLessThan(0);
});

it("blinks independently without waking the stage and cancels blinks on sleep or disposal", () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  const cancel = vi.fn();
  const blink = vi.fn(() => ({ cancel }));
  const first = setup(false, blink).fig;
  vi.mocked(Math.random).mockReturnValue(0.9);
  const otherBlink = vi.fn(() => ({ cancel: vi.fn() }));
  const second = setup(false, otherBlink).fig;
  vi.advanceTimersToNextTimer();
  expect(blink).toHaveBeenCalledOnce();
  expect(otherBlink).not.toHaveBeenCalled();
  expect(first.nextFrameMs()).toBe(Infinity);
  first.set!({ state: "sleep" });
  expect(cancel).toHaveBeenCalledOnce();
  vi.advanceTimersToNextTimer();
  expect(otherBlink).toHaveBeenCalledOnce();
  second.dispose!();
  vi.advanceTimersByTime(30000);
  expect(blink).toHaveBeenCalledOnce();
  expect(otherBlink).toHaveBeenCalledOnce();
  first.set!({ state: "idle" });
  vi.advanceTimersToNextTimer();
  expect(blink).toHaveBeenCalledTimes(2);
  first.dispose!();
});

it("releases the penguin and stops moving while the chat is open", () => {
  const { fig, x, emit } = setup();
  fig.walk!(200);
  fig.step(0.1);
  fig.pointer!("down", { x: 400, y: 405 });
  fig.pointer!("move", { x: 480, y: 405 });
  expect(fig.walk!(300)).toBe(false);
  fig.pointer!("up", { x: 480, y: 405 });
  fig.pointer!("move", { x: 600, y: 405 });
  fig.step(1);
  expect(emit).toHaveBeenCalledWith("touch", { kind: "poke" });
  expect(x()).toBe(480);
  expect(fig.nextFrameMs()).toBe(Infinity);
  expect(fig.walk!(630)).toBe(true);
  fig.step(0.1);
  expect(x()).toBeGreaterThan(480);
  fig.set!({ dialogOpen: true });
  const stopped = x();
  fig.step(0.1);
  expect(x()).toBe(stopped);
  expect(fig.walk!(350)).toBe(false);
  expect(fig.nextFrameMs()).toBe(Infinity);
});

it("rests between interactions and waves toward the direction of speech", () => {
  const { fig, layer } = setup();
  fig.place!(300, -1);
  fig.step(0);
  expect(fig.nextFrameMs()).toBe(Infinity);
  const beak = layer("beak").transform;
  const wing = layer('wing="left"').transform;
  const scarf = layer("scarf").transform;
  fig.talk!();
  expect(fig.nextFrameMs()).toBe(0);
  fig.step(0.25);
  expect(layer("beak").transform).not.toBe(beak);
  expect(layer('wing="left"').transform).not.toBe(wing);
  expect(layer("scarf").transform).not.toBe(scarf);
  fig.step(1);
  expect(layer("beak").transform).toBe(beak);
  expect(layer('wing="left"').transform).toBe(wing);
  expect(layer("scarf").transform).toBe(scarf);
  expect(fig.nextFrameMs()).toBe(Infinity);
});

it("lands and closes its eyes when sleep interrupts a cheer", () => {
  const { fig, layer } = setup();
  const ground = fig.layout().hit[0]!.y;
  const eyes = layer("eyes").transform;
  const shadow = layer("shadow").transform;
  fig.cue!("cheer");
  fig.talk!();
  fig.step(0.3);
  expect(fig.layout().hit[0]!.y).toBeLessThan(ground);
  expect(layer("shadow").transform).not.toBe(shadow);
  fig.set!({ state: "sleep" });
  fig.step(0);
  expect(fig.layout().hit[0]!.y).toBe(ground);
  expect(layer("eyes").transform).not.toBe(eyes);
  expect(fig.walk!(350)).toBe(false);
  fig.talk!();
  fig.cue!("bounce");
  expect(fig.nextFrameMs()).toBe(Infinity);
  fig.set!({ state: "idle" });
  fig.step(0);
  expect(layer("eyes").transform).toBe(eyes);
});

it("turns and arrives immediately when motion is reduced", () => {
  const { fig, layer, x } = setup(true);
  fig.place!(200, -1);
  fig.step(0);
  expect(translation(layer("face")).x).toBeLessThan(0);
  fig.walk!(555, true);
  fig.talk!();
  fig.cue!("wave");
  fig.step(0);
  expect(x()).toBe(555);
  expect(translation(layer("face")).x).toBeGreaterThan(0);
  expect(fig.nextFrameMs()).toBe(Infinity);
});
