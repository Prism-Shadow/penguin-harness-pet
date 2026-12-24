/**
 * The pet's Cubism figure driver: the browser half of @penguinharness/pet-live2d-cubism.
 *
 * An adapter over the official Cubism Web SDK, answering the pet package's figure contract
 * (`plugins/pet/src/web/contract.ts`). The SDK is fetched by `scripts/fetch-cubism.ts` into
 * `vendor/cubism/` and served over `/api/plugins/@penguinharness/pet-live2d-cubism/vendor/*`;
 * the operator's model pack is served over
 * `/api/plugins/@penguinharness/pet-live2d-cubism/model/*`.
 */

import PARAMS from "./parameter-map.json" with { type: "json" };
import { PetModel } from "./pet-model.js";
import type { MotionValues } from "./pet-model.js";

const MODEL_URL = "/api/plugins/@penguinharness/pet-live2d-cubism/model/";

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

/** How the pet's conditions feel over time: eased targets toward the curve's values. */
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
  readonly keys = Object.keys(this.values) as Array<keyof MotionValues>;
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
    const blend = 1 - Math.exp(-Math.max(0, dt) / (age < 0.9 ? 0.055 : 0.22));
    const eyeBlend = 1 - Math.exp(-Math.max(0, dt) / 0.035);
    for (const key of this.keys) {
      this.values[key] += (target[key] - this.values[key]) * (key === "eyeOpen" ? eyeBlend : blend);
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

/** The stage, as the pet package's figure contract hands it over. */
export interface PetStage {
  root: HTMLElement;
  bounds(): { W: number; H: number; floorY: number; S: number };
  emit(kind: string, detail?: unknown): void;
  talk(text: string): void;
  start?: { x: number; y: number };
}

/** The configuration, as the contract hands it over: this driver's own block, verbatim. */
export interface PetFigureConfig {
  url?: string;
  figure?: unknown;
  dark?: () => boolean;
}

/**
 * Creates the pet on a stage, per the contract. Resolves once the model is loaded and the
 * first frame is ready to draw; rejects with the reason she cannot be drawn (no model
 * configured, a pack that does not parse, a context that will not start).
 */
export async function createFigure(stage: PetStage, config: PetFigureConfig): Promise<CubismPet> {
  const figure = (config.figure ?? {}) as Record<string, unknown>;
  const canvas = document.createElement("canvas");
  canvas.className = "pet-figure-cubism";
  canvas.setAttribute("data-pet-cubism-framing", figure.framing === "full" ? "full" : "bust");
  canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
  stage.root.appendChild(canvas);

  const pet = new CubismPet(canvas, stage, figure);
  try {
    await pet.load();
    return pet;
  } catch (err) {
    pet.dispose();
    throw err;
  }
}

type Walk = { from: number; to: number; run: boolean };

export class CubismPet {
  #canvas: HTMLCanvasElement;
  #stage: PetStage;
  #figure: Record<string, unknown>;
  #model: PetModel | null = null;
  #gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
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

  constructor(canvas: HTMLCanvasElement, stage: PetStage, figure: Record<string, unknown>) {
    this.#canvas = canvas;
    this.#stage = stage;
    this.#figure = figure;
    this.#x = stage.start?.x ?? 0;
  }

  /** Loads the SDK, the pack and the renderer; the promise `createFigure` waits on. */
  async load() {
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

      this.#gl = gl;
      const settings = (await (await readPack("pet.model3.json")).json()) as {
        FileReferences?: Record<string, unknown>;
      };
      const refs = settings.FileReferences ?? {};
      if (!refs.Moc) throw new Error("the pack's pet.model3.json names no Moc");

      this.#model = new PetModel(gl, {
        read: (path: string) => readPack(path).then((r) => r.arrayBuffer()),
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

  nextFrameMs(): number {
    // Slow resting curves need fewer draws. Keep input, speech and expressions at display rate.
    if (this.#walk || this.#pressed || this.#motion.attentionAt !== null || this.#dialogOpen)
      return 0;
    return this.#state === "idle" || this.#state === "sleep" ? 32 : 0;
  }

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
    this.#model.apply(values, { facing: this.#facing, walkK });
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
    if (this.#disposed) return;
    this.#disposed = true;
    try {
      this.#model?.dispose();
    } finally {
      // This canvas belongs to this figure alone. Free its context slot immediately.
      this.#gl?.getExtension("WEBGL_lose_context")?.loseContext();
      this.#gl = null;
      this.#canvas.remove();
    }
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
    if (!this.#disposed) this.#fit(this.#stage.bounds());
  }

  #scaleOf(b: { H: number; S: number }) {
    if (this.#framing() === "bust") {
      return Math.round(Math.min(320, Math.max(230, b.H * 0.38)));
    }
    const unitPx = b.S <= 8 ? b.S * 48 : b.S;
    return unitPx * 3.6;
  }

  #fit(b: ReturnType<PetStage["bounds"]>) {
    const dpr = devicePixelRatio;
    return this.#model?.fitCanvas(this.#canvas, b, dpr, {
      x: this.#x * dpr,
      groundY: this.#groundY(b) * dpr,
      scale: this.#scaleOf(b) * dpr,
      cropRatio: this.#cropRatio(),
    });
  }

  #draw(b: ReturnType<PetStage["bounds"]>) {
    const at = this.#fit(b);
    if (at) this.#model?.draw(this.#gl, at);
  }
}
