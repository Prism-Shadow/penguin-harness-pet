/**
 * The pet's stage layer (`WebAppModule.layers`) and 3-Tab workbench dashboard
 * (`WebAppModule.pages`: `/pet` and `/pet/embed`), running directly inside the Web App's React
 * tree using `@prismshadow/penguin-ui`.
 *
 * Weak-bound multi-pet model: each raised pet is an independent entity (`pets[petId]`) with its
 * own appearance, name, fullness, desktop visibility/slot, chat session, and freely chosen chat
 * Agent (multiple pets may share one Agent), while coins, food pantry, daily check-in, model
 * library, and default habits are shared (`shared`).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  CloseButton,
  GlyphIcon,
  ICONS,
  Input,
  PageFrame,
  PageHeader,
  Pill,
  Segmented,
  Tabs,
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
import {
  listPetFigureDrivers,
  resolvePetFigureDriver,
  type CreatePetFigure,
  type PetFigureDrivers,
  type PetFigureInstance,
  type PetStage,
} from "./contract.js";
import {
  MODELS_API,
  PROJECTS_API,
  STATE_API,
  notifyPetStateUpdated,
  resolveDefaultProjectId,
} from "./model-client.js";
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
  HabitCard,
  PET_COPY,
  PetMenu,
  StatusCard,
  UsageCard,
} from "./panel.js";
import { PetCreatorForm } from "./pet-creator.js";
import {
  AppearanceCard,
  DangerZoneCard,
  PetIdentityCard,
  SharedHabitsCard,
} from "./settings-cards.js";
import type { PanelState, PetLanguage, PetMenuCallbacks } from "./types.js";
import { localDay } from "./usage.js";

const FULLNESS_PER_FEED = 20;
const HUNGER_STEP = 1;
const HUNGER_EVERY_MS = 180_000;
const POLL_MS = 3_000;
const TOKENS_PER_COIN = 1_000_000;
const FOOD_PER_COIN = 2;

type WorkbenchTabKey = "overview" | "settings" | "manage";

const TAB_COPY = {
  zh: {
    overview: "概览",
    settings: "设置",
    manage: "共享与数据",
    newPet: "新建宠物",
    pantryTitle: "签到与补给",
    hiddenMark: "已隐藏",
  },
  en: {
    overview: "Overview",
    settings: "Settings",
    manage: "Shared & Data",
    newPet: "New pet",
    pantryTitle: "Check-in & Shop",
    hiddenMark: "hidden",
  },
} as const;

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

function spaNavigate(url: string): void {
  if (typeof window === "undefined") return;
  try {
    window.history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  } catch {
    window.location.assign(url);
  }
}

async function openWorkbenchForPet(pet: PetRecord): Promise<void> {
  const petParam = encodeURIComponent(pet.id);
  const projectId = await resolveDefaultProjectId(pet.projectId);
  const candidates: string[] = [];
  if (pet.agentId) candidates.push(pet.agentId);
  try {
    const agentsRes = await fetch(`${PROJECTS_API}/${encodeURIComponent(projectId)}/agents`, {
      credentials: "same-origin",
    });
    if (agentsRes.ok) {
      const body = (await agentsRes.json()) as {
        agents?: Array<{ agentId?: string; system?: boolean }>;
      };
      for (const a of body.agents ?? []) {
        if (a.agentId && !a.system && a.agentId !== "system_agent" && !candidates.includes(a.agentId)) {
          candidates.push(a.agentId);
        }
      }
    }
  } catch {
    // fallback below
  }

  for (const agentId of candidates) {
    try {
      const wbRes = await fetch(
        `${PROJECTS_API}/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/workbenches`,
        { credentials: "same-origin" },
      );
      if (!wbRes.ok) continue;
      const body = (await wbRes.json()) as {
        workbenches?: Array<{ id?: string; enabled?: boolean }>;
      };
      const hasPetWb = (body.workbenches ?? []).some(
        (w) => w.id === "pet" && w.enabled !== false,
      );
      if (hasPetWb) {
        const appKey = encodeURIComponent(`${agentId}/pet`);
        const at = encodeURIComponent(`?petId=${pet.id}`);
        spaNavigate(`/apps?app=${appKey}&at=${at}`);
        return;
      }
    } catch {
      // try next candidate
    }
  }

  spaNavigate(`/pet?petId=${petParam}`);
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
    menuAt: { x: number; y: number } | null;
    language: PetLanguage;
  },
): PanelState {
  const today = localDay(new Date());
  const { checkedInToday, streak } = streakForDoc(shared.checkin, today);
  const habits = resolveEffectiveHabits(pet, shared);
  const doing =
    typeof pet.mood?.doing === "string" ? pet.mood.doing : ui.resting ? "sleep" : "idle";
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
 * speech bubble, quick-chat composer, and lightweight right-click menu.
 */
function PetActor({
  pet,
  shared,
  petCount,
  slotFraction,
  initialLoaded,
  drivers,
  remoteBubble,
  onClearRemoteBubble,
  onPatch,
}: {
  pet: PetRecord;
  shared: NormalizedShared;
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
      dialogOpen: chatOpen,
      state: resting ? "sleep" : (pet.mood?.doing ?? "idle"),
      dark: isDarkDocument(),
    });
  }, [effectiveHabits.area, pet.mood?.doing, resting, chatOpen, figureReady]);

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
      if (resting || chatOpen) return;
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
  }, [resting, chatOpen]);

  const handleFeed = useCallback(() => {
    const food = sharedRef.current.food;
    const fullness = typeof petRef.current.fullness === "number" ? petRef.current.fullness : 80;
    const lang = detectLanguage();
    if (food < 1) {
      say(lang === "zh" ? "口粮不足" : "Out of food");
      return;
    }
    const nextFullness = Math.min(100, fullness + FULLNESS_PER_FEED);
    figureRef.current?.cue?.("cheer");
    figureRef.current?.do?.("excited");
    say(lang === "zh" ? "饱食度 +20" : "+20 fullness");
    void onPatch(petRef.current.id, {
      pet: { fullness: nextFullness },
      mood: { doing: "eat" },
      shared: { food: food - 1 },
      makeActive: true,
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
      void onPatch(petRef.current.id, { mood: { doing: next ? "sleep" : "idle" } });
      return next;
    });
  }, [onPatch]);

  const panelState = panelStateForPet(pet, shared, petCount, {
    resting,
    menuAt,
    language,
  });

  const menuCallbacks: PetMenuCallbacks = {
    onFeed: handleFeed,
    onChat: handleChat,
    onToggleRest: handleToggleRest,
    onOpenWorkbench: () => void openWorkbenchForPet(petRef.current),
    onCloseMenu: () => setMenuAt(null),
  };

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
              style={{ color: "var(--ui-tone-danger-fg, #dc2626)", fontSize: "11px", lineHeight: 1.35 }}
              className="px-1"
            >
              {chatError}
            </p>
          )}
        </form>
      )}

      <PetMenu state={panelState} callbacks={menuCallbacks} />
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

  const [doc, setDoc] = useState<StoredPetDoc>({});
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

  // Initial load + periodic state poll & shared token mining
  useEffect(() => {
    let disposed = false;

    const syncOnce = async (isFirst: boolean) => {
      try {
        const remote = await fetchPetDoc();
        if (disposed || remote === null) return;
        let current = remote;
        const pool = normalizeMultiPet(current);

        // Only grant starter gift / mine coins once at least one pet exists.
        if (pool.pets.length > 0 && pool.activePetId !== null) {
          if (isFirst && !pool.shared.gift) {
            const gifted = await patchPetDoc(
              buildMultiPetPatch(current, pool.activePetId, {
                shared: { gift: true, food: pool.shared.food || STARTER_FOOD },
              }),
            );
            if (disposed) return;
            if (gifted !== null) current = gifted;
          }

          const curPool = normalizeMultiPet(current);
          const legacyBubble = current.mood?.bubble;
          if (
            curPool.activePetId !== null &&
            typeof legacyBubble === "string" &&
            legacyBubble.trim() !== ""
          ) {
            setRemoteBubbles((prev) => ({ ...prev, [curPool.activePetId!]: legacyBubble }));
            void patchPetDoc({ mood: { bubble: null } });
          }
          for (const p of curPool.pets) {
            const b = p.mood?.bubble;
            if (typeof b === "string" && b.trim() !== "") {
              setRemoteBubbles((prev) => ({ ...prev, [p.id]: b }));
              void patchPetDoc({ pets: { [p.id]: { mood: { bubble: null } } } });
            }
          }

          const totalTokens = await readTotalTokens();
          if (!disposed && totalTokens !== null) {
            const latestPool = normalizeMultiPet(current);
            if (latestPool.activePetId !== null && totalTokens > latestPool.shared.mined) {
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
      if (pool.pets.length === 0 || pool.activePetId === null) return;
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
        />
      ))}
    </div>
  );
}

/**
 * Shared 3-Tab workbench dashboard used by `/pet` (`PetPage`) and `/pet/embed` (`PetEmbedPage`).
 * Shows the full-page `PetCreatorForm` when 0 pets exist or when "+ New pet" is open, and the
 * tabbed multi-pet workspace (`Overview` / `Settings` / `Shared & Data`) once 1+ pets exist.
 */
function PetDashboard({
  embedded,
  initialProjectId,
  initialAgentId,
  initialPetId,
}: {
  embedded: boolean;
  initialProjectId?: string;
  initialAgentId?: string;
  initialPetId?: string;
}) {
  const [doc, setDoc] = useState<StoredPetDoc>({});
  const [loaded, setLoaded] = useState(false);
  const docRef = useRef<StoredPetDoc>(doc);
  docRef.current = doc;

  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [activeTab, setActiveTab] = useState<WorkbenchTabKey>("overview");
  const [createOpen, setCreateOpen] = useState(false);
  const [brokenThumbUrl, setBrokenThumbUrl] = useState<string | null>(null);

  const scopedPetId =
    initialPetId ||
    (initialProjectId || initialAgentId ? petIdOf(initialProjectId, initialAgentId) : null);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(scopedPetId);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void fetchPetDoc().then((remote) => {
        if (!cancelled) {
          if (remote !== null) setDoc(remote);
          setLoaded(true);
        }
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
        notifyPetStateUpdated();
      }
      return next;
    },
    [],
  );

  const pool = normalizeMultiPet(doc);
  const tabCopy = TAB_COPY[language] ?? TAB_COPY.zh;
  const copy = PET_COPY[language] ?? PET_COPY.zh;

  if (!loaded) {
    return <PageFrame contentClassName="space-y-4">{null}</PageFrame>;
  }

  // First-time onboarding (0 pets) or "+ New pet" full-page creator view.
  if (pool.pets.length === 0 || createOpen) {
    const isFirst = pool.pets.length === 0;
    const fallbackPet = pool.pets[0];
    return (
      <PageFrame contentClassName="space-y-4">
        <PetCreatorForm
          doc={doc}
          language={language}
          mode={isFirst ? "onboarding" : "new"}
          defaultProjectId={initialProjectId ?? fallbackPet?.projectId}
          defaultAgentId={initialAgentId ?? fallbackPet?.agentId}
          onCancel={isFirst ? undefined : () => setCreateOpen(false)}
          onCreated={(petId, nextDoc) => {
            setDoc(nextDoc);
            setSelectedPetId(petId);
            setCreateOpen(false);
            setActiveTab("overview");
          }}
        />
      </PageFrame>
    );
  }

  const matchedPet =
    (selectedPetId ? pool.pets.find((p) => p.id === selectedPetId) : undefined) ??
    (initialPetId ? pool.pets.find((p) => p.id === initialPetId) : undefined) ??
    (initialAgentId ? pool.pets.find((p) => p.agentId === initialAgentId) : undefined) ??
    (pool.activePetId ? pool.pets.find((p) => p.id === pool.activePetId) : undefined) ??
    pool.pets[0]!;

  const state = panelStateForPet(matchedPet, pool.shared, pool.pets.length, {
    resting: matchedPet.mood?.doing === "sleep",
    menuAt: null,
    language,
  });
  const moodText = copy.moods[state.doing] ?? state.doing;
  const headerThumbUrl =
    typeof matchedPet.figure?.modelId === "string" && matchedPet.figure.modelId.trim() !== ""
      ? `${MODELS_API}/preview?model=${encodeURIComponent(matchedPet.figure.modelId)}`
      : null;

  return (
    <PageFrame contentClassName="space-y-6">
      <PageHeader
        media={
          headerThumbUrl && brokenThumbUrl !== headerThumbUrl ? (
            <div
              className="flex items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-inset p-1"
              style={{ width: "40px", height: "40px" }}
            >
              <img
                src={headerThumbUrl}
                alt={state.name}
                onError={() => setBrokenThumbUrl(headerThumbUrl)}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
          ) : undefined
        }
        title={
          <span className="flex items-center gap-2">
            <span>{state.name}</span>
            <Pill tone={state.resting ? "neutral" : "info"}>{moodText}</Pill>
          </span>
        }
        actions={
          <Button
            variant="secondary"
            size="sm"
            leading={<GlyphIcon d={ICONS.plus} size={13} />}
            data-pet-new-btn
            onClick={() => setCreateOpen(true)}
          >
            {tabCopy.newPet}
          </Button>
        }
      />

      {pool.pets.length > 1 && (
        <div data-pet-roster>
          {pool.pets.length <= 5 ? (
            <Segmented
              cols={pool.pets.length as 2 | 3 | 4 | 5}
              value={matchedPet.id}
              onChange={(id) => setSelectedPetId(id)}
              options={pool.pets.map((p) => {
                const label = displayNameForPet(p, language);
                const suffix = [
                  p.agentId || null,
                  p.visible === false ? tabCopy.hiddenMark : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return {
                  value: p.id,
                  label: suffix ? `${label} · ${suffix}` : label,
                  shortLabel: label,
                };
              })}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {pool.pets.map((p) => {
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
                    {p.visible === false ? ` (${tabCopy.hiddenMark})` : ""}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Tabs<WorkbenchTabKey>
        items={[
          { key: "overview", label: tabCopy.overview },
          { key: "settings", label: tabCopy.settings },
          { key: "manage", label: tabCopy.manage },
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === "overview" && (
        <div data-pet-tab="overview" className="space-y-4">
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
          <UsageCard open={true} copy={copy} weeks={embedded ? 36 : 52} />
        </div>
      )}

      {activeTab === "settings" && (
        <div data-pet-tab="settings" className="space-y-6">
          <PetIdentityCard
            state={state}
            open={true}
            onRename={(nextName) => {
              const key = figureNameKey(matchedPet.figure);
              void applyPatch(matchedPet.id, {
                pet: {
                  name: nextName,
                  figureNames: { ...(matchedPet.figureNames ?? {}), [key]: nextName },
                },
                makeActive: true,
              });
            }}
            onAgentChange={(projectId, agentId) =>
              void applyPatch(matchedPet.id, {
                pet: { projectId, agentId, chatSessionId: null, chatFigureKey: null },
                makeActive: true,
              })
            }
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
          />
        </div>
      )}

      {activeTab === "manage" && (
        <div data-pet-tab="manage" className="space-y-6">
          <SharedHabitsCard
            state={state}
            onSharedHabitChange={(patch) => void applyPatch(matchedPet.id, { shared: patch })}
          />
          <DangerZoneCard
            state={state}
            open={true}
            onCleaned={(nextState) => {
              const nextDoc = nextState as StoredPetDoc;
              setDoc(nextDoc);
              const nextPool = normalizeMultiPet(nextDoc);
              setSelectedPetId(nextPool.activePetId);
              notifyPetStateUpdated();
            }}
          />
        </div>
      )}
    </PageFrame>
  );
}

/** Direct `/pet` route inside the app shell. */
export function PetPage() {
  const qs =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams();
  const petId = qs.get("petId") || undefined;
  return <PetDashboard embedded={false} initialPetId={petId} />;
}

/** Frameless `/pet/embed` route loaded by each Agent's `pet` workbench in App Center. */
export function PetEmbedPage() {
  // This page already loads the SPA's `@prismshadow/penguin-ui` Tailwind v4 stylesheet.
  // Prevent the parent workbench frame from injecting unlayered `/workbench-ui.css`, whose
  // unlayered `button` / `input` rules would out-rank `@layer utilities` and `@layer ui-theme`.
  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-penguin-ui", "");
    const stripLegacyWorkbenchCss = () => {
      for (const link of Array.from(document.head.querySelectorAll('link[rel="stylesheet"]'))) {
        const href = link.getAttribute("href") ?? "";
        if (href === "/workbench-ui.css" || href.endsWith("/workbench-ui.css")) {
          link.remove();
        } else if (href.includes("/assets/")) {
          link.setAttribute("data-penguin-ui", "");
        }
      }
    };
    stripLegacyWorkbenchCss();
    const obs = new MutationObserver(stripLegacyWorkbenchCss);
    obs.observe(document.head, { childList: true });
    return () => obs.disconnect();
  }, []);

  const qs =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams();
  const projectId = qs.get("projectId") || undefined;
  const agentId = qs.get("agentId") || undefined;
  const petId = qs.get("petId") || undefined;
  return (
    <div className="min-h-dvh overflow-y-auto bg-canvas text-fg">
      <PetDashboard
        embedded={true}
        initialProjectId={projectId}
        initialAgentId={agentId}
        initialPetId={petId}
      />
    </div>
  );
}
