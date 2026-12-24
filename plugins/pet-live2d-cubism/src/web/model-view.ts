/** Positions and sizes in backing pixels, before the host's stage transform. */
export interface Placement {
  x: number;
  groundY: number;
  scale: number;
  cropRatio?: number;
}

export interface Drawables {
  count: number;
  vertexPositions: ArrayLike<Float32Array>;
  vertexCounts: ArrayLike<number>;
}

function bounds(drawables: Drawables) {
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  for (let i = 0; i < drawables.count; i++) {
    const vertices = drawables.vertexPositions[i]!;
    const count = drawables.vertexCounts[i]! * 2;
    for (let v = 0; v < count; v += 2) {
      const x = vertices[v]!;
      const y = vertices[v + 1]!;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < bottom) bottom = y;
      if (y > top) top = y;
    }
  }
  return { left, right, bottom, top };
}

/** Keep the original stage projection, rendering only a moving window onto it.
 * Rest geometry fixes the scale. Live vertices include hair and limbs that can
 * move outside that geometry. Both come from Core's CPU arrays, without GL reads.
 */
export class ModelView {
  #cx: number;
  #height: number;
  #bottom: number;
  #widthPx = 0;
  #heightPx = 0;
  #scale = 0;
  #cssWidth = NaN;
  #cssHeight = NaN;
  #left = NaN;
  #top = NaN;
  #matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  constructor(drawables: Drawables) {
    const { left, right, bottom, top } = bounds(drawables);
    const maxX = Math.max(0, right);
    this.#cx = left === Infinity ? 0 : maxX - Math.max(1e-3, maxX - left) / 2;
    this.#height = Math.max(1e-3, top - bottom);
    this.#bottom = bottom === Infinity ? 0 : bottom;
  }

  #projection(at: Placement) {
    const crop = Math.min(1, Math.max(0.25, at.cropRatio ?? 1));
    return {
      k: at.scale / Math.max(1e-3, this.#height * crop),
      cut: this.#bottom + this.#height * (1 - crop),
    };
  }

  fit(
    canvas: HTMLCanvasElement,
    stage: { W: number; H: number },
    dpr: number,
    at: Placement,
    drawables: Drawables,
  ) {
    const W = Math.max(1, Math.round(stage.W * dpr));
    const H = Math.max(1, Math.round(stage.H * dpr));
    const { k, cut } = this.#projection(at);
    const { left, right, top } = bounds(drawables);
    // Cover both facings about the original model origin, even for asymmetric models.
    const radius = (Math.max(Math.abs(left), Math.abs(right)) + Math.abs(this.#cx)) * k;
    const above = (top - cut) * k;
    // Grow with headroom, never shrink on the return stroke of an animation.
    // The lower edge stays at the stage edge, preserving the bust cutoff.
    if (this.#scale !== k) {
      this.#scale = k;
      this.#widthPx = this.#heightPx = 0;
    }
    const width = 2 * Math.ceil(radius + 2);
    const height = Math.ceil(H - at.groundY + above + 2);
    if (width > this.#widthPx) this.#widthPx = Math.ceil(width * 1.125);
    if (height > this.#heightPx) this.#heightPx = Math.ceil(height * 1.125);
    const w = Math.min(W, this.#widthPx || W);
    const h = Math.min(H, this.#heightPx || H);
    const x = Math.max(0, Math.min(W - w, Math.round(at.x - w / 2)));
    const y = H - h;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    // Use the same CSS pixel grid as the old full-stage canvas at fractional DPR.
    const cssW = (w * stage.W) / W;
    const cssH = (h * stage.H) / H;
    const cssX = (x * stage.W) / W;
    const cssY = (y * stage.H) / H;
    if (this.#cssWidth !== cssW || this.#cssHeight !== cssH) {
      this.#cssWidth = cssW;
      this.#cssHeight = cssH;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }
    if (this.#left !== cssX || this.#top !== cssY) {
      this.#left = cssX;
      this.#top = cssY;
      canvas.style.transform = `translate(${cssX}px, ${cssY}px)`;
    }
    return { ...at, x: at.x - x, groundY: at.groundY - y };
  }

  matrix(W: number, H: number, at: Placement, facing: 1 | -1) {
    const { k, cut } = this.#projection(at);
    const m = this.#matrix;
    m[0] = (facing * 2 * k) / W;
    m[5] = (2 * k) / H;
    m[12] = (2 * at.x - W) / W - (2 * k * this.#cx) / W;
    m[13] = (H - 2 * at.groundY) / H - (2 * k * cut) / H;
    return m;
  }
}
