import { afterEach, expect, it, vi } from "vitest";
import { createSurfacePainter } from "../src/web/stage-surfaces.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

function surface(contentHeight: number) {
  const style = {} as CSSStyleDeclaration;
  return {
    style,
    get offsetWidth() {
      return Math.min(320, parseFloat(style.maxWidth));
    },
    get offsetHeight() {
      return Math.min(contentHeight, parseFloat(style.maxHeight));
    },
  } as HTMLElement;
}

it.each([130, 320, 720])("keeps a growing reply clear of the care panel at anchor %i", (y) => {
  const viewport = { offsetLeft: 30, offsetTop: 80, width: 320, height: 720 };
  vi.stubGlobal("window", { visualViewport: viewport });
  const layout = { hit: [], bubble: { x: 10, y } };
  const painter = createSurfacePainter();
  const panel = surface(220);
  const reply = surface(500);

  painter.paint(layout, null, panel, null);
  // Opening the software keyboard shrinks only the visual viewport.
  viewport.height = 300;
  painter.invalidate();
  painter.paint(layout, null, panel, null);
  const anchor = panel.style.translate;
  painter.paint(layout, null, panel, reply);
  expect(panel.style.translate).toBe(anchor);
  const top = (el: HTMLElement) => parseFloat(el.style.translate.split(" ")[1]!);
  const bottom = (el: HTMLElement) => top(el) + el.offsetHeight;
  for (const el of [panel, reply]) {
    expect(parseFloat(el.style.translate)).toBe(40);
    expect(el.offsetWidth).toBeLessThanOrEqual(viewport.width - 20);
    expect(top(el)).toBeGreaterThanOrEqual(viewport.offsetTop + 10);
    expect(bottom(el)).toBeLessThanOrEqual(viewport.offsetTop + viewport.height - 10);
  }
  expect(bottom(reply) + 10 <= top(panel) || bottom(panel) + 10 <= top(reply)).toBe(true);

  viewport.height = 720;
  painter.invalidate();
  painter.paint(layout, null, panel, reply);
  expect(panel.offsetHeight).toBe(220);
});
