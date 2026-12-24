/**
 * The pet's Coopanion figure driver: the browser half of @penguinharness/pet-live2d-coopanion.
 *
 * The BRIDGE, and nothing else: a Coopanion figure pack — its kit (body simulation), its
 * figure (the drawn character), its textures — is loaded AT RUN TIME from the installation
 * the settings name, served by this package's own route (`/pack/…`), and called through
 * the pack frame's own contract. Nothing from Coopanion is in this file, this package or
 * this repository: the kit's `createBody`, the figure's `createWhaleBody` (or whatever
 * pack the configuration picks), are Coopanion's, imported from Coopanion's files, running
 * where they were installed. What this file owns is the translation between that body and
 * the pet package's figure contract (plugins/pet/src/web/contract.ts):
 *
 *   contract (page)            this file                Coopanion pack
 *   ────────────────           ─────────                ──────────────
 *   step(dt)            →      clock + frame      →     body.step(dt)
 *   do(word)            →      same word          →     body.do(word)
 *   walk(x, run)        →      wish               →     body.walk(x, run)
 *   pointer(type, at)   →      stage point        →     body.pointer(type, at)
 *   set({roam, …})      →      conditions         →     body.set({ roam, dialogOpen, … })
 *   layout().hit        ←      from               ←     body.layout().hit
 *   emit("touch", …)    ←      from               ←     the body's onEvent
 */

const PACK_URL = "/api/plugins/@penguinharness/pet-live2d-coopanion/pack/";

function packBase(): URL {
  const origin =
    typeof location !== "undefined" && typeof location.origin === "string"
      ? location.origin
      : "http://localhost";
  return new URL(PACK_URL, origin);
}

/** Reads one file of the served installation, as text. */
async function readPack(path: string): Promise<string> {
  const res = await fetch(new URL(path, packBase()), { credentials: "same-origin" });
  if (!res.ok) throw new Error(`the Coopanion installation answered ${res.status} for ${path}`);
  return res.text();
}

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

/** A pack's body, as the kit builds it: everything optional, the pack's own surface. */
interface PackBody {
  step?(dt: number, draw?: boolean): void;
  layout?(): {
    hit: Array<{ x: number; y: number; r: number }>;
    bubble: { x: number; y: number };
    mode?: string;
    moving?: boolean;
    pressing?: boolean;
    busy?: boolean;
  };
  do?(word: string): void;
  cue?(kind: string): void;
  walk?(x: number, run?: boolean): unknown;
  stopWalk?(): void;
  pointer?(type: string, at: { x: number; y: number } | null): void;
  place?(x: number, facing: number, y?: number): void;
  set?(s: Record<string, unknown>): void;
  talk?(): void;
  resize?(): void;
  dispose?(): void;
  words?: readonly string[];
}

/** The kit, as the pack frame builds it: at least a body factory. */
interface PackKit {
  createBody?: (...args: unknown[]) => unknown;
  [key: string]: unknown;
}

/** A figure pack manifest (api 2): the entry, the export and the model it names. */
interface PackManifest {
  api: number;
  entry?: string;
  export?: string;
  model?: string;
}

function loadImage(url: string | URL): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load Coopanion image: ${String(url)}`));
    img.src = String(url);
  });
}

/**
 * Creates the pet on a stage, per the contract. Resolves once the pack's figure is up;
 * rejects with the reason she cannot be drawn (no installation configured, a manifest
 * that does not parse, a module that would not import).
 */
export async function createFigure(
  stage: PetStage,
  config: PetFigureConfig,
): Promise<CoopanionFigure> {
  const figure = (config.figure ?? {}) as Record<string, unknown>;
  const requestedPack = typeof figure.pack === "string" ? figure.pack.trim() : "";
  const base = packBase();

  // Resolve the pack directory and read its manifest (`figure.json`).
  // An installation's `web/` root holds `kit/body.js` alongside `whale/` and `coo/`, whereas a
  // standalone pack directory may place `figure.json` at its own root: when `figure.pack` is
  // unset, try the standard `"whale"` pack first (so no 404 is logged on a standard Coopanion
  // installation) and fall back to root `figure.json` for a flat pack directory.
  let pack = requestedPack;
  let manifestText: string;
  if (pack === "") {
    try {
      pack = "whale";
      manifestText = await readPack(join(pack, "figure.json"));
    } catch {
      pack = "";
      manifestText = await readPack("figure.json");
    }
  } else {
    manifestText = await readPack(join(pack, "figure.json"));
  }

  const manifest = JSON.parse(manifestText) as PackManifest;
  if (manifest.api !== 2) throw new Error(`figure.json api ${manifest.api}, this bridge speaks 2`);
  const entry = typeof manifest.entry === "string" ? manifest.entry : "figure.js";
  const exported = typeof manifest.export === "string" ? manifest.export : null;

  // The kit lives at the installation root (`web/kit/body.js`); fall back to `<pack>/kit/body.js`
  // if a standalone nested pack bundles its own copy.
  let kit: PackKit;
  try {
    kit = (await import(new URL("kit/body.js", base).href)) as PackKit;
  } catch (err) {
    if (pack === "") throw err;
    kit = (await import(new URL(join(pack, "kit", "body.js"), base).href)) as PackKit;
  }

  // The pack's own base URL, always trailing-slash terminated so relative URLs resolve inside it.
  const packRoot = new URL(pack !== "" ? `${pack.replace(/^\/+|\/+$/g, "")}/` : "", base);

  // The pack's entry: the export the manifest names (`createWhaleBody`, `createCooBody`, …).
  const mod = (await import(new URL(entry.replace(/^\/+/, ""), packRoot).href)) as Record<
    string,
    unknown
  >;
  const create = exported !== null ? mod[exported] : (mod.createFigure ?? mod.default);
  if (typeof create !== "function")
    throw new Error(`the pack's ${entry} exports no ${exported ?? "create"}`);

  // `manifest.model` is optional in api 2 (e.g. `whale` names `model.json`; `coo` has none).
  let model: unknown = undefined;
  if (typeof manifest.model === "string" && manifest.model !== "") {
    const modelRes = await fetch(new URL(manifest.model.replace(/^\/+/, ""), packRoot), {
      credentials: "same-origin",
    });
    if (!modelRes.ok) {
      throw new Error(
        `the Coopanion installation answered ${modelRes.status} for ${join(pack, manifest.model)}`,
      );
    }
    model = await modelRes.json();
  }

  // The stage element: what the kit draws into. The page's root is hers whole.
  const root = document.createElement("div");
  root.style.cssText = "position:absolute;inset:0;pointer-events:none;";
  stage.root.appendChild(root);

  const scheme = typeof figure.scheme === "string" ? figure.scheme : undefined;
  const start = figure.skin !== undefined ? { ...stage.start, skin: figure.skin } : stage.start;

  try {
    const body = (await create(packRoot.href, {
      kit,
      model,
      scheme,
      loadImage,
      asset: (p: string) => new URL(String(p).replace(/^\/+/, ""), packRoot).href,
      ground: "free",
      host: {
        root,
        bounds: stage.bounds,
        emit: stage.emit,
        sound: () => {},
        start,
      },
    })) as PackBody;

    return new CoopanionFigure(body, root);
  } catch (err) {
    root.remove();
    throw err;
  }
}

/** `a/b` with exactly one slash, however the parts were written. */
function join(...parts: Array<string>): string {
  return parts
    .filter((p) => p !== "")
    .map((p, i) => (i === 0 ? p.replace(/\/+$/, "") : p.replace(/^\/+|\/+$/g, "")))
    .join("/");
}

/**
 * The contract's face over the pack's body. Everything the page may ask is in the
 * interface; everything the body answers is in the kit's return — this class is the
 * seam. Only the page schedules frames.
 */
export class CoopanionFigure {
  #body: PackBody;
  #root: HTMLElement;
  #disposed = false;
  #resting: boolean | undefined = false;
  #activeUntil = 0;
  #state = "idle";
  #dialogOpen = false;

  constructor(body: PackBody, root: HTMLElement) {
    this.#body = body;
    this.#root = root;
  }

  step(dt: number) {
    if (this.#disposed) return;
    this.#resting = undefined;
    // Match the kit's spring integration limit after a late frame. Only the final
    // substep paints the SVG, updates textures and draws the WebGL rig.
    const elapsed = Math.min(0.25, Math.max(0, dt));
    const steps = Math.max(1, Math.ceil(elapsed / 0.05));
    for (let i = 1; i <= steps; i++) this.#body.step?.(elapsed / steps, i === steps);
  }

  layout() {
    // Reuse the host's geometry read. Packs without explicit activity flags
    // keep continuous frames, as do gestures, turns and airborne bodies.
    const layout = this.#body.layout?.();
    this.#resting =
      layout?.moving === false &&
      layout.pressing === false &&
      layout.busy === false &&
      (layout.mode === "idle" || layout.mode === "sit" || layout.mode === "sleep");
    return (
      layout ?? {
        hit: [{ x: 0, y: 0, r: 0 }],
        bubble: { x: 0, y: 0 },
      }
    );
  }

  /** The kit's resting cadence, with a small allowance for refresh timestamp jitter. */
  nextFrameMs(): number {
    if (this.#resting === undefined) this.layout();
    if (!this.#resting || this.#dialogOpen || (this.#state !== "idle" && this.#state !== "sleep"))
      return 0;
    return performance.now() < this.#activeUntil ? 0 : 32;
  }

  // Expressions, eye tracking and touch reactions can animate a stationary body.
  #wake(ms = 1200) {
    this.#activeUntil = Math.max(this.#activeUntil, performance.now() + ms);
  }

  do(word: string) {
    this.#wake(4500);
    this.#body.do?.(word);
  }

  cue(kind: string) {
    this.#wake();
    this.#body.cue?.(kind);
  }

  walk(x: number, run?: boolean): boolean {
    this.#wake();
    return this.#body.walk ? !!this.#body.walk(x, run) : false;
  }

  stopWalk() {
    this.#wake();
    this.#body.stopWalk?.();
  }

  pointer(type: "down" | "move" | "up" | "cancel" | "leave", at: { x: number; y: number } | null) {
    this.#wake();
    this.#body.pointer?.(type, at);
  }

  place(x: number, facing: 1 | -1, y?: number) {
    this.#wake();
    this.#body.place?.(x, facing, y);
  }

  set(s: { roam?: "free" | "off"; dialogOpen?: boolean; state?: string; dark?: boolean }) {
    if (s.state !== undefined && s.state !== this.#state) {
      this.#state = s.state;
      this.#wake();
    }
    if (s.dialogOpen !== undefined) this.#dialogOpen = s.dialogOpen;
    this.#body.set?.(
      s.dark === undefined ? s : { ...s, theme: s.dark === true ? "dark" : "light" },
    );
  }

  talk() {
    this.#wake();
    this.#body.talk?.();
  }

  resize() {
    this.#wake();
    this.#body.resize?.();
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#body.dispose?.();
    this.#root.remove();
  }

  get words(): readonly string[] {
    return this.#body.words ?? [];
  }
}
