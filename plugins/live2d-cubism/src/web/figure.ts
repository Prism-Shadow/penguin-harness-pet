import type { FigureConfig, FigureStage, FigureInstance } from "@penguinharness/live2d/sdk";
/**
 * The standalone Cubism figure driver: the browser half of @penguinharness/live2d-cubism.
 *
 * An adapter over the official Cubism Web SDK, answering the shared figure contract
 * (`plugins/live2d/src/web/sdk.ts`). The SDK is fetched by `scripts/fetch-cubism.ts` into
 * `vendor/cubism/` and served over `/api/plugins/@penguinharness/live2d-cubism/vendor/*`;
 * the operator's model pack is served over
 * `/api/plugins/@penguinharness/live2d-cubism/model/*`.
 */

import PARAMS from "./parameter-map.json" with { type: "json" };
import { CubismFigureModel } from "./cubism-model.js";
import type { MotionValues } from "./cubism-model.js";

const MODEL_URL = "/api/plugins/@penguinharness/live2d-cubism/model/";

function modelBase(): URL {
  const origin =
    typeof location !== "undefined" && typeof location.origin === "string"
      ? location.origin
      : "http://localhost";
  return new URL(MODEL_URL, origin);
}

/** Reads one file of the model pack through this package's own route. */
async function readPack(path: string): Promise<Response> {
  const res = await fetch(new URL(path, modelBase()), { credentials: "same-origin" });
  if (!res.ok) throw new Error(`model pack answered ${res.status} for ${path}`);
  return res;
}

/* ---------- state curves ---------- */

const smooth = (t: number) => t * t * (3 - 2 * t);

/** One curve sampled at `t`: piecewise-smooth through [time, value] points. */
function curve(t: number, points: ReadonlyArray<readonly [number, number]>): number {
  for (let i = 1; i < points.length; i++) {
    const [end, value] = points[i]!;
    const [start, previous] = points[i - 1]!;
    if (t <= end)
      return previous + (value - previous) * smooth(Math.max(0, (t - start) / (end - start)));
  }
  return points.at(-1)![1];
}

/** How the figure's conditions feel over time: eased targets toward the curve's values. */
class Motion {
  values: MotionValues = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    body: 0,
    gazeX: 0,
    gazeY: 0,
    eyeOpen: 1,
    mouth: 0,
  };
  attentionAt: number | null = null;
  /** Seconds since the walk started, or null when standing. */
  walkPhase: number | null = null;

  attend(now: number) {
    this.attentionAt = now;
  }

  sample({
    now,
    dt,
    elapsed,
    state,
    walkK,
  }: {
    now: number;
    dt: number;
    elapsed: number;
    state: string;
    walkK: number;
  }): MotionValues {
    const age = this.attentionAt === null ? Infinity : Math.max(0, (now - this.attentionAt) / 1000);
    if (age > 0.9) this.attentionAt = null;
    const nod =
      age <= 0.9
        ? curve(age, [
            [0, 0],
            [0.12, -1],
            [0.32, 0.42],
            [0.7, 0],
            [0.9, 0],
          ])
        : 0;
    const blink =
      age <= 0.4
        ? curve(age, [
            [0, 0],
            [0.09, 1],
            [0.16, 1],
            [0.35, 0],
            [0.4, 0],
          ])
        : 0;
    const speaking = state === "speaking",
      thinking = state === "thinking",
      listening = state === "listening";
    const target: MotionValues = {
      yaw: thinking
        ? 4 + Math.sin(elapsed * 0.45) * 0.7
        : Math.sin(elapsed * 0.75) * (speaking ? 7 : 2) + walkK * 5,
      pitch: (thinking ? -4 : listening ? 3 : Math.sin(elapsed * 1.1) * 2) + nod * 12,
      roll:
        (thinking
          ? -7 + Math.sin(elapsed * 0.35) * 0.6
          : Math.sin(elapsed * 0.65) * (speaking ? 5 : 2)) +
        nod * 2,
      body:
        Math.sin(elapsed * 0.75) * (speaking ? 3 : 1) +
        nod * 1.8 +
        (this.walkPhase !== null ? Math.sin(this.walkPhase * 6) * 4 : 0),
      gazeX: thinking ? 0.3 + Math.sin(elapsed * 0.4) * 0.035 : 0,
      gazeY: thinking ? 0.18 : age < 0.9 ? 0.1 : 0,
      eyeOpen: 1 - blink,
      mouth: speaking ? 0.35 + Math.sin(elapsed * 9) * 0.3 : 0,
    };
    const keys = Object.keys(target) as Array<keyof MotionValues>;
    for (const key of keys) {
      const tau = key === "eyeOpen" ? 0.035 : age < 0.9 ? 0.055 : 0.22;
      this.values[key] += (target[key] - this.values[key]) * (1 - Math.exp(-Math.max(0, dt) / tau));
    }
    if (this.walkPhase !== null) this.walkPhase += dt;
    return this.values;
  }
}

/* ---------- the adapter ---------- */

const EXPRESSION_WORDS: Record<string, string> = {
  excited: "happy",
  sad: "sad",
  happy: "happy",
  surprised: "surprised",
  neutral: "neutral",
};

/**
 * Creates a figure on a stage, per the contract. Resolves once the model is loaded and the
 * first frame is ready to draw; rejects with the reason she cannot be drawn (no model
 * configured, a pack that does not parse, a context that will not start).
 */
export async function createFigure(
  stage: FigureStage,
  config: FigureConfig,
): Promise<CubismFigure> {
  const figure = (config.figure ?? {}) as Record<string, unknown>;
  const canvas = document.createElement("canvas");
  canvas.className = "live2d-figure-cubism";
  canvas.setAttribute("data-live2d-cubism-framing", figure.framing === "full" ? "full" : "bust");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
  stage.root.appendChild(canvas);

  const instance = new CubismFigure(canvas, stage, figure);
  try {
    await instance.load(config.model);
    return instance;
  } catch (err) {
    instance.dispose();
    throw err;
  }
}

type Walk = { from: number; to: number; run: boolean };

export class CubismFigure implements FigureInstance {
  #canvas: HTMLCanvasElement;
  #stage: FigureStage;
  #figure: Record<string, unknown>;
  #model: CubismFigureModel | null = null;
  #motion = new Motion();
  #state = "idle";
  #roam: "free" | "off" = "free";
  #dialogOpen = false;
  /** Stage pixels, the anchor's ground point. */
  #x = 0;
  #facing: 1 | -1 = 1;
  #walk: Walk | null = null;
  #elapsed = 0;
  #disposed = false;
  #dark: boolean | null = null;
  #pressed = false;
  #mouth: number | null = null;

  setMouth(level: number | null) {
    this.#mouth =
      level === null ? null : Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  }

  constructor(canvas: HTMLCanvasElement, stage: FigureStage, figure: Record<string, unknown>) {
    this.#canvas = canvas;
    this.#stage = stage;
    this.#figure = figure;
    this.#x = stage.start?.x ?? stage.bounds().W / 2;
  }

  /** Loads the SDK, the pack and the renderer; the promise `createFigure` waits on. */
  async load(source?: FigureConfig["model"]) {
    try {
      const gl =
        this.#canvas.getContext("webgl2", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
        }) ??
        this.#canvas.getContext("webgl", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
        });
      if (!gl) throw new Error("WebGL would not start for the Cubism figure");

      const settings = (
        source ? source.settings : await (await readPack("pet.model3.json")).json()
      ) as {
        FileReferences?: Record<string, unknown>;
      };
      const refs = settings.FileReferences ?? {};
      if (!refs.Moc) throw new Error("the model manifest names no Moc");

      this.#model = new CubismFigureModel(gl, {
        read: source
          ? (path) => source.read(path)
          : (path: string) => readPack(path).then((r) => r.arrayBuffer()),
        settings,
        params: PARAMS as Record<string, string>,
      });
      await this.#model.load();
      this.#resize();
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  /* ---------- the contract ---------- */

  step(dt: number) {
    if (this.#disposed || !this.#model) return;
    if (this.#walk !== null) {
      const speed = (this.#walk.run ? 220 : 130) * dt;
      const rem = this.#walk.to - this.#x;
      if (rem !== 0) {
        this.#facing = (Math.sign(rem) || this.#facing) as 1 | -1;
      }
      if (Math.abs(rem) <= speed) {
        this.#x = this.#walk.to;
        this.#walk = null;
        this.#motion.walkPhase = null;
      } else {
        this.#x += Math.sign(rem) * speed;
      }
    }
    const b = this.#stage.bounds();
    const walkK = this.#walk !== null ? 1 : 0;
    const values = this.#motion.sample({
      now: performance.now(),
      dt,
      elapsed: (this.#elapsed += dt),
      state: this.#state,
      walkK,
    });
    this.#model.apply(this.#mouth === null ? values : { ...values, mouth: this.#mouth }, {
      facing: this.#facing,
      walkK,
    });
    this.#draw(b);
  }

  layout() {
    const b = this.#stage.bounds();
    const visibleH = this.#scaleOf(b);
    const groundY = this.#groundY(b);
    const cx = this.#x;
    const isBust = this.#framing() === "bust";
    const headY = groundY - visibleH * (isBust ? 0.98 : 1.05);
    return {
      hit: [{ x: cx, y: groundY - visibleH * 0.5, r: visibleH * 0.42 }],
      bubble: { x: cx, y: Math.max(24, headY) },
    };
  }

  do(word: string) {
    const emotion = EXPRESSION_WORDS[word];
    if (emotion !== undefined) this.#model?.express(emotion);
    else if (word === "sit" || word === "sleep" || word === "stand") this.#model?.pose(word);
  }

  cue(kind: string) {
    this.#motion.attend(performance.now());
    if (kind === "cheer" || kind === "bounce") this.#model?.express("happy");
  }

  walk(x: number, run = false): boolean {
    if (this.#dialogOpen || this.#walk !== null) return false;
    const b = this.#stage.bounds();
    this.#walk = { from: this.#x, to: Math.min(Math.max(x, 0), b.W), run };
    this.#motion.walkPhase = 0;
    return true;
  }

  stopWalk() {
    this.#walk = null;
    this.#motion.walkPhase = null;
  }

  pointer(type: "down" | "move" | "up" | "cancel" | "leave", at: { x: number; y: number } | null) {
    if (type === "down" && at !== null) {
      this.#pressed = true;
      const hit = this.layout().hit[0]!;
      const on = Math.hypot(at.x - hit.x, at.y - hit.y) < hit.r;
      if (on) {
        this.#motion.attend(performance.now());
        this.#stage.emit("touch", { kind: "poke" });
      }
    } else if (type === "move" && at !== null && this.#pressed) {
      this.#x = at.x;
    } else if (type === "up" || type === "cancel" || type === "leave") {
      this.#pressed = false;
    }
  }

  place(x: number, facing: 1 | -1) {
    if (this.#walk !== null) return;
    this.#x = x;
    if (facing === 1 || facing === -1) this.#facing = facing;
  }

  set(s: { roam?: "free" | "off"; dialogOpen?: boolean; state?: string; dark?: boolean }) {
    if (s.roam === "free" || s.roam === "off") this.#roam = s.roam;
    if (typeof s.dialogOpen === "boolean") this.#dialogOpen = s.dialogOpen;
    if (typeof s.state === "string") this.#state = s.state;
    this.#dark = s.dark === true ? true : s.dark === false ? false : this.#dark;
  }

  resize() {
    this.#resize();
  }

  dispose() {
    this.#disposed = true;
    this.#model?.dispose();
    this.#canvas.remove();
  }

  /* ---------- internals ---------- */

  #framing(): "bust" | "full" {
    return this.#figure.framing === "full" ? "full" : "bust";
  }

  #cropRatio(): number {
    if (this.#framing() === "full") return 1;
    const custom = Number(this.#figure.cropRatio);
    return Number.isFinite(custom) && custom >= 0.25 && custom <= 1 ? custom : 0.46;
  }

  #groundY(b: { H: number; floorY: number }) {
    // Bust portrait anchors flush to the bottom edge of the viewport so the waist cutoff looks natural.
    return this.#framing() === "bust" ? b.H : b.floorY;
  }

  #resize() {
    const b = this.#stage.bounds();
    this.#canvas.width = Math.max(1, Math.round(b.W * devicePixelRatio));
    this.#canvas.height = Math.max(1, Math.round(b.H * devicePixelRatio));
    this.#model?.resize(this.#canvas.width, this.#canvas.height);
  }

  #scaleOf(b: { H: number; S: number }) {
    // A room or a visual novel can request a viewport-relative portrait.
    // The desktop companion keeps its original pixel sizing by default.
    const height = this.#figure.heightRatio;
    if (typeof height === "number" && height > 0 && height <= 1) return b.H * height;
    if (this.#framing() === "bust") {
      return Math.round(Math.min(320, Math.max(230, b.H * 0.38)));
    }
    const unitPx = b.S <= 8 ? b.S * 48 : b.S;
    return unitPx * 3.6;
  }

  #draw(b: { H: number; floorY: number; S: number }) {
    const scale = this.#scaleOf(b) * devicePixelRatio;
    const groundY = this.#groundY(b) * devicePixelRatio;
    this.#model?.draw(this.#canvas.getContext("webgl2") ?? this.#canvas.getContext("webgl"), {
      x: this.#x * devicePixelRatio,
      groundY,
      scale,
      cropRatio: this.#cropRatio(),
    });
  }
}
