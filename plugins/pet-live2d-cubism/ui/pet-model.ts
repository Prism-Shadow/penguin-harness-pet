/**
 * PetModel — this driver's adapter between the figure contract and the official Cubism
 * Web SDK.
 *
 * `ui/figure.ts` speaks the pet's vocabulary (head yaw, gaze, a blink, a walk lean); this
 * file turns it into Cubism: the SDK's own model, physics and WebGL renderer, driven by
 * the parameter map (`./parameter-map.json`) — the model's parameter IDs differ from pack
 * to pack, and a model that lacks a parameter is driven as far as it goes rather than not
 * at all. Everything the SDK owns, it owns here: deformation, physics, blending, the
 * render. What this file adds is the glue the SDK does not carry:
 *
 *   - the vendor seam: the Core is a global script (it defines `Live2DCubismCore`), loaded
 *     once by a script tag; the Framework ships as TypeScript sources, which
 *     `scripts/fetch-cubism.mjs` compiles into one ES module (`./vendor/cubism/framework.js`,
 *     from the generated `entry.ts` listing the classes this adapter uses) and this file
 *     imports once, after the Core is up. Both come from the official download, fetched
 *     and never committed — the vendor tree is gitignored.
 *   - the model's life: settings → moc → model → renderer → textures, in the SDK demo's
 *     own order, then physics, pose and expressions when the pack carries them.
 *   - the unitless→parameter mapping: figure.ts hands values as −1..1 across a
 *     parameter's own range (0..1 for the opens); this file maps them through the
 *     parameter's minimum and maximum, so a narrower rig moves less, not wrongly.
 *   - the projection: the model's own canvas square, centred on the anchor point,
 *     standing on the ground line — mirrored around that point when she faces left.
 *
 * The classes are typed from the surface this adapter actually calls (`Framework` below);
 * the vendor tree is not in the repository, so the real declarations live in the SDK's
 * own `.d.ts` files and never travel here.
 */

/* ---------- the vendor seam ---------- */

const CORE_URL = new URL("./vendor/cubism/live2dcubismcore.js", import.meta.url);
const FRAMEWORK_URL = new URL("./vendor/cubism/framework.js", import.meta.url);

declare global {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface Window {
    Live2DCubismCore?: unknown;
  }
}

/** Loads the Core script once per document; every PetModel shares the promise. */
let corePromise: Promise<void> | null = null;

function loadCore(): Promise<void> {
  corePromise ??= new Promise((resolve, reject) => {
    if (window.Live2DCubismCore !== undefined) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = CORE_URL.href;
    script.onload = () => {
      if (window.Live2DCubismCore === undefined)
        reject(new Error("the Cubism Core script ran but defined no Live2DCubismCore"));
      else resolve();
    };
    script.onerror = () => reject(new Error(`the Cubism Core script did not load (${CORE_URL})`));
    document.head.appendChild(script);
  });
  return corePromise;
}

/* ---------- the SDK surface, as this adapter uses it ---------- */

/** A Cubism parameter handle, as the model's lookup answers for a named id. */
type ParamId = object;

/** One model3.json, parsed by the SDK's own settings reader. */
interface CubismSetting {
  getTextureCount(): number;
  getTextureFileName(index: number): string;
  getPhysicsFileName(): string;
  getPoseFileName(): string;
  getExpressionCount(): number;
  getExpressionName(index: number): string;
  getExpressionFileName(index: number): string;
}

/** One Cubism model, as this adapter drives it. */
interface CubismModel {
  initialize(): void;
  loadParameters(): void;
  saveParameters(): void;
  update(): void;
  getParameterIndex(id: ParamId): number;
  getParameterMaximumValue(index: number): number;
  getParameterMinimumValue(index: number): number;
  setParameterValueById(id: ParamId, value: number): void;
  release(): void;
  /** The native core model, for the drawable bounds the adapter measures once. */
  getModel(): {
    drawables: {
      count: number;
      vertexPositions: ArrayLike<Float32Array>;
      vertexCounts: ArrayLike<number>;
    };
  };
}

interface CubismMoc {
  createModel(): CubismModel | null;
  deleteModel(model: CubismModel): void;
}

interface CubismRenderer {
  initialize(model: CubismModel, maskBufferCount?: number): void;
  startUp(gl: WebGLRenderingContext | WebGL2RenderingContext): void;
  loadShaders(shaderPath?: string | null): void;
  setIsPremultipliedAlpha(enable: boolean): void;
  bindTexture(modelTextureNo: number, texture: WebGLTexture): void;
  setMvpMatrix(matrix: CubismMatrix44): void;
  drawModel(shaderPath?: string | null): void;
  release(): void;
}

interface CubismMatrix44 {
  loadIdentity(): void;
  setMatrix(tr: Float32Array): void;
}

interface CubismPhysics {
  evaluate(model: CubismModel, deltaTimeSeconds: number): void;
  release(): void;
}

interface CubismPose {
  updateParameters(model: CubismModel, deltaTimeSeconds: number): void;
  release(): void;
}

interface CubismExpressionMotionManager {
  startMotion(motion: object, autoDelete: boolean, userTimeSeconds?: number): unknown;
  updateMotion(model: CubismModel, deltaTimeSeconds: number): boolean;
  isFinished(): boolean;
}

/** The compiled Framework bundle's exports, as the generated entry.ts lists them. */
interface Framework {
  CubismFramework: {
    startUp(option?: { logFunction?: (message: string) => void; loggingLevel?: number }): boolean;
    initialize(): void;
    isStarted(): boolean;
    isInitialized(): boolean;
  };
  LogLevel: Record<string, number>;
  CubismModelSettingJson: new (buffer: ArrayBuffer, size: number) => CubismSetting;
  CubismMoc: {
    create(mocBytes: ArrayBuffer, shouldCheckMocConsistency: boolean): CubismMoc | null;
  };
  CubismRenderer_WebGL: { new (): CubismRenderer };
  CubismPhysics: { create(buffer: ArrayBuffer, size: number): CubismPhysics | null };
  CubismPose: { create(buffer: ArrayBuffer, size: number): CubismPose | null };
  CubismExpressionMotion: { create(buffer: ArrayBuffer, size: number): object | null };
  CubismExpressionMotionManager: { new (): CubismExpressionMotionManager };
  CubismMatrix44: { new (): CubismMatrix44 };
}

let frameworkPromise: Promise<Framework> | null = null;

/** Imports the compiled Framework bundle once per document, after the Core is up. */
function loadFramework(): Promise<Framework> {
  // The vendor tree is fetched, never committed, so the specifier is a VARIABLE: a literal
  // one would have TypeScript look for a module it cannot see.
  frameworkPromise ??= loadCore().then(() => import(FRAMEWORK_URL.href) as Promise<Framework>);
  return frameworkPromise;
}

/* ---------- the values the figure hands over ---------- */

/** One named parameter value the figure drives, as its motion holds it over time. */
export type MotionValues = {
  yaw: number;
  pitch: number;
  roll: number;
  body: number;
  gazeX: number;
  gazeY: number;
  eyeOpen: number;
  mouth: number;
};

/** What the figure hands PetModel at construction, verbatim. */
export interface PetModelOptions {
  /** Reads one file of the model pack, named by the pack's own settings document. */
  read(path: string): Promise<ArrayBuffer>;
  /** The pack's `pet.model3.json`, already parsed. */
  settings: Record<string, unknown>;
  /** The parameter map: the figure's names → the model's parameter IDs. */
  params: Record<string, string>;
}

/** The word `pose` holds, until another replaces it. */
type PoseWord = "sit" | "sleep" | "stand";

/* ---------- the adapter ---------- */

const SIGNED_KEYS = new Set(["yaw", "pitch", "roll", "body", "gazeX", "gazeY"] as const);
/** The figure's one `eyeOpen` drives both eyes' parameters. */
const EYE_KEYS = ["eyeLOpen", "eyeROpen"] as const;

/** TextEncoder reused for re-serialising the settings document. */
const encoder = new TextEncoder();

export class PetModel {
  #gl: WebGLRenderingContext | WebGL2RenderingContext;
  #options: PetModelOptions;
  #framework: Framework | null = null;
  #setting: CubismSetting | null = null;
  #moc: CubismMoc | null = null;
  #model: CubismModel | null = null;
  #renderer: CubismRenderer | null = null;
  #physics: CubismPhysics | null = null;
  #pose: CubismPose | null = null;
  #expressions = new CubismExpressionMotionManagerHolder();
  #matrix: CubismMatrix44 | null = null;
  /** Semantic name → handle, index and range, for parameters the model actually has. */
  #bindings = new Map<string, { id: ParamId; min: number; max: number }>();
  /** Textures this adapter created, dropped on dispose. */
  #textures: WebGLTexture[] = [];
  #width = 1;
  #height = 1;
  /** The drawable content's rest-pose bounds, in native units (measured once). */
  #contentWidth = 0;
  #contentHeight = 0;
  #contentRight = 0;
  #contentBottom = 0;
  #lastAt: number | null = null;
  #poseWord: PoseWord | null = null;
  #facing: 1 | -1 = 1;
  #disposed = false;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext, options: PetModelOptions) {
    this.#gl = gl;
    this.#options = options;
  }

  /** Loads the vendor, the pack and the renderer; resolves when the first draw can go. */
  async load(): Promise<void> {
    const framework = await loadFramework();
    if (this.#disposed) return;
    this.#framework = framework;

    if (!framework.CubismFramework.isStarted()) {
      framework.CubismFramework.startUp({
        logFunction: (message: string) => console.log("[cubism]", message),
        loggingLevel: framework.LogLevel.LogLevel_Warning,
      });
    }
    if (!framework.CubismFramework.isInitialized()) framework.CubismFramework.initialize();

    const { read, settings, params } = this.#options;
    // The settings reader takes bytes; the figure hands the parsed document, so it rides
    // back through JSON for the SDK's own parser.
    const json = encoder.encode(JSON.stringify(settings));
    const setting = new framework.CubismModelSettingJson(
      json.buffer.slice(json.byteOffset, json.byteOffset + json.byteLength),
      json.byteLength,
    );
    this.#setting = setting;

    const mocName = (settings.FileReferences as Record<string, unknown> | undefined)?.Moc;
    if (typeof mocName !== "string" || mocName === "")
      throw new Error("the pack's settings document names no Moc");
    const moc = framework.CubismMoc.create(await read(mocName), true);
    if (moc === null) throw new Error("the pack's Moc would not load (or failed its check)");
    this.#moc = moc;

    const model = moc.createModel();
    if (model === null) throw new Error("the pack's Moc produced no model");
    this.#model = model;

    for (const [name, id] of Object.entries(params)) {
      const handle = await this.#paramId(id);
      const index = model.getParameterIndex(handle);
      if (index < 0) continue; // a model that lacks a parameter is driven as far as it goes
      this.#bindings.set(name, {
        id: handle,
        min: model.getParameterMinimumValue(index),
        max: model.getParameterMaximumValue(index),
      });
    }

    const gl = this.#gl;
    const renderer = new framework.CubismRenderer_WebGL();
    renderer.initialize(model);
    // startUp alone binds the context — and hands it to the clipping and shader managers.
    renderer.startUp(gl);
    renderer.loadShaders(new URL("./vendor/cubism/shaders/", import.meta.url).href);
    renderer.setIsPremultipliedAlpha(true);
    this.#renderer = renderer;

    await this.#loadTextures(setting);
    this.#physics = await this.#loadEffect(setting.getPhysicsFileName(), framework.CubismPhysics);
    this.#pose = await this.#loadEffect(setting.getPoseFileName(), framework.CubismPose);
    await this.#loadExpressions(setting, framework);
    this.#measureContent(model);
    this.#matrix = new framework.CubismMatrix44();
    this.#resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
  }

  /**
   * One frame: the expression motion plays, physics and pose run, the figure's values
   * land on the model's parameters, and the model updates. The projection happens at
   * `draw`, where the anchor is known.
   */
  apply(values: MotionValues, opts: { facing: number; walkK: number }): void {
    const model = this.#model;
    if (this.#disposed || model === null) return;

    const now = performance.now();
    const dt = this.#lastAt === null ? 0 : Math.max(0, (now - this.#lastAt) / 1000);
    this.#lastAt = now;
    this.#facing = opts.facing === -1 ? -1 : 1;

    // The SDK demo's own order: motion over the loaded state, saved, then the effects,
    // then this adapter's semantic writes (they sit on top), then the model updates.
    model.loadParameters();
    this.#expressions.update(model, dt);
    model.saveParameters();
    this.#pose?.updateParameters(model, dt);
    this.#physics?.evaluate(model, dt);

    const sleep = this.#poseWord === "sleep";
    for (const name of this.#bindings.keys()) {
      const binding = this.#bindings.get(name)!;
      const keys = EYE_KEYS.includes(name as (typeof EYE_KEYS)[number]) ? EYE_KEYS : [name];
      for (const key of keys) {
        let raw: number | undefined;
        if (key === "eyeLOpen" || key === "eyeROpen") raw = sleep ? 0 : values.eyeOpen;
        else if (key === "mouth") raw = sleep ? 0 : values.mouth;
        else raw = values[key as keyof MotionValues];
        if (raw === undefined) continue;
        const span = binding.max - binding.min;
        const unit = SIGNED_KEYS.has(key as "yaw") ? (raw + 1) / 2 : raw;
        model.setParameterValueById(binding.id, binding.min + clamp01(unit) * span);
      }
    }

    model.update();
  }

  /** Draws the model standing on `at.groundY`, centred on `at.x`, mirrored when facing left. */
  draw(
    gl: WebGLRenderingContext | WebGL2RenderingContext | null,
    at: { x: number; groundY: number; scale: number },
  ): void {
    const context = gl ?? this.#gl;
    const model = this.#model;
    const renderer = this.#renderer;
    const matrix = this.#matrix;
    if (
      this.#disposed ||
      context === null ||
      model === null ||
      renderer === null ||
      matrix === null
    )
      return;

    const W = context.drawingBufferWidth;
    const H = context.drawingBufferHeight;
    context.viewport(0, 0, W, H);
    context.clearColor(0, 0, 0, 0);
    context.enable(context.BLEND);
    context.clear(context.COLOR_BUFFER_BIT);

    // Native units → this canvas: the content's height lands on `at.scale` pixels, its
    // bottom edge stands on the ground line, its centre sits on the anchor's x, and a
    // negative facing mirrors the whole thing around that vertical.
    const k = at.scale / Math.max(1e-3, this.#contentHeight);
    const cx = this.#contentRight - this.#contentWidth / 2;
    const sx = (this.#facing * 2 * k) / W;
    const sy = (2 * k) / H;
    const tx = (2 * at.x - W) / W - (sx * cx) / this.#facing;
    const ty = (H - 2 * at.groundY) / H - this.#contentBottom * sy;
    matrix.setMatrix(new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]));
    renderer.setMvpMatrix(matrix);
    renderer.drawModel();
  }

  /** An expression word: the pack's own expression whose name carries it, else nothing. */
  express(emotion: string): void {
    if (this.#disposed) return;
    this.#expressions.express(emotion);
  }

  /** A pose word the figure knows. Without the pack carrying motions, only sleep lands. */
  pose(word: string): void {
    if (word === "sit" || word === "sleep" || word === "stand") this.#poseWord = word;
  }

  resize(width: number, height: number): void {
    this.#resize(width, height);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const gl = this.#gl;
    for (const texture of this.#textures) gl.deleteTexture(texture);
    this.#textures = [];
    this.#expressions.release();
    this.#physics?.release();
    this.#pose?.release();
    this.#renderer?.release();
    if (this.#moc !== null && this.#model !== null) this.#moc.deleteModel(this.#model);
    this.#model = null;
    this.#moc = null;
    this.#setting = null;
    this.#framework = null;
    this.#matrix = null;
    this.#bindings.clear();
  }

  /* ---------- internals ---------- */

  /**
   * Measures the model's content, once, from its rest pose: the drawable vertices' bounds
   * in native units. The projection stands this box's bottom on the ground line and maps
   * its height onto the figure's stage — the model's declared canvas often carries wide
   * empty margins, so the content, not the canvas, is what the figure scales.
   */
  #measureContent(model: CubismModel): void {
    const drawables = model.getModel().drawables;
    let minX = Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < drawables.count; i++) {
      const vertices = drawables.vertexPositions[i]!;
      const count = drawables.vertexCounts[i]! * 2; // interleaved x,y
      for (let v = 0; v < count; v += 2) {
        const x = vertices[v]!;
        const y = vertices[v + 1]!;
        if (x < minX) minX = x;
        if (x > this.#contentRight) this.#contentRight = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (minX === Infinity) return;
    this.#contentWidth = Math.max(1e-3, this.#contentRight - minX);
    this.#contentHeight = Math.max(1e-3, maxY - minY);
    // The rest pose stands on the box's bottom edge; keeping it lets `draw` re-seat her.
    this.#contentBottom = minY;
  }

  #resize(width: number, height: number) {
    this.#width = Math.max(1, Math.round(width));
    this.#height = Math.max(1, Math.round(height));
  }

  /** The framework's own id manager hands out the handles parameter lookup needs. */
  #paramIds: Map<string, ParamId> = new Map();

  async #paramId(id: string): Promise<ParamId> {
    let handle = this.#paramIds.get(id);
    if (handle !== undefined) return handle;
    // getIdManager is the framework's single id table; the framework is loaded by now.
    const manager = (
      this.#framework as unknown as {
        CubismFramework: { getIdManager(): { getId(id: string): ParamId } };
      }
    ).CubismFramework.getIdManager();
    handle = manager.getId(id);
    this.#paramIds.set(id, handle);
    return handle;
  }

  async #loadTextures(setting: CubismSetting): Promise<void> {
    const gl = this.#gl;
    const renderer = this.#renderer!;
    const count = setting.getTextureCount();
    for (let index = 0; index < count; index++) {
      const name = setting.getTextureFileName(index);
      if (name === "") continue;
      const bytes = await this.#options.read(name);
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const texture = gl.createTexture();
      if (texture === null) throw new Error("a texture would not start for the Cubism figure");
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
      bitmap.close();
      this.#textures.push(texture);
      renderer.bindTexture(index, texture);
    }
  }

  async #loadEffect<T>(
    name: string,
    factory: { create(buffer: ArrayBuffer, size: number): T | null },
  ): Promise<T | null> {
    if (typeof name !== "string" || name === "") return null;
    const bytes = await this.#options.read(name);
    return factory.create(bytes, bytes.byteLength);
  }

  async #loadExpressions(setting: CubismSetting, framework: Framework): Promise<void> {
    const count = setting.getExpressionCount();
    const entries: Array<{ name: string; motion: object }> = [];
    for (let index = 0; index < count; index++) {
      const name = setting.getExpressionName(index);
      const file = setting.getExpressionFileName(index);
      if (name === "" || file === "") continue;
      const bytes = await this.#options.read(file);
      const motion = framework.CubismExpressionMotion.create(bytes, bytes.byteLength);
      if (motion !== null) entries.push({ name, motion });
    }
    if (entries.length > 0)
      this.#expressions.attach(new framework.CubismExpressionMotionManager(), entries);
  }
}

/* ---------- the expression holder ---------- */

/** The pack's expressions, played through the SDK's own expression motion manager. */
class CubismExpressionMotionManagerHolder {
  #manager: CubismExpressionMotionManager | null = null;
  #entries: Array<{ name: string; motion: object }> = [];

  attach(manager: CubismExpressionMotionManager, entries: Array<{ name: string; motion: object }>) {
    this.#manager = manager;
    this.#entries = entries;
  }

  /** Starts the expression whose name carries the word (`happy`, `sad`, …), case-insensitively. */
  express(emotion: string): void {
    if (this.#manager === null) return;
    const word = emotion.toLowerCase();
    const match =
      this.#entries.find((e) => e.name.toLowerCase().includes(word)) ??
      this.#entries.find((e) => e.name.toLowerCase().includes("normal")) ??
      this.#entries[0];
    if (match !== undefined) this.#manager.startMotion(match.motion, true);
  }

  update(model: CubismModel, dt: number): void {
    if (this.#manager === null || this.#manager.isFinished()) return;
    this.#manager.updateMotion(model, dt);
  }

  release(): void {
    this.#manager = null;
    this.#entries = [];
  }
}

/** Clamps to 0..1 (the opens' unit interval; the signed half already mapped). */
function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}
