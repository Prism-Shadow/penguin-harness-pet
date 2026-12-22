/**
 * Given a pet without downloaded models, the built-in driver can be dragged, stopped
 * and put to sleep without importing a model or opening a network connection.
 */
import { afterEach, expect, it, vi } from "vitest";
import { penguinFigure } from "../src/web/penguin-figure.js";
afterEach(() => vi.unstubAllGlobals());
it("releases the penguin and stops moving while the chat is open", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const body = { style: {}, querySelector: () => ({ style: {} }) } as unknown as HTMLElement;
  const fig = penguinFigure(
    {
      root: body,
      bounds: () => ({ W: 800, H: 480, floorY: 460, S: 1 }),
      emit: () => {},
      talk: () => {},
    },
    body,
  );
  fig.pointer!("down", { x: 400, y: 405 });
  fig.pointer!("move", { x: 480, y: 405 });
  fig.pointer!("up", { x: 480, y: 405 });
  fig.pointer!("move", { x: 600, y: 405 });
  expect(fig.layout().hit[0]!.x).toBe(480);
  expect(fig.walk!(630)).toBe(true);
  fig.step(0.1);
  expect(fig.layout().hit[0]!.x).toBeGreaterThan(480);
  fig.set!({ dialogOpen: true });
  const x = fig.layout().hit[0]!.x;
  fig.step(0.1);
  expect(fig.layout().hit[0]!.x).toBe(x);
  expect(fig.walk!(350)).toBe(false);
  fig.set!({ state: "sleep" });
  expect(fig.walk!(350)).toBe(false);
});
