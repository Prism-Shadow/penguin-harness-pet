/**
 * The pet's stage layer (`WebAppModule.layers`) and dashboard pages (`WebAppModule.pages`:
 * `/pet` and `/pet/embed`), running directly inside the Web App's own document and React root.
 *
 * Supports multiple raised pets sharing wallet/pantry/check-in/default habits (`shared`) while
 * keeping per-pet figure, fullness, nicknames, roam/talk overrides, visibility, position, and
 * Agent conversation sessions (`pets[petId]`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CloseButton,
  Input,
  PageFrame,
  PageHeader,
  Select,
  menuPanelClass,
  toastError,
} from "@prismshadow/penguin-ui";
import {
  askPetAgent,
  describeActiveCharacter,
  figureNameKey,
  formatPetChatError,
  resolveFigureName,
} from "./agent-chat.js";
import { AgentCard, AppearanceCard, DangerZoneCard } from "./settings-cards.js";
import {
  listPetFigureDrivers,
  resolvePetFigureDriver,
  type CreatePetFigure,
  type PetFigureDrivers,
  type PetFigureInstance,
  type PetStage,
} from "./contract.js";
import {
  STARTER_FOOD,
  buildMultiPetPatch,
  defaultSlotX,
  normalizeMultiPet,
  petIdOf,
  petRecordAsChatDoc,
  resolveEffectiveHabits,
  type NormalizedShared,
  type PetRecord,
  type StoredPetDoc,
} from "./multi-pet.js";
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

function broadcastPetStateUpdated(): void {
  if (typeof window === "undefined") return;
  try {
    window.postMessage({ type: "pet:state-updated" }, window.location.origin);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "pet:state-updated" }, window.location.origin);
    }
  } catch {
    // ignore cross-origin framing
  }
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

function displayNameForPet(pet: PetRecord, language: PetLanguage): string {
  const figName = pet.figureNames?.[figureNameKey(pet.figure)];
  if (typeof figName === "string" && figName.trim() !== "") return figName.trim();
  if (typeof pet.name === "string" && pet.name.trim() !== "") return pet.name.trim();
  if (pet.figure) {
    return describeActiveCharacter(petRecordAsChatDoc(pet), language).displayName;
  }
  return language === "zh" ? "宠物" : "Pet";
}

function panelStateForPet(
  pet: PetRecord,
  shared: NormalizedShared,
  petCount: number,
  ui: {
    resting: boolean;
    dialogOpen: boolean;
    menuAt: { x: number; y: number } | null;
    language: PetLanguage;
  },
): PanelState {
  const today = localDay(new Date());
  const { checkedInToday, streak } = streakForDoc(shared.checkin, today);
  const habits = resolveEffectiveHabits(pet, shared);
  const doing = typeof pet.mood?.doing === "string" ? pet.mood.doing : ui.resting ? "sleep" : "idle";
  return {
    petId: pet.id,
    petCount,
    visible: pet.visible !== false,
    name: displayNameForPet(pet, ui.language),
    fullness:
      typeof pet.fullness === "number" ? Math.min(100, Math.max(0, Math.round(pet.fullness))) : 80,
    food: shared.food,
    coins: shared.coins,
    doing,
    resting: ui.resting,
    area: habits.area,
    talk: habits.talk,
    sharedArea: shared.area,
    sharedTalk: shared.talk,
    inheritsArea: habits.inheritsArea,
    inheritsTalk: habits.inheritsTalk,
    language: ui.language,
    ...(typeof pet.projectId === "string" && pet.projectId ? { projectId: pet.projectId } : {}),
    ...(typeof pet.agentId === "string" && pet.agentId ? { agentId: pet.agentId } : {}),
    ...(pet.figure ? { figure: pet.figure } : {}),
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

function resolveDriverForPet(
  pet: PetRecord,
  drivers?: PetFigureDrivers,
): {
  driverId: string;
  createFigure: CreatePetFigure;
  figureConfig: Record<string, unknown>;
} | null {
  const resolve = drivers ? (id: string) => drivers.resolve(id) : resolvePetFigureDriver;
  const list = drivers ? () => drivers.list() : listPetFigureDrivers;
  const figureBlock = (pet.figure ?? {}) as Record<string, unknown>;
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
 * One floating pet actor on the desktop stage: owns its own figure driver instance, hit circle,
 * speech bubble, quick-chat composer, right-click menu, and settings dialog.
 */
function PetActor({
  pet,
  shared,
  doc,
  petCount,
  slotFraction,
  initialLoaded,
  drivers,
  remoteBubble,
  onClearRemoteBubble,
  onPatch,
  onDocReplaced,
}: {
  pet: PetRecord;
  shared: NormalizedShared;
  doc: StoredPetDoc;
  petCount: number;
  slotFraction: number;
  initialLoaded: boolean;
  drivers?: PetFigureDrivers;
  remoteBubble: string | null;
  onClearRemoteBubble(): void;
  onPatch(
    petId: string,
    changes: {
      pet?: Record<string, unknown>;
      mood?: Record<string, unknown>;
      shared?: Record<string, unknown>;
      makeActive?: boolean;
    },
  ): Promise<StoredPetDoc | null>;
  onDocReplaced(next: StoredPetDoc): void;
}) {
  const stageRootRef = useRef<HTMLDivElement>(null);
  const hitBoxRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const chatBoxRef = useRef<HTMLFormElement>(null);
  const figureRef = useRef<PetFigureInstance | null>(null);

  const petRef = useRef<PetRecord>(pet);
  petRef.current = pet;
  const sharedRef = useRef<NormalizedShared>(shared);
  sharedRef.current = shared;

  const [resting, setResting] = useState(pet.mood?.doing === "sleep");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [figureReady, setFigureReady] = useState(false);

  const unmountedRef = useRef(false);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatBusyRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    lastX: number;
  } | null>(null);

  const say = useCallback((text: string, durationMs = 5_000) => {
    if (unmountedRef.current) return;
    if (bubbleTimerRef.current !== null) clearTimeout(bubbleTimerRef.current);
    setBubbleText(text);
    figureRef.current?.talk?.();
    if (durationMs > 0) {
      bubbleTimerRef.current = setTimeout(() => {
        if (unmountedRef.current) return;
        setBubbleText(null);
        bubbleTimerRef.current = null;
      }, durationMs);
    } else {
      bubbleTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (remoteBubble && remoteBubble.trim() !== "") {
      say(remoteBubble);
      onClearRemoteBubble();
    }
  }, [remoteBubble, say, onClearRemoteBubble]);

  const sendToAgent = useCallback(
    async (userMessage: string) => {
      if (chatBusyRef.current) return;
      const lang = detectLanguage();
      setLanguage(lang);
      setChatError(null);
      chatBusyRef.current = true;
      setChatBusy(true);
      const ac = new AbortController();
      chatAbortRef.current = ac;
      say("…", 0);
      try {
        const result = await askPetAgent({
          doc: petRecordAsChatDoc(petRef.current),
          userMessage,
          lang,
          signal: ac.signal,
          onDelta: (partial) => {
            if (!unmountedRef.current) say(partial, 0);
          },
          onSessionReady: (sessionId, figureKey) => {
            void onPatch(petRef.current.id, {
              pet: { chatSessionId: sessionId, chatFigureKey: figureKey },
              makeActive: true,
            });
          },
        });
        if (!unmountedRef.current) {
          figureRef.current?.cue?.("bounce");
          say(result.text, 7_000);
        }
      } catch (err) {
        if (!unmountedRef.current && !ac.signal.aborted) {
          if (bubbleTimerRef.current !== null) {
            clearTimeout(bubbleTimerRef.current);
            bubbleTimerRef.current = null;
          }
          setBubbleText(null);
          const msg = formatPetChatError(err, lang);
          setChatError(msg);
          toastError(msg);
        }
      } finally {
        if (chatAbortRef.current === ac) chatAbortRef.current = null;
        chatBusyRef.current = false;
        if (!unmountedRef.current) setChatBusy(false);
      }
    },
    [onPatch, say],
  );

  // Boot or switch this pet's figure driver.
  const resolvedDriver = initialLoaded ? resolveDriverForPet(pet, drivers) : null;
  const driverConfigKey = resolvedDriver
    ? stableJson([pet.id, resolvedDriver.driverId, resolvedDriver.figureConfig])
    : "";

  useEffect(() => {
    if (!initialLoaded) return;
    const stageRoot = stageRootRef.current;
    if (!stageRoot) return;

    const resolved = resolveDriverForPet(petRef.current, drivers);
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
    const startFrac =
      typeof petRef.current.slotX === "number" &&
      petRef.current.slotX >= 0.05 &&
      petRef.current.slotX <= 0.95
        ? petRef.current.slotX
        : slotFraction;

    const stage: PetStage = {
      root: mountEl,
      bounds,
      start: { x: Math.round(b0.W * startFrac), y: b0.floorY },
      emit(kind: string, detail?: unknown) {
        if (cancelled || unmountedRef.current) return;
        if (kind === "touch") {
          const touchKind =
            detail && typeof detail === "object" && "kind" in detail
              ? (detail as { kind?: unknown }).kind
              : undefined;
          if (touchKind !== undefined && touchKind !== "poke" && touchKind !== "pet") {
            return;
          }
          figureRef.current?.cue?.("bounce");
          const lang = detectLanguage();
          void sendToAgent(
            lang === "zh"
              ? touchKind === "pet"
                ? "（用户温柔地摸了摸你，请用当前角色身份简短回应一句）"
                : "（用户轻轻戳了你一下，请用当前角色身份自然地打个招呼或回应一句）"
              : touchKind === "pet"
                ? "(The user gently petted you. React briefly in character.)"
                : "(The user gently poked you. Greet or react briefly in character.)",
          );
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
            // ignore disposal error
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
        // ignore disposal error
      }
    };
  }, [initialLoaded, driverConfigKey, drivers, say, sendToAgent, slotFraction]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      chatAbortRef.current?.abort();
      if (bubbleTimerRef.current !== null) {
        clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
    };
  }, []);

  const effectiveHabits = resolveEffectiveHabits(pet, shared);

  useEffect(() => {
    const fig = figureRef.current;
    if (!fig) return;
    fig.set?.({
      roam: effectiveHabits.area === "spot" || resting || chatOpen ? "off" : "free",
      dialogOpen: dialogOpen || chatOpen,
      state: resting ? "sleep" : (pet.mood?.doing ?? "idle"),
      dark: isDarkDocument(),
    });
  }, [effectiveHabits.area, pet.mood?.doing, resting, dialogOpen, chatOpen, figureReady]);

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
          const bx = Math.max(90, Math.min((window.innerWidth || 800) - 90, layout.bubble.x));
          const by = Math.max(44, layout.bubble.y);
          bubbleEl.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0) translate(-50%, -100%)`;
        }
        const chatEl = chatBoxRef.current;
        if (chatEl && layout.bubble) {
          const cx = Math.max(150, Math.min((window.innerWidth || 800) - 150, layout.bubble.x));
          const cy = Math.min(
            (window.innerHeight || 600) - 18,
            Math.max(92, (hit?.y ?? layout.bubble.y) + (hit?.r ?? 60) + 12),
          );
          chatEl.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy)}px, 0) translate(-50%, -100%)`;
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

  useEffect(() => {
    const id = setInterval(() => {
      if (resting || dialogOpen || chatOpen) return;
      const fig = figureRef.current;
      if (!fig) return;
      const habits = resolveEffectiveHabits(petRef.current, sharedRef.current);
      if (habits.area !== "spot" && Math.random() < 0.35) {
        const W = window.innerWidth || 800;
        const margin = 90;
        const targetX = margin + Math.random() * Math.max(80, W - margin * 2);
        fig.walk?.(targetX, false);
      }
    }, 10_000);
    return () => clearInterval(id);
  }, [resting, dialogOpen, chatOpen]);

  const handleFeed = useCallback(() => {
    const food = sharedRef.current.food;
    const fullness = typeof petRef.current.fullness === "number" ? petRef.current.fullness : 80;
    const lang = detectLanguage();
    if (food < 1) {
      say(
        lang === "zh" ? "口粮吃光啦，去商店补一点吧～" : "Out of treats! Grab some in the shop~",
      );
      return;
    }
    const nextFullness = Math.min(100, fullness + FULLNESS_PER_FEED);
    figureRef.current?.cue?.("cheer");
    figureRef.current?.do?.("excited");
    say(lang === "zh" ? "好吃！(+20)" : "Yum! (+20)");
    void onPatch(petRef.current.id, {
      pet: { fullness: nextFullness },
      mood: { doing: "eat" },
      shared: { food: food - 1 },
      makeActive: true,
    });
  }, [onPatch, say]);

  const handleBuyFood = useCallback(() => {
    const { coins, food } = sharedRef.current;
    if (coins < 1) return;
    figureRef.current?.cue?.("cheer");
    const lang = detectLanguage();
    say(lang === "zh" ? "耶！口粮补满啦～" : "Yay! Pantry restocked~");
    void onPatch(petRef.current.id, {
      shared: {
        coins: Math.max(0, Math.round((coins - 1) * 100) / 100),
        food: food + FOOD_PER_COIN,
      },
    });
  }, [onPatch, say]);

  const handleCheckIn = useCallback(() => {
    const today = localDay(new Date());
    const { checkedInToday, streak } = streakForDoc(sharedRef.current.checkin, today);
    if (checkedInToday) return;
    const nextStreak = streak + 1;
    const food = sharedRef.current.food;
    figureRef.current?.cue?.("cheer");
    figureRef.current?.do?.("happy");
    const lang = detectLanguage();
    say(
      lang === "zh"
        ? `签到成功！连续 ${nextStreak} 天，获得 1 份口粮～`
        : `Checked in! ${nextStreak}-day streak, +1 portion of treats~`,
    );
    void onPatch(petRef.current.id, {
      shared: {
        food: food + 1,
        checkin: { last: today, streak: nextStreak },
      },
    });
  }, [onPatch, say]);

  const handleChat = useCallback(() => {
    setLanguage(detectLanguage());
    setChatOpen(true);
  }, []);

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
      void onPatch(petRef.current.id, { mood: { doing: next ? "sleep" : "idle" } });
      return next;
    });
  }, [onPatch, say]);

  const panelState = panelStateForPet(pet, shared, petCount, {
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
    onAreaChange: (area) =>
      void onPatch(pet.id, { pet: { area: area === "shared" ? null : area } }),
    onTalkChange: (talk) =>
      void onPatch(pet.id, { pet: { talk: talk === "shared" ? null : talk } }),
    onSharedHabitChange: (patch) => void onPatch(pet.id, { shared: patch }),
    onVisibleChange: (visible) => void onPatch(pet.id, { pet: { visible } }),
    onFigureChange: (figure) => {
      const nextName = resolveFigureName(petRecordAsChatDoc(petRef.current), figure, detectLanguage());
      void onPatch(pet.id, {
        pet: { figure, name: nextName, chatSessionId: null, chatFigureKey: null },
        makeActive: true,
      });
    },
    onAgentChange: (projectId, agentId) =>
      void onPatch(pet.id, {
        pet: { projectId, agentId, chatSessionId: null, chatFigureKey: null },
        makeActive: true,
      }),
    onCleaned: (nextState) => {
      onDocReplaced(nextState as StoredPetDoc);
      setChatError(null);
      setBubbleText(null);
    },
    onOpenSettings: () => {
      setLanguage(detectLanguage());
      setDialogOpen(true);
    },
    onCloseDialog: () => setDialogOpen(false),
    onCloseMenu: () => setMenuAt(null),
  };

  // Unused param lint guard: keep doc reference synced for callbacks
  void doc;

  const initialLeftVw = Math.round(slotFraction * 100);

  return (
    <div
      data-pet-actor={pet.id}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      className="pointer-events-none absolute inset-0"
    >
      <div
        ref={stageRootRef}
        data-pet-stage
        data-pet-figure-ready={figureReady ? "true" : "false"}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        className="pointer-events-none absolute inset-0"
      />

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
          transform: `translate3d(${initialLeftVw}vw, 75vh, 0) translate(-50%, -100%)`,
          display: bubbleText ? "block" : "none",
        }}
        className="pointer-events-none absolute z-40 max-w-[230px] rounded-md border border-line bg-overlay px-2.5 py-1.5 text-xs whitespace-pre-wrap text-fg shadow-lg"
      >
        {bubbleText}
      </div>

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
          transform: `translate3d(calc(${initialLeftVw}vw - 60px), calc(100vh - 160px), 0)`,
        }}
        className={
          figureReady
            ? "pointer-events-auto absolute z-30 cursor-grab rounded-full touch-none active:cursor-grabbing"
            : "pointer-events-none absolute z-30 rounded-full"
        }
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
          if (drag?.moved) {
            const W = Math.max(1, window.innerWidth || 800);
            const nextFrac = Math.max(0.08, Math.min(0.92, e.clientX / W));
            void onPatch(pet.id, { pet: { slotX: Math.round(nextFrac * 1000) / 1000 } });
          } else if (drag && !drag.moved && !figureReady) {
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

      {chatOpen && (
        <form
          ref={chatBoxRef}
          data-pet-chat-box
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "300px",
            pointerEvents: "auto",
            zIndex: 45,
            transform: `translate3d(${initialLeftVw}vw, calc(100vh - 24px), 0) translate(-50%, -100%)`,
          }}
          className={`${menuPanelClass} pointer-events-auto absolute flex flex-col gap-1.5 p-2`}
          onSubmit={(e) => {
            e.preventDefault();
            const text = chatDraft.trim();
            if (!text || chatBusy) return;
            setChatDraft("");
            setChatError(null);
            void sendToAgent(text);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setChatOpen(false);
              setChatError(null);
            }
          }}
        >
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <Input
                autoFocus
                type="text"
                size="sm"
                value={chatDraft}
                disabled={chatBusy}
                onChange={(e) => {
                  setChatDraft(e.target.value);
                  if (chatError) setChatError(null);
                }}
                placeholder={
                  language === "zh"
                    ? `和 ${panelState.name} 说点什么…`
                    : `Say something to ${panelState.name}…`
                }
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={chatBusy || !chatDraft.trim()}
            >
              {chatBusy ? "…" : language === "zh" ? "发送" : "Send"}
            </Button>
            <CloseButton
              label={language === "zh" ? "关闭对话" : "Close chat"}
              onClose={() => {
                setChatOpen(false);
                setChatError(null);
              }}
            />
          </div>
          {chatError && (
            <p
              role="alert"
              data-pet-chat-error
              style={{ color: "var(--ui-danger, #dc2626)", fontSize: "11px", lineHeight: 1.35 }}
              className="px-1"
            >
              {chatError}
            </p>
          )}
        </form>
      )}

      <PetMenu state={panelState} callbacks={callbacks} />
      <PetDialog state={panelState} callbacks={callbacks} />
    </div>
  );
}

/**
 * The persistent overlay layer mounted once in `WebAppModule.layers`: coordinates shared state
 * syncing / token mining / hunger decay and mounts one `PetActor` per visible raised pet.
 */
export function PetStageLayer({ drivers }: { drivers?: PetFigureDrivers }) {
  // Never mount floating desktop pets inside embedded workbench iframes (e.g. /pet/embed).
  if (typeof window !== "undefined" && window.self !== window.top) {
    return null;
  }

  const [doc, setDoc] = useState<StoredPetDoc>({
    shared: { food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    pet: { fullness: 80, food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    mood: { doing: "idle" },
  });
  const docRef = useRef<StoredPetDoc>(doc);
  docRef.current = doc;

  const [initialLoaded, setInitialLoaded] = useState(false);
  const [remoteBubbles, setRemoteBubbles] = useState<Record<string, string>>({});

  const applyPetPatch = useCallback(
    async (
      petId: string,
      changes: {
        pet?: Record<string, unknown>;
        mood?: Record<string, unknown>;
        shared?: Record<string, unknown>;
        makeActive?: boolean;
      },
    ) => {
      const payload = buildMultiPetPatch(docRef.current, petId, changes);
      const next = await patchPetDoc(payload);
      if (next !== null) setDoc(next);
      return next;
    },
    [],
  );

  // Initial load + starter gift + periodic state poll & shared token mining
  useEffect(() => {
    let disposed = false;

    const syncOnce = async (isFirst: boolean) => {
      try {
        const remote = await fetchPetDoc();
        if (disposed || remote === null) return;
        let current = remote;
        const pool = normalizeMultiPet(current);

        if (isFirst && !pool.shared.gift) {
          const gifted = await patchPetDoc(
            buildMultiPetPatch(current, pool.activePetId, {
              shared: { gift: true, food: pool.shared.food },
            }),
          );
          if (disposed) return;
          if (gifted !== null) current = gifted;
        }

        // Remote bubble from `penguin pet say`
        const curPool = normalizeMultiPet(current);
        const legacyBubble = current.mood?.bubble;
        if (typeof legacyBubble === "string" && legacyBubble.trim() !== "") {
          setRemoteBubbles((prev) => ({ ...prev, [curPool.activePetId]: legacyBubble }));
          void patchPetDoc({ mood: { bubble: null } });
        }
        for (const p of curPool.pets) {
          const b = p.mood?.bubble;
          if (typeof b === "string" && b.trim() !== "") {
            setRemoteBubbles((prev) => ({ ...prev, [p.id]: b }));
            void patchPetDoc({ pets: { [p.id]: { mood: { bubble: null } } } });
          }
        }

        // Mine shared coins from total Token usage once across all pets
        const totalTokens = await readTotalTokens();
        if (!disposed && totalTokens !== null) {
          const latestPool = normalizeMultiPet(current);
          if (totalTokens > latestPool.shared.mined) {
            const deltaCoins = (totalTokens - latestPool.shared.mined) / TOKENS_PER_COIN;
            const nextCoins = Math.round((latestPool.shared.coins + deltaCoins) * 100) / 100;
            const updated = await patchPetDoc(
              buildMultiPetPatch(current, latestPool.activePetId, {
                shared: { mined: totalTokens, coins: nextCoins },
              }),
            );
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
      if (
        ev.data &&
        typeof ev.data === "object" &&
        (ev.data as { type?: unknown }).type === "pet:state-updated"
      ) {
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
  }, []);

  // Hunger decay across all raised pets
  useEffect(() => {
    const id = setInterval(() => {
      const curDoc = docRef.current;
      const pool = normalizeMultiPet(curDoc);
      const hasPetsMap =
        curDoc.pets !== undefined && curDoc.pets !== null && Object.keys(curDoc.pets).length > 0;
      const petsPatch: Record<string, Record<string, unknown>> = {};
      let any = false;
      for (const p of pool.pets) {
        const fullness = typeof p.fullness === "number" ? p.fullness : 80;
        if (fullness > 0) {
          petsPatch[p.id] = { fullness: Math.max(0, fullness - HUNGER_STEP) };
          any = true;
        }
      }
      if (!any) return;
      const activeEntry = petsPatch[pool.activePetId];
      void patchPetDoc({
        ...(hasPetsMap ? { pets: petsPatch } : {}),
        ...(activeEntry ? { pet: activeEntry } : {}),
      }).then((next) => {
        if (next !== null) setDoc(next);
      });
    }, HUNGER_EVERY_MS);
    return () => clearInterval(id);
  }, []);

  const pool = normalizeMultiPet(doc);
  const visiblePets = pool.pets.filter((p) => p.visible !== false);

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
      {visiblePets.map((pet, idx) => (
        <PetActor
          key={pet.id}
          pet={pet}
          shared={pool.shared}
          doc={doc}
          petCount={pool.pets.length}
          slotFraction={defaultSlotX(idx, visiblePets.length)}
          initialLoaded={initialLoaded}
          drivers={drivers}
          remoteBubble={remoteBubbles[pet.id] ?? null}
          onClearRemoteBubble={() =>
            setRemoteBubbles((prev) => {
              if (!(pet.id in prev)) return prev;
              const next = { ...prev };
              delete next[pet.id];
              return next;
            })
          }
          onPatch={applyPetPatch}
          onDocReplaced={(next) => setDoc(next)}
        />
      ))}
    </div>
  );
}

interface AdoptableAgent {
  projectId: string;
  agentId: string;
  name: string;
}

/**
 * Shared dashboard content used by both `/pet` (`PetPage`) and `/pet/embed` (`PetEmbedPage`,
 * opened inside an Agent's `pet` workbench in App Center).
 */
function PetDashboard({
  embedded,
  initialProjectId,
  initialAgentId,
}: {
  embedded: boolean;
  initialProjectId?: string;
  initialAgentId?: string;
}) {
  const [doc, setDoc] = useState<StoredPetDoc>({
    shared: { food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    pet: { fullness: 80, food: STARTER_FOOD, coins: 0, area: "page", talk: "normal" },
    mood: { doing: "idle" },
  });
  const docRef = useRef<StoredPetDoc>(doc);
  docRef.current = doc;

  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const scopedPetId =
    initialProjectId || initialAgentId ? petIdOf(initialProjectId, initialAgentId) : null;
  const [selectedPetId, setSelectedPetId] = useState<string | null>(scopedPetId);

  const [adoptOpen, setAdoptOpen] = useState(false);
  const [adoptCandidates, setAdoptCandidates] = useState<AdoptableAgent[]>([]);
  const [adoptPick, setAdoptPick] = useState("");
  const [adoptLoading, setAdoptLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void fetchPetDoc().then((remote) => {
        if (!cancelled && remote !== null) setDoc(remote);
      });
    };
    refresh();
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (
        ev.data &&
        typeof ev.data === "object" &&
        (ev.data as { type?: unknown }).type === "pet:state-updated"
      ) {
        refresh();
      }
    };
    const langObs = new MutationObserver(() => setLanguage(detectLanguage()));
    langObs.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      langObs.disconnect();
      window.removeEventListener("message", onMessage);
    };
  }, []);

  const pool = normalizeMultiPet(doc);
  const matchedPet =
    (selectedPetId ? pool.pets.find((p) => p.id === selectedPetId) : undefined) ??
    (scopedPetId
      ? pool.pets.find(
          (p) => p.id === scopedPetId || (initialAgentId && p.agentId === initialAgentId),
        )
      : undefined) ??
    (scopedPetId
      ? ({
          id: scopedPetId,
          ...(initialProjectId ? { projectId: initialProjectId } : {}),
          ...(initialAgentId ? { agentId: initialAgentId } : {}),
          visible: true,
          fullness: 80,
        } satisfies PetRecord)
      : pool.pets.find((p) => p.id === pool.activePetId) ?? pool.pets[0]!);

  const allPets = pool.pets.some((p) => p.id === matchedPet.id)
    ? pool.pets
    : [...pool.pets, matchedPet];

  const applyPatch = useCallback(
    async (
      petId: string,
      changes: {
        pet?: Record<string, unknown>;
        mood?: Record<string, unknown>;
        shared?: Record<string, unknown>;
        makeActive?: boolean;
      },
    ) => {
      const payload = buildMultiPetPatch(docRef.current, petId, changes);
      const next = await patchPetDoc(payload);
      if (next !== null) {
        setDoc(next);
        broadcastPetStateUpdated();
      }
      return next;
    },
    [],
  );

  const openAdoptPicker = async () => {
    setAdoptOpen((v) => !v);
    if (adoptOpen) return;
    setAdoptLoading(true);
    try {
      const projectId =
        initialProjectId ||
        matchedPet.projectId ||
        (await fetch(PROJECTS_API, { credentials: "same-origin" })
          .then((r) => (r.ok ? r.json() : {}))
          .then((b: { projects?: Array<{ projectId?: string; id?: string }> }) => {
            const first = b.projects?.[0];
            return first?.projectId || first?.id || "default_project";
          })
          .catch(() => "default_project"));
      const res = await fetch(`${PROJECTS_API}/${encodeURIComponent(projectId)}/agents`, {
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        agents?: Array<{ agentId?: string; name?: string; system?: boolean }>;
      };
      const usedIds = new Set(allPets.map((p) => p.id));
      const candidates = (body.agents ?? [])
        .filter(
          (a) =>
            typeof a.agentId === "string" &&
            a.agentId !== "" &&
            a.agentId !== "system_agent" &&
            !a.system &&
            !usedIds.has(petIdOf(projectId, a.agentId)),
        )
        .map((a) => ({
          projectId,
          agentId: a.agentId!,
          name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : a.agentId!,
        }));
      setAdoptCandidates(candidates);
      setAdoptPick(candidates[0]?.agentId ?? "");
    } finally {
      setAdoptLoading(false);
    }
  };

  const confirmAdopt = async () => {
    const picked = adoptCandidates.find((c) => c.agentId === adoptPick);
    if (!picked) return;
    const newId = petIdOf(picked.projectId, picked.agentId);
    const nextSlot = defaultSlotX(allPets.length, allPets.length + 1);
    await applyPatch(newId, {
      pet: {
        id: newId,
        projectId: picked.projectId,
        agentId: picked.agentId,
        name: picked.name,
        fullness: 80,
        visible: true,
        slotX: Math.round(nextSlot * 1000) / 1000,
      },
      makeActive: true,
    });
    setSelectedPetId(newId);
    setAdoptOpen(false);
  };

  const state = panelStateForPet(matchedPet, pool.shared, allPets.length, {
    resting: matchedPet.mood?.doing === "sleep",
    dialogOpen: false,
    menuAt: null,
    language,
  });
  const copy = PET_COPY[language] ?? PET_COPY.zh;
  const isZh = language === "zh";

  const body = (
    <>
      <PageHeader
        title={state.name}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void openAdoptPicker()}>
            {isZh ? "+ 养新宠物" : "+ Add pet"}
          </Button>
        }
      />

      {(allPets.length > 1 || adoptOpen) && (
        <Card padding="sm" className="space-y-2.5" data-pet-switcher>
          {allPets.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allPets.map((p) => {
                const active = p.id === matchedPet.id;
                const label = displayNameForPet(p, language);
                return (
                  <Button
                    key={p.id}
                    size="sm"
                    variant={active ? "primary" : "secondary"}
                    onClick={() => setSelectedPetId(p.id)}
                  >
                    {label}
                    {p.agentId ? ` · ${p.agentId}` : ""}
                    {p.visible === false ? (isZh ? " (已隐藏)" : " (hidden)") : ""}
                  </Button>
                );
              })}
              <Badge tone="neutral">
                {isZh ? `${allPets.length} 只` : `${allPets.length} pets`}
              </Badge>
            </div>
          )}
          {adoptOpen && (
            <div className="flex flex-wrap items-center gap-2 border-t border-line-muted pt-2">
              {adoptLoading ? (
                <span className="text-xs text-fg-muted">{isZh ? "加载 Agent 列表…" : "Loading agents…"}</span>
              ) : adoptCandidates.length === 0 ? (
                <span className="text-xs text-fg-muted">
                  {isZh
                    ? "当前 Project 的所有 Agent 都已经作为宠物领养了；新建一个 Agent 即可再养一只。"
                    : "All Agents in this Project are already adopted as pets. Create another Agent to adopt more."}
                </span>
              ) : (
                <>
                  <div className="w-56">
                    <Select
                      size="sm"
                      value={adoptPick}
                      aria-label={isZh ? "选择要领养的 Agent" : "Choose an Agent to adopt"}
                      onChange={(e) => setAdoptPick(e.target.value)}
                    >
                      {adoptCandidates.map((c) => (
                        <option key={c.agentId} value={c.agentId}>
                          {c.name !== c.agentId ? `${c.name} (${c.agentId})` : c.agentId}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => void confirmAdopt()}>
                    {isZh ? "确认领养" : "Adopt"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAdoptOpen(false)}>
                    {isZh ? "取消" : "Cancel"}
                  </Button>
                </>
              )}
            </div>
          )}
        </Card>
      )}

      <div data-pet-page className="space-y-4">
        <CheckInCard
          state={state}
          copy={copy}
          onCheckIn={() => {
            if (state.checkedInToday) return;
            const today = localDay(new Date());
            void applyPatch(matchedPet.id, {
              shared: {
                food: state.food + 1,
                checkin: { last: today, streak: state.streak + 1 },
              },
            });
          }}
        />
        <UsageCard open={true} copy={copy} weeks={embedded ? 36 : 52} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <StatusCard
            state={state}
            copy={copy}
            onFeed={() => {
              if (state.food < 1) return;
              void applyPatch(matchedPet.id, {
                pet: { fullness: Math.min(100, state.fullness + FULLNESS_PER_FEED) },
                mood: { doing: "eat" },
                shared: { food: state.food - 1 },
              });
            }}
          />
          <ShopCard
            state={state}
            copy={copy}
            onBuyFood={() => {
              if (state.coins < 1) return;
              void applyPatch(matchedPet.id, {
                shared: {
                  coins: Math.max(0, Math.round((state.coins - 1) * 100) / 100),
                  food: state.food + FOOD_PER_COIN,
                },
              });
            }}
          />
        </div>
        <HabitCard
          state={state}
          copy={copy}
          onAreaChange={(area) =>
            void applyPatch(matchedPet.id, { pet: { area: area === "shared" ? null : area } })
          }
          onTalkChange={(talk) =>
            void applyPatch(matchedPet.id, { pet: { talk: talk === "shared" ? null : talk } })
          }
          onSharedHabitChange={(patch) => void applyPatch(matchedPet.id, { shared: patch })}
          onVisibleChange={(visible) => void applyPatch(matchedPet.id, { pet: { visible } })}
        />
        <AppearanceCard
          state={state}
          open={true}
          onFigureChange={(figure) => {
            const nextName = resolveFigureName(petRecordAsChatDoc(matchedPet), figure, language);
            void applyPatch(matchedPet.id, {
              pet: { figure, name: nextName, chatSessionId: null, chatFigureKey: null },
              makeActive: true,
            });
          }}
        />
        <AgentCard
          state={state}
          open={true}
          onAgentChange={(projectId, agentId) =>
            void applyPatch(matchedPet.id, {
              pet: { projectId, agentId, chatSessionId: null, chatFigureKey: null },
              makeActive: true,
            })
          }
        />
        <DangerZoneCard
          state={state}
          open={true}
          onCleaned={(nextState) => {
            setDoc(nextState as StoredPetDoc);
            broadcastPetStateUpdated();
          }}
        />
      </div>
    </>
  );

  return <PageFrame contentClassName="space-y-4">{body}</PageFrame>;
}

/** Direct `/pet` route inside the app shell. */
export function PetPage() {
  return <PetDashboard embedded={false} />;
}

/** Frameless `/pet/embed` route loaded by each Agent's `pet` workbench in App Center. */
export function PetEmbedPage() {
  const qs =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const projectId = qs.get("projectId") || undefined;
  const agentId = qs.get("agentId") || undefined;
  return (
    <div className="min-h-dvh overflow-y-auto bg-canvas text-fg">
      <PetDashboard embedded={true} initialProjectId={projectId} initialAgentId={agentId} />
    </div>
  );
}
