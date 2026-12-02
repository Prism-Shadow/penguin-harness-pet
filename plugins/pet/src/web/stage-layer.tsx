/**
 * The pet's stage layer (`WebAppModule.layers`) and `/pet` page (`WebAppModule.pages`),
 * running directly inside the Web App's own document and React root.
 *
 * Unlike the retired iframe widget, the stage layer sits in a `pointer-events-none fixed inset-0`
 * container: the page behind it receives every pointer event directly, while only the pet's hit
 * circle (`[data-pet-hit]`), context menu (`[data-pet-menu]`), and settings dialog capture
 * pointer events.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  listPetFigureDrivers,
  resolvePetFigureDriver,
  type CreatePetFigure,
  type PetFigureDrivers,
  type PetFigureInstance,
  type PetStage,
} from "./contract.js";
import {
  CheckInCard,
  HabitCard,
  PET_COPY,
  PetDialog,
  PetMenu,
  ShopCard,
  StatusCard,
  UsageCard,
} from "./panel.js";
import type { PanelCallbacks, PanelState, PetLanguage, RoamArea, TalkFreq } from "./types.js";
import { localDay } from "./usage.js";

const STATE_API = "/api/plugins/@penguinharness/pet/state";
const PROJECTS_API = "/api/projects";

const FULLNESS_PER_FEED = 20;
const HUNGER_STEP = 1;
const HUNGER_EVERY_MS = 180_000;
const POLL_MS = 3_000;
const TOKENS_PER_COIN = 1_000_000;
const FOOD_PER_COIN = 2;
const STARTER_FOOD = 3;

const TALK_LINES: Record<PetLanguage, readonly string[]> = {
  zh: [
    "今天也在认真写代码呀～",
    "摸摸头，给你加满灵感！",
    "累了的话记得喝口水休息一下～",
    "Token 正在努力变成小鱼干！",
    "我在这儿陪着你呢。",
  ],
  en: [
    "Shipping good code today~",
    "Headpats received! +10 inspiration.",
    "Remember to grab some water!",
    "Turning Tokens into fish kibble…",
    "Right here with you.",
  ],
};

interface StoredPetDoc {
  pet?: {
    name?: string;
    fullness?: number;
    food?: number;
    coins?: number;
    mined?: number;
    gift?: boolean;
    talk?: string;
    area?: string;
    checkin?: { last?: string; streak?: number };
    figure?: { driver?: string; [key: string]: unknown };
  };
  mood?: {
    doing?: string;
    bubble?: string | null;
  };
}

function detectLanguage(): PetLanguage {
  if (typeof document !== "undefined") {
    const lang = document.documentElement.lang?.toLowerCase() ?? "";
    if (lang.startsWith("en")) return "en";
    if (lang.startsWith("zh")) return "zh";
  }
  if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en")) {
    return "en";
  }
  return "zh";
}

function isDarkDocument(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

function normalizeArea(raw: unknown): RoamArea {
  if (raw === "page" || raw === "lower" || raw === "dock" || raw === "spot") return raw;
  return "page";
}

function normalizeTalk(raw: unknown): TalkFreq {
  if (raw === "off" || raw === "rare" || raw === "normal" || raw === "chatty") return raw;
  return "normal";
}

function streakForDoc(
  checkin: { last?: string; streak?: number } | undefined,
  today: string,
): {
  checkedInToday: boolean;
  streak: number;
} {
  const last = typeof checkin?.last === "string" ? checkin.last : "";
  const rawStreak =
    typeof checkin?.streak === "number" && checkin.streak > 0 ? Math.floor(checkin.streak) : 0;
  if (last === today) {
    return { checkedInToday: true, streak: Math.max(1, rawStreak) };
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (last === localDay(yesterday)) {
    return { checkedInToday: false, streak: rawStreak };
  }
  return { checkedInToday: false, streak: 0 };
}

function panelStateFromDoc(
  doc: StoredPetDoc,
  ui: {
    resting: boolean;
    dialogOpen: boolean;
    menuAt: { x: number; y: number } | null;
    language: PetLanguage;
  },
): PanelState {
  const pet = doc.pet ?? {};
  const mood = doc.mood ?? {};
  const today = localDay(new Date());
  const { checkedInToday, streak } = streakForDoc(pet.checkin, today);
  return {
    name:
      typeof pet.name === "string" && pet.name.trim() !== ""
        ? pet.name
        : ui.language === "zh"
          ? "宠物"
          : "Pet",
    fullness:
      typeof pet.fullness === "number" ? Math.min(100, Math.max(0, Math.round(pet.fullness))) : 80,
    food: typeof pet.food === "number" ? Math.max(0, Math.round(pet.food)) : STARTER_FOOD,
    coins: typeof pet.coins === "number" ? Math.max(0, Math.round(pet.coins * 100) / 100) : 0,
    doing: typeof mood.doing === "string" ? mood.doing : ui.resting ? "sleep" : "idle",
    resting: ui.resting,
    area: normalizeArea(pet.area),
    talk: normalizeTalk(pet.talk),
    language: ui.language,
    checkedInToday,
    streak,
    dialogOpen: ui.dialogOpen,
    menuAt: ui.menuAt,
  };
}

async function fetchPetDoc(): Promise<StoredPetDoc | null> {
  try {
    const res = await fetch(STATE_API, { credentials: "same-origin" });
    if (!res.ok) return null;
    const body = (await res.json()) as { state?: StoredPetDoc };
    return body.state ?? {};
  } catch {
    return null;
  }
}

async function patchPetDoc(update: Record<string, unknown>): Promise<StoredPetDoc | null> {
  try {
    const res = await fetch(STATE_API, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { state?: StoredPetDoc };
    return body.state ?? null;
  } catch {
    return null;
  }
}

async function readTotalTokens(): Promise<number | null> {
  try {
    const res = await fetch(PROJECTS_API, { credentials: "same-origin" });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      projects?: Array<{ totalTokens?: unknown }>;
    };
    let sum = 0;
    for (const p of body.projects ?? []) {
      if (
        typeof p.totalTokens === "number" &&
        Number.isFinite(p.totalTokens) &&
        p.totalTokens > 0
      ) {
        sum += p.totalTokens;
      }
    }
    return sum;
  } catch {
    return null;
  }
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(rec[k])}`).join(",")}}`;
}

function resolveDriverForDoc(
  doc: StoredPetDoc,
  drivers?: PetFigureDrivers,
): {
  driverId: string;
  createFigure: CreatePetFigure;
  figureConfig: Record<string, unknown>;
} | null {
  const resolve = drivers ? (id: string) => drivers.resolve(id) : resolvePetFigureDriver;
  const list = drivers ? () => drivers.list() : listPetFigureDrivers;
  const figureBlock = (doc.pet?.figure ?? {}) as Record<string, unknown>;
  const hasExplicitDriver = "driver" in figureBlock && typeof figureBlock.driver === "string";
  const explicit = hasExplicitDriver ? (figureBlock.driver as string).trim() : "";
  if (explicit === "none" || (hasExplicitDriver && explicit === "")) {
    return null;
  }
  if (explicit !== "") {
    const fn = resolve(explicit);
    if (fn) return { driverId: explicit, createFigure: fn, figureConfig: figureBlock };
  }
  const all = list();
  if (all.length > 0) {
    const fallbackId = all[0]!;
    const fn = resolve(fallbackId);
    if (fn) return { driverId: fallbackId, createFigure: fn, figureConfig: figureBlock };
  }
  return null;
}

/**
 * The persistent overlay layer mounted once in `WebAppModule.layers`: draws the pet on a stage,
 * positions her hit target and speech bubble, and mounts her right-click menu and settings dialog.
 */
export function PetStageLayer({ drivers }: { drivers?: PetFigureDrivers }) {
  const stageRootRef = useRef<HTMLDivElement>(null);
  const hitBoxRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<PetFigureInstance | null>(null);

  const [doc, setDoc] = useState<StoredPetDoc>({
    pet: { fullness: 80, food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    mood: { doing: "idle" },
  });
  const docRef = useRef<StoredPetDoc>(doc);
  docRef.current = doc;

  const [resting, setResting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [figureReady, setFigureReady] = useState(false);
  const unmountedRef = useRef(false);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    lastX: number;
  } | null>(null);

  const say = useCallback((text: string, durationMs = 4_200) => {
    if (unmountedRef.current) return;
    if (bubbleTimerRef.current !== null) clearTimeout(bubbleTimerRef.current);
    setBubbleText(text);
    figureRef.current?.talk?.();
    bubbleTimerRef.current = setTimeout(() => {
      if (unmountedRef.current) return;
      setBubbleText(null);
      bubbleTimerRef.current = null;
    }, durationMs);
  }, []);

  const applyUpdate = useCallback(async (update: Record<string, unknown>) => {
    const next = await patchPetDoc(update);
    if (next !== null) setDoc(next);
    return next;
  }, []);

  // Initial load + starter gift + periodic state poll & token mining
  useEffect(() => {
    let disposed = false;

    const syncOnce = async (isFirst: boolean) => {
      try {
        const remote = await fetchPetDoc();
        if (disposed || remote === null) return;
        let current = remote;

        if (isFirst && current.pet?.gift !== true) {
          const gifted = await patchPetDoc({
            pet: {
              gift: true,
              fullness: typeof current.pet?.fullness === "number" ? current.pet.fullness : 80,
              food: typeof current.pet?.food === "number" ? current.pet.food : STARTER_FOOD,
            },
          });
          if (disposed) return;
          if (gifted !== null) current = gifted;
        }

        // Remote bubble from `penguin pet say`
        const remoteBubble = current.mood?.bubble;
        if (typeof remoteBubble === "string" && remoteBubble.trim() !== "") {
          say(remoteBubble);
          void patchPetDoc({ mood: { bubble: null } });
        }

        // Mine coins from token usage
        const totalTokens = await readTotalTokens();
        if (!disposed && totalTokens !== null) {
          const mined = typeof current.pet?.mined === "number" ? current.pet.mined : 0;
          if (totalTokens > mined) {
            const deltaCoins = (totalTokens - mined) / TOKENS_PER_COIN;
            const prevCoins = typeof current.pet?.coins === "number" ? current.pet.coins : 0;
            const updated = await patchPetDoc({
              pet: {
                mined: totalTokens,
                coins: Math.round((prevCoins + deltaCoins) * 100) / 100,
              },
            });
            if (!disposed && updated !== null) current = updated;
          }
        }

        if (!disposed) setDoc(current);
      } finally {
        if (isFirst && !disposed) setInitialLoaded(true);
      }
    };

    void syncOnce(true);
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && typeof ev.data === "object" && (ev.data as { type?: unknown }).type === "pet:state-updated") {
        void syncOnce(false);
      }
    };
    window.addEventListener("message", onMessage);
    const pollId = setInterval(() => void syncOnce(false), POLL_MS);
    return () => {
      disposed = true;
      window.removeEventListener("message", onMessage);
      clearInterval(pollId);
    };
  }, [say]);

  // Hunger decay timer
  useEffect(() => {
    const id = setInterval(() => {
      const cur = docRef.current;
      const fullness = typeof cur.pet?.fullness === "number" ? cur.pet.fullness : 80;
      if (fullness > 0) {
        void applyUpdate({ pet: { fullness: Math.max(0, fullness - HUNGER_STEP) } });
      }
    }, HUNGER_EVERY_MS);
    return () => clearInterval(id);
  }, [applyUpdate]);

  // Boot or switch the figure driver once initial state has synced.
  // Keyed on a stable serialization of the resolved driver + config so periodic state polls
  // never cancel an in-flight load or restart an unchanged figure.
  const resolvedDriver = initialLoaded ? resolveDriverForDoc(doc, drivers) : null;
  const driverConfigKey = resolvedDriver
    ? stableJson([resolvedDriver.driverId, resolvedDriver.figureConfig])
    : "";

  useEffect(() => {
    if (!initialLoaded) return;
    const stageRoot = stageRootRef.current;
    if (!stageRoot) return;

    const resolved = resolveDriverForDoc(docRef.current, drivers);
    figureRef.current?.dispose?.();
    figureRef.current = null;
    (stageRoot as unknown as { __petFigure?: PetFigureInstance | null }).__petFigure = null;
    setFigureReady(false);

    if (!resolved) return;

    let cancelled = false;
    const mountEl = document.createElement("div");
    mountEl.setAttribute("data-pet-driver-mount", resolved.driverId);
    mountEl.style.cssText = "position:absolute;inset:0;pointer-events:none;";
    stageRoot.appendChild(mountEl);

    const bounds = () => {
      const W = Math.max(1, window.innerWidth || 800);
      const H = Math.max(1, window.innerHeight || 600);
      const S = Math.min(260, Math.max(128, H - 24)) / 256;
      return { W, H, floorY: H - 18, S };
    };
    const b0 = bounds();
    const stage: PetStage = {
      root: mountEl,
      bounds,
      start: { x: Math.round(b0.W * 0.82), y: b0.floorY },
      emit(kind: string) {
        if (cancelled || unmountedRef.current) return;
        if (kind === "touch") {
          const lines = TALK_LINES[detectLanguage()];
          const pick = lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!;
          say(pick);
          figureRef.current?.cue?.("bounce");
        }
      },
      talk(text: string) {
        if (cancelled || unmountedRef.current) return;
        say(text);
      },
    };

    resolved
      .createFigure(stage, {
        figure: resolved.figureConfig,
        dark: isDarkDocument,
      })
      .then((instance) => {
        if (cancelled || unmountedRef.current) {
          mountEl.remove();
          try {
            instance.dispose?.();
          } catch {
            // ignore third-party driver disposal error
          }
          return;
        }
        figureRef.current = instance;
        (stageRoot as unknown as { __petFigure?: PetFigureInstance | null }).__petFigure = instance;
        setFigureReady(true);
      })
      .catch((err) => {
        console.error("[pet] figure driver failed:", resolved.driverId, err);
        mountEl.remove();
        if (!cancelled && !unmountedRef.current) setFigureReady(false);
      });

    return () => {
      cancelled = true;
      const prev = figureRef.current;
      figureRef.current = null;
      (stageRoot as unknown as { __petFigure?: PetFigureInstance | null }).__petFigure = null;
      mountEl.remove();
      try {
        prev?.dispose?.();
      } catch {
        // ignore third-party driver disposal error
      }
    };
  }, [initialLoaded, driverConfigKey, drivers, say]);

  // Clear pending bubble timer on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (bubbleTimerRef.current !== null) {
        clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
    };
  }, []);

  // Sync conditions into the figure
  useEffect(() => {
    const fig = figureRef.current;
    if (!fig) return;
    const area = normalizeArea(doc.pet?.area);
    fig.set?.({
      roam: area === "spot" || resting ? "off" : "free",
      dialogOpen,
      state: resting ? "sleep" : (doc.mood?.doing ?? "idle"),
      dark: isDarkDocument(),
    });
  }, [doc.pet?.area, doc.mood?.doing, resting, dialogOpen, figureReady]);

  // Animation loop: steps the figure and positions hitBox & speech bubble
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const fig = figureRef.current;
      if (fig) {
        fig.step(dt);
        const layout = fig.layout();
        const hit = layout.hit[0];
        const hitEl = hitBoxRef.current;
        if (hit && hitEl && hit.r > 0) {
          const d = Math.max(48, Math.round(hit.r * 2));
          hitEl.style.width = `${d}px`;
          hitEl.style.height = `${d}px`;
          hitEl.style.transform = `translate3d(${Math.round(hit.x - d / 2)}px, ${Math.round(hit.y - d / 2)}px, 0)`;
        }
        const bubbleEl = bubbleRef.current;
        if (bubbleEl && layout.bubble) {
          const bx = Math.max(70, Math.min((window.innerWidth || 800) - 70, layout.bubble.x));
          const by = Math.max(44, layout.bubble.y);
          bubbleEl.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0) translate(-50%, -100%)`;
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    const onResize = () => figureRef.current?.resize?.();
    window.addEventListener("resize", onResize);
    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // Periodic roam & chatter habits
  useEffect(() => {
    const id = setInterval(() => {
      if (resting || dialogOpen) return;
      const fig = figureRef.current;
      if (!fig) return;
      const area = normalizeArea(docRef.current.pet?.area);
      if (area !== "spot" && Math.random() < 0.35) {
        const W = window.innerWidth || 800;
        const margin = 90;
        const targetX = margin + Math.random() * Math.max(80, W - margin * 2);
        fig.walk?.(targetX, false);
      }
      const talk = normalizeTalk(docRef.current.pet?.talk);
      const chance = talk === "off" ? 0 : talk === "rare" ? 0.08 : talk === "chatty" ? 0.45 : 0.2;
      if (Math.random() < chance) {
        const lines = TALK_LINES[detectLanguage()];
        const pick = lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!;
        say(pick);
      }
    }, 10_000);
    return () => clearInterval(id);
  }, [resting, dialogOpen, say]);

  // Actions
  const handleFeed = useCallback(() => {
    const cur = docRef.current.pet ?? {};
    const food = typeof cur.food === "number" ? cur.food : STARTER_FOOD;
    const fullness = typeof cur.fullness === "number" ? cur.fullness : 80;
    const lang = detectLanguage();
    if (food < 1) {
      say(
        lang === "zh" ? "口粮吃光啦，去商店买点小鱼干吧～" : "Out of food! Grab some in the shop~",
      );
      return;
    }
    const nextFullness = Math.min(100, fullness + FULLNESS_PER_FEED);
    figureRef.current?.cue?.("cheer");
    figureRef.current?.do?.("excited");
    say(lang === "zh" ? "阿姆阿姆，真香！(+20)" : "Nom nom, delicious! (+20)");
    void applyUpdate({
      pet: { fullness: nextFullness, food: food - 1 },
      mood: { doing: "eat" },
    });
  }, [applyUpdate, say]);

  const handleBuyFood = useCallback(() => {
    const cur = docRef.current.pet ?? {};
    const coins = typeof cur.coins === "number" ? cur.coins : 0;
    const food = typeof cur.food === "number" ? cur.food : 0;
    if (coins < 1) return;
    figureRef.current?.cue?.("cheer");
    const lang = detectLanguage();
    say(lang === "zh" ? "耶！粮仓又满起来啦～" : "Yay! Pantry restocked~");
    void applyUpdate({
      pet: {
        coins: Math.max(0, Math.round((coins - 1) * 100) / 100),
        food: food + FOOD_PER_COIN,
      },
    });
  }, [applyUpdate, say]);

  const handleCheckIn = useCallback(() => {
    const cur = docRef.current.pet ?? {};
    const today = localDay(new Date());
    const { checkedInToday, streak } = streakForDoc(cur.checkin, today);
    if (checkedInToday) return;
    const nextStreak = streak + 1;
    const food = typeof cur.food === "number" ? cur.food : 0;
    figureRef.current?.cue?.("cheer");
    figureRef.current?.do?.("happy");
    const lang = detectLanguage();
    say(
      lang === "zh"
        ? `签到成功！连续 ${nextStreak} 天，获得 1 份小鱼干～`
        : `Checked in! ${nextStreak}-day streak, +1 portion of food~`,
    );
    void applyUpdate({
      pet: {
        food: food + 1,
        checkin: { last: today, streak: nextStreak },
      },
    });
  }, [applyUpdate, say]);

  const handleChat = useCallback(() => {
    const lang = detectLanguage();
    const lines = TALK_LINES[lang];
    const pick = lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!;
    figureRef.current?.cue?.("bounce");
    say(pick);
  }, [say]);

  const handleToggleRest = useCallback(() => {
    setResting((prev) => {
      const next = !prev;
      figureRef.current?.stopWalk?.();
      figureRef.current?.do?.(next ? "sleep" : "stand");
      const lang = detectLanguage();
      say(
        next
          ? lang === "zh"
            ? "晚安，先咪一会儿…"
            : "Zzz… resting for a bit."
          : lang === "zh"
            ? "醒来啦，随时待命！"
            : "Awake and ready!",
      );
      void applyUpdate({ mood: { doing: next ? "sleep" : "idle" } });
      return next;
    });
  }, [applyUpdate, say]);

  const panelState = panelStateFromDoc(doc, {
    resting,
    dialogOpen,
    menuAt,
    language,
  });

  const callbacks: PanelCallbacks = {
    onFeed: handleFeed,
    onBuyFood: handleBuyFood,
    onCheckIn: handleCheckIn,
    onChat: handleChat,
    onToggleRest: handleToggleRest,
    onAreaChange: (area) => void applyUpdate({ pet: { area } }),
    onTalkChange: (talk) => void applyUpdate({ pet: { talk } }),
    onOpenSettings: () => {
      setLanguage(detectLanguage());
      setDialogOpen(true);
    },
    onCloseDialog: () => setDialogOpen(false),
    onCloseMenu: () => setMenuAt(null),
  };

  return (
    <div
      data-pet-layer
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 30,
        overflow: "hidden",
        userSelect: "none",
      }}
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
    >
      {/* The stage root where the figure driver appends its WebGL canvas or sprite tree */}
      <div
        ref={stageRootRef}
        data-pet-stage
        data-pet-figure-ready={figureReady ? "true" : "false"}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Speech bubble */}
      <div
        ref={bubbleRef}
        data-pet-bubble
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          maxWidth: "230px",
          pointerEvents: "none",
          zIndex: 40,
          transform: "translate3d(80vw, 75vh, 0) translate(-50%, -100%)",
          display: bubbleText ? "block" : "none",
        }}
        className="pointer-events-none absolute z-40 max-w-[230px] rounded-md border border-line bg-overlay px-2.5 py-1.5 text-xs whitespace-pre-wrap text-fg shadow-lg"
      >
        {bubbleText}
      </div>

      {/* Hit circle over the pet's body: only this spot intercepts pointer events */}
      <div
        ref={hitBoxRef}
        data-pet-hit
        title={panelState.name}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "120px",
          height: "140px",
          pointerEvents: figureReady ? "auto" : "none",
          zIndex: 30,
          cursor: "grab",
          touchAction: "none",
          borderRadius: "9999px",
          transform: "translate3d(calc(82vw - 60px), calc(100vh - 160px), 0)",
        }}
        className={figureReady ? "pointer-events-auto absolute z-30 cursor-grab rounded-full touch-none active:cursor-grabbing" : "pointer-events-none absolute z-30 rounded-full"}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
            lastX: e.clientX,
          };
          figureRef.current?.stopWalk?.();
          figureRef.current?.pointer?.("down", { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) {
            figureRef.current?.pointer?.("move", { x: e.clientX, y: e.clientY });
            return;
          }
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (!drag.moved && Math.hypot(dx, dy) > 6) {
            drag.moved = true;
          }
          if (drag.moved) {
            const stepDx = e.clientX - drag.lastX;
            const facing: 1 | -1 = stepDx < 0 ? -1 : 1;
            drag.lastX = e.clientX;
            figureRef.current?.pointer?.("move", { x: e.clientX, y: e.clientY });
            figureRef.current?.place?.(e.clientX, facing);
          }
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          dragRef.current = null;
          figureRef.current?.pointer?.("up", { x: e.clientX, y: e.clientY });
          if (drag && !drag.moved && !figureReady) {
            handleChat();
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          figureRef.current?.pointer?.("cancel", null);
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          handleFeed();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setLanguage(detectLanguage());
          setMenuAt({ x: e.clientX, y: e.clientY });
        }}
      />

      {/* Right-click context menu & Settings dialog */}
      <PetMenu state={panelState} callbacks={callbacks} />
      <PetDialog state={panelState} callbacks={callbacks} />
    </div>
  );
}

/**
 * The `/pet` route contributed to `WebAppModule.pages`: renders the companion's dashboard cards
 * (daily check-in, Token footprint graph, status & feeding, shop, and roam/chatter habits) as a
 * full page inside the app shell.
 */
export function PetPage() {
  const [doc, setDoc] = useState<StoredPetDoc>({
    pet: { fullness: 80, food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    mood: { doing: "idle" },
  });
  const [language] = useState<PetLanguage>(detectLanguage);

  useEffect(() => {
    let cancelled = false;
    void fetchPetDoc().then((remote) => {
      if (!cancelled && remote !== null) setDoc(remote);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyUpdate = useCallback(async (update: Record<string, unknown>) => {
    const next = await patchPetDoc(update);
    if (next !== null) setDoc(next);
  }, []);

  const state = panelStateFromDoc(doc, {
    resting: doc.mood?.doing === "sleep",
    dialogOpen: false,
    menuAt: null,
    language,
  });
  const copy = PET_COPY[language] ?? PET_COPY.zh;

  return (
    <div data-pet-page className="mx-auto max-w-2xl space-y-4 p-6">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-fg">{state.name}</h1>
        <p className="text-xs text-fg-muted">{copy.dialogSubtitle}</p>
      </div>
      <CheckInCard
        state={state}
        copy={copy}
        onCheckIn={() => {
          if (state.checkedInToday) return;
          const today = localDay(new Date());
          void applyUpdate({
            pet: {
              food: state.food + 1,
              checkin: { last: today, streak: state.streak + 1 },
            },
          });
        }}
      />
      <UsageCard open={true} copy={copy} />
      <StatusCard
        state={state}
        copy={copy}
        onFeed={() => {
          if (state.food < 1) return;
          void applyUpdate({
            pet: {
              fullness: Math.min(100, state.fullness + FULLNESS_PER_FEED),
              food: state.food - 1,
            },
            mood: { doing: "eat" },
          });
        }}
      />
      <ShopCard
        state={state}
        copy={copy}
        onBuyFood={() => {
          if (state.coins < 1) return;
          void applyUpdate({
            pet: {
              coins: Math.max(0, Math.round((state.coins - 1) * 100) / 100),
              food: state.food + FOOD_PER_COIN,
            },
          });
        }}
      />
      <HabitCard
        state={state}
        copy={copy}
        onAreaChange={(area) => void applyUpdate({ pet: { area } })}
        onTalkChange={(talk) => void applyUpdate({ pet: { talk } })}
      />
    </div>
  );
}
