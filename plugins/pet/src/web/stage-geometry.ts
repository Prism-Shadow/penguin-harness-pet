import type { PetFigureInstance, PetFigureLayout } from "./contract.js";

interface Size {
  width: number;
  height: number;
}
interface Point {
  x: number;
  y: number;
}
export interface Viewport extends Size {
  left: number;
  top: number;
}

const gap = 10;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Keep the anchor in the driver's coordinate space. Only its artwork and hit radii scale. */
export function projectFigure(layout: PetFigureLayout, view: Size, requested: number) {
  const center = layout.hit[0];
  const x = center?.x ?? layout.bubble.x;
  const radius = center?.r ?? 0;
  const height = Math.max(1, view.height - layout.bubble.y, 2 * radius);
  const scale = Math.min(
    requested,
    Math.max(1, view.height - gap) / height,
    Math.max(1, view.width - 2 * gap) / Math.max(1, 2 * radius),
  );
  const margin = Math.min(view.width / 2, radius * scale + gap);
  const left = clamp(x, margin, view.width - margin);
  const project = (p: Point) => ({
    x: left + (p.x - x) * scale,
    y: view.height + (p.y - view.height) * scale,
  });
  return {
    scale,
    originX: x,
    offsetX: left - x,
    layout: {
      hit: layout.hit.map((h) => ({ ...project(h), r: h.r * scale })),
      bubble: project(layout.bubble),
    },
    inverse: (p: Point) => ({
      x: x + (p.x - left) / scale,
      y: view.height + (p.y - view.height) / scale,
    }),
  };
}

/** Drivers can render a full stage using either a canvas or DOM. Keep their native pixel grid. */
export function scaleFigure(
  figure: PetFigureInstance,
  mount: HTMLElement,
  getScale: () => number,
  wake: () => void,
): PetFigureInstance {
  let width = window.innerWidth;
  const read = () =>
    projectFigure(
      figure.layout(),
      { width: window.innerWidth, height: window.innerHeight },
      getScale(),
    );
  return {
    step: (dt) => figure.step(dt),
    nextFrameMs: () => figure.nextFrameMs?.() ?? 0,
    layout() {
      const { layout, scale, originX, offsetX } = read();
      // At natural size, avoid transforming the entire viewport for a tiny moving figure.
      const transform = scale === 1 && !offsetX ? "" : `translateX(${offsetX}px) scale(${scale})`;
      const origin = scale === 1 ? "" : `${originX}px 100%`;
      if (mount.style.transform !== transform) mount.style.transform = transform;
      if (mount.style.transformOrigin !== origin) mount.style.transformOrigin = origin;
      return layout;
    },
    ...(figure.pointer && {
      pointer(type, point) {
        // A drag moves the anchor itself in stage pixels. Only hit testing
        // needs inverse projection. Scaling drag deltas would change its speed.
        wake();
        figure.pointer!(type, point && type === "down" ? read().inverse(point) : point);
      },
    }),
    ...(figure.place && {
      place: (x, f, y) => {
        wake();
        figure.place!(x, f, y);
      },
    }),
    do: (word) => {
      wake();
      figure.do?.(word);
    },
    cue: (kind) => {
      wake();
      figure.cue?.(kind);
    },
    walk: (x, run) => {
      const started = figure.walk?.(x, run) ?? false;
      if (started) wake();
      return started;
    },
    stopWalk: () => {
      wake();
      figure.stopWalk?.();
    },
    set: (state) => {
      wake();
      figure.set?.(state);
    },
    talk: () => {
      wake();
      figure.talk?.();
    },
    resize() {
      const next = window.innerWidth;
      // Preserve spacing when narrowing the window instead of clamping several
      // previously separate pets onto the same rightmost pixel.
      const hit = width && next && next !== width ? figure.layout().hit[0] : undefined;
      figure.resize?.();
      if (hit && figure.place) {
        const fraction = hit.x / width;
        figure.stopWalk?.();
        figure.place(fraction * next, fraction < 0.5 ? 1 : -1);
      }
      if (next) width = next;
    },
    dispose: () => figure.dispose?.(),
    words: figure.words,
  };
}

/** Measure both surfaces independently. A reply must never displace the input under the cursor. */
export function placeSurfaces(
  layout: PetFigureLayout,
  view: Viewport,
  chat: Size | null,
  reply: Size | null,
) {
  const hit = layout.hit[0];
  const center = hit?.x ?? layout.bubble.x;
  const head = Math.min(layout.bubble.y, hit ? hit.y - hit.r : Infinity);
  const top = view.top + gap;
  const bottom = view.top + view.height - gap;
  const xFor = (x: number, w: number) =>
    clamp(x - w / 2, view.left + gap, view.left + view.width - gap - w);
  const input = chat && {
    x: xFor(center, chat.width),
    y: clamp(head - gap - chat.height, top, bottom - chat.height),
  };
  let bubble: Point | null = null;
  if (reply) {
    const above = (input?.y ?? head) - gap - reply.height;
    const below = input && chat ? input.y + chat.height + gap : head;
    bubble = {
      x: xFor(layout.bubble.x, reply.width),
      y: clamp(input && above < top ? below : above, top, bottom - reply.height),
    };
  }
  return { input, bubble };
}
