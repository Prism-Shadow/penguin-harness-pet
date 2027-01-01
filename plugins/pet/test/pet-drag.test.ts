import { describe, expect, it, vi } from "vitest";
import type { PetFigureInstance } from "../src/web/contract.js";
import { createPetDrag } from "../src/web/use-pet-drag.js";

function pointer(type: string, values: Partial<PointerEvent> = {}) {
  return Object.assign(new Event(type), {
    isPrimary: true,
    pointerType: "mouse",
    pointerId: 7,
    button: 0,
    buttons: type.endsWith("up") ? 0 : 1,
    clientX: 435,
    clientY: 520,
    ...values,
  }) as PointerEvent;
}

function setup() {
  const view = Object.assign(new EventTarget(), { innerWidth: 1000 });
  const target = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view },
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  });
  const hit = { x: 400, y: 500, r: 120 };
  const onDrop = vi.fn();
  const poke = vi.fn();
  const place = vi.fn((x: number, _facing: number) => {
    hit.x = x;
  });
  const figureRef: { current: PetFigureInstance | null } = { current: null };
  const drag = createPetDrag(figureRef);
  const native = vi.fn<NonNullable<PetFigureInstance["pointer"]>>((type, at) => {
    if (type === "down" && !drag.isActive()) poke();
    if (type === "move" && at) Object.assign(hit, at);
  });
  const figure: PetFigureInstance = {
    step() {},
    layout: () => ({ hit: [hit], bubble: hit }),
    stopWalk: vi.fn(),
    pointer: native,
    place,
  };
  figureRef.current = figure;

  const down = (values?: Partial<PointerEvent>) =>
    drag.begin(target as unknown as HTMLElement, pointer("pointerdown", values), onDrop);
  const fire = (type: string, values?: Partial<PointerEvent>) =>
    (type === "lostpointercapture" ? target : view).dispatchEvent(pointer(type, values));
  return { drag, view, target, figure, figureRef, hit, down, fire, onDrop, poke, native, place };
}

describe("pet stage drag", () => {
  it("keeps the grab offset on both axes and gives native movement exclusive control", () => {
    const { down, fire, native, place, onDrop, poke, target } = setup();
    down();
    fire("pointermove", { clientX: 437 });
    expect(native).not.toHaveBeenCalled();
    fire("pointermove", { clientX: 495, clientY: 460 });
    fire("pointermove", { clientX: 495, clientY: 370 });
    fire("pointerup", { clientX: 515, clientY: 370 });
    fire("mouseup");
    fire("lostpointercapture");
    expect(native.mock.calls).toEqual([
      ["down", { x: 400, y: 500 }],
      ["move", { x: 460, y: 440 }],
      ["move", { x: 460, y: 350 }],
      ["move", { x: 480, y: 350 }],
      ["up", { x: 480, y: 350 }],
    ]);
    expect(place).not.toHaveBeenCalled();
    expect(poke).not.toHaveBeenCalled();
    expect(onDrop.mock.calls).toEqual([[0.48]]);
    expect(target.releasePointerCapture).toHaveBeenCalledWith(7);
  });

  it("clamps to the visual radius even with no capture or intermediate move", () => {
    const { down, fire, target, hit, onDrop, poke } = setup();
    target.setPointerCapture.mockImplementation(() => {
      throw new Error("no capture");
    });
    down();
    fire("pointerup", { clientX: 1100 });
    expect(hit.x).toBe(880);
    expect(onDrop.mock.calls).toEqual([[0.88]]);
    expect(poke).not.toHaveBeenCalled();
  });

  it("does not snap an oversized hit circle sideways on a vertical pull", () => {
    const { down, fire, hit, onDrop } = setup();
    hit.x = 930;
    down({ clientX: 900 });
    fire("pointermove", { clientX: 898, clientY: 400 });
    expect(hit.x).toBe(930);
    fire("pointerup", { clientX: 900, clientY: 300 });
    expect(hit.x).toBe(930);
    expect(hit.y).toBe(280);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("uses placement only for drivers without pointer support", () => {
    const { down, fire, figure, place, onDrop } = setup();
    delete figure.pointer;
    down();
    fire("pointermove", { clientX: 300 });
    fire("pointermove", { clientX: 300, clientY: 430 });
    fire("mouseup", { clientX: -20 });
    expect(place.mock.calls).toEqual([
      [265, -1],
      [120, -1],
    ]);
    expect(onDrop.mock.calls).toEqual([[0.12]]);
  });

  it.each(["pointermove", "mousemove", "mouseup", "blur", "pointercancel", "lostpointercapture"])(
    "ends exactly once on %s and ignores stale release coordinates",
    (type) => {
      const { down, fire, drag, native, onDrop, poke } = setup();
      down();
      fire("pointermove", { clientX: 550 });
      fire(type, { buttons: 0, clientX: type === "mouseup" ? 550 : 900 });
      expect(drag.isActive()).toBe(false);
      fire("pointermove", { clientX: 650 });
      fire("pointerup");
      expect(native.mock.calls.at(-1)?.[0]).toBe(
        ["blur", "pointercancel", "lostpointercapture"].includes(type) ? "cancel" : "up",
      );
      expect(onDrop.mock.calls).toEqual([[0.515]]);
      expect(poke).not.toHaveBeenCalled();
    },
  );

  it("ignores unrelated pointers and compatibility mouse events during a touch drag", () => {
    const { down, fire, drag, native, onDrop } = setup();
    down({ isPrimary: false });
    down({ button: 2 });
    expect(drag.isActive()).toBe(false);
    down({ pointerType: "touch" });
    down({ pointerId: 8 });
    for (const type of [
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
      "mouseup",
    ]) {
      fire(type, { pointerId: 8, clientX: 200 });
    }
    expect(drag.isActive()).toBe(true);
    expect(native).not.toHaveBeenCalled();
    fire("pointerup", { clientX: 555 });
    expect(onDrop.mock.calls).toEqual([[0.52]]);
  });

  it("replays only clean taps and requires two after an interrupted click sequence", () => {
    const { down, fire, drag, native, poke, onDrop } = setup();
    down();
    fire("pointerup", { clientX: 436 });
    expect(native.mock.calls).toEqual([
      ["down", { x: 435, y: 520 }],
      ["up", { x: 436, y: 520 }],
    ]);
    down();
    fire("pointerup", { clientY: 300 });
    expect(drag.canDoubleClick()).toBe(false);
    down();
    fire("pointerup");
    expect(drag.canDoubleClick()).toBe(false);
    down();
    fire("pointerup");
    expect(drag.canDoubleClick()).toBe(true);
    expect(poke).toHaveBeenCalledTimes(3);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("saves the driver's real landing position and skips unchanged horizontal slots", () => {
    const { down, fire, native, hit, onDrop } = setup();
    native.mockImplementation((type) => {
      if (type === "up") hit.x = 550.7;
    });
    down();
    fire("pointerup", { clientX: 700 });
    down();
    fire("pointerup", { clientX: 250 });
    expect(onDrop.mock.calls).toEqual([[0.551]]);
  });

  it("recovers on a new press with the same pointer after missing every release signal", () => {
    const { down, fire, drag, native, onDrop } = setup();
    down();
    fire("pointermove", { clientX: 535 });
    down({ clientX: 535 });
    expect(native).toHaveBeenLastCalledWith("cancel", null);
    fire("pointerup", { clientX: 635 });
    expect(drag.isActive()).toBe(false);
    expect(onDrop.mock.calls).toEqual([[0.5], [0.6]]);
  });

  it("cancels a live driver on unmount without persisting a stale slot", () => {
    const { down, fire, drag, native, onDrop } = setup();
    down();
    fire("pointermove", { clientX: 535 });
    drag.dispose();
    fire("pointerup");
    expect(native).toHaveBeenLastCalledWith("cancel", null);
    expect(onDrop).not.toHaveBeenCalled();
    expect(drag.isActive()).toBe(false);
  });

  it("discards an interrupted tap and detaches from replaced figures", () => {
    const { down, fire, figureRef, drag, poke, native, onDrop } = setup();
    down();
    fire("pointermove", { buttons: 0 });
    down();
    fire("blur");
    down();
    figureRef.current = null;
    drag.dispose();
    fire("pointerup", { clientX: 700 });
    expect(native).not.toHaveBeenCalled();
    expect(poke).not.toHaveBeenCalled();
    expect(onDrop).not.toHaveBeenCalled();
    expect(drag.isActive()).toBe(false);
  });
});
