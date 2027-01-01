/**
 * The pet's persistent desktop stage layer (`WebAppModule.layers`), running directly inside the
 * Web App's React tree using `@prismshadow/penguin-ui`.
 *
 * Weak-bound multi-pet model: each raised pet is an independent entity (`pets[petId]`) with its
 * own appearance, name, fullness, desktop visibility/slot, chat session, and freely chosen chat
 * Agent (multiple pets may share one Agent), while coins, food pantry, daily check-in, model
 * library, and default habits are shared (`shared`).
 */
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Button, CloseButton, Input, menuPanelClass, toastError } from "@prismshadow/penguin-ui";
import { askPetAgent, figureIdentityKey, formatPetChatError } from "./agent-chat.js";
import {
  listPetFigureDrivers,
  resolvePetFigureDriver,
  type CreatePetFigure,
  type PetFigureDrivers,
  type PetFigureInstance,
  type PetStage,
} from "./contract.js";
import {
  PROJECTS_API,
  fetchPetDoc,
  notifyPetStateUpdated,
  patchPetDoc,
  subscribePetStateUpdated,
} from "./model-client.js";
import {
  FULLNESS_PER_FEED,
  STARTER_FOOD,
  buildMultiPetPatch,
  defaultSlotX,
  detectLanguage,
  normalizeMultiPet,
  panelStateForPet,
  petRecordAsChatDoc,
  resolveEffectiveHabits,
  type NormalizedShared,
  type PetRecord,
  type StoredPetDoc,
} from "./multi-pet.js";
import { PenguinPreview } from "./penguin-preview.js";
import { penguinFigure } from "./penguin-figure.js";
import { onPetChat, requestPetChat } from "./pet-actions.js";
import { usePetSize } from "./pet-size-control.js";
import { StageCare, type CareAction, type PendingCare } from "./stage-care.js";
import { chatBubble, emptyChat, stageChat } from "./stage-chat.js";
import { StageClock } from "./stage-clock.js";
import { scaleFigure } from "./stage-geometry.js";
import { createSurfacePainter } from "./stage-surfaces.js";
import { PET_COPY, PetMenu } from "./panel.js";
import type { PanelState, PetLanguage, PetMenuCallbacks } from "./types.js";
import { localDay } from "./usage.js";
import { usePetDay } from "./use-pet-day.js";
import { usePetDrag } from "./use-pet-drag.js";

const HUNGER_STEP = 1;
const HUNGER_EVERY_MS = 180_000;
const POLL_MS = 3_000;
const TOKEN_MINE_MS = 60_000;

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

function openWorkbenchForPet(pet: PetRecord): void {
  spaNavigate(`/pet?petId=${encodeURIComponent(pet.id)}`);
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
  if (explicit === "builtin") {
    return {
      driverId: explicit,
      figureConfig: figureBlock,
      createFigure: async (stage) => {
        const body = stage.root.parentElement?.querySelector<HTMLElement>("[data-pet-penguin]");
        if (!body) throw new Error("Pet artwork is missing");
        return penguinFigure(stage, body);
      },
    };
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
  clock,
  pet,
  shared,
  petCount,
  slotFraction,
  initialLoaded,
  drivers,
  remoteBubble,
  onClearRemoteBubble,
  pendingCare,
  onCare,
  onPatch,
}: {
  clock: StageClock;
  pet: PetRecord;
  shared: NormalizedShared;
  petCount: number;
  slotFraction: number;
  initialLoaded: boolean;
  drivers?: PetFigureDrivers;
  remoteBubble: string | null;
  onClearRemoteBubble(): void;
  pendingCare: PendingCare;
  onCare(state: PanelState, action: CareAction): Promise<string | null>;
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
  const [surfaces] = useState(createSurfacePainter);
  // Adding a neighbor changes the suggested slot, not the identity of a mounted figure.
  const spawnSlot = useRef(slotFraction);
  spawnSlot.current = slotFraction;
  const { size } = usePetSize(pet.id);
  const scaleRef = useRef(size / 100);
  scaleRef.current = size / 100;
  const stageRootRef = useRef<HTMLDivElement>(null);
  const hitBoxRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const chatBoxRef = useRef<HTMLFormElement>(null);
  const figureRef = useRef<PetFigureInstance | null>(null);

  const petRef = useRef<PetRecord>(pet);
  petRef.current = pet;

  const [resting, setResting] = useState(pet.mood?.doing === "sleep");
  useEffect(() => {
    setResting(pet.mood?.doing === "sleep");
  }, [pet.mood?.doing]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chat, dispatchChat] = useReducer(stageChat, emptyChat);
  const { draft: chatDraft, error: chatError } = chat;
  const chatBusy = chat.pending !== null;
  const replyText = chatBubble(chat);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [speech, setSpeech] = useState<string | null>(null);
  const bubbleText = replyText ?? speech;
  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [figureReady, setFigureReady] = useState(false);

  const unmountedRef = useRef(false);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  // Bridge the interval between task acceptance and the session PATCH reaching React.
  const localSession = useRef<{ chatSessionId: string; chatFigureKey: string } | null>(null);
  const identity = figureIdentityKey(petRecordAsChatDoc(pet));
  useLayoutEffect(() => {
    localSession.current = null;
  }, [pet.chatSessionId, pet.chatFigureKey]);

  useLayoutEffect(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    localSession.current = null;
    dispatchChat({ type: "reset" });
  }, [pet.projectId, pet.agentId, identity]);

  useEffect(() => {
    if (chatOpen || chatBusy || !chat.reply || !figureReady) return;
    const timer = setTimeout(() => dispatchChat({ type: "expire" }), 7_000);
    return () => clearTimeout(timer);
  }, [chatOpen, chatBusy, chat.reply, figureReady]);

  const { handlers: dragHandlers, isActive: hasPointer } = usePetDrag({
    figureRef,
    onDrop: (slotX) => void onPatch(pet.id, { pet: { slotX } }),
    onDoubleClick: () => void handleCare("feed"),
  });

  const say = useCallback((text: string) => {
    if (unmountedRef.current) return;
    if (bubbleTimerRef.current !== null) clearTimeout(bubbleTimerRef.current);
    setSpeech(text);
    figureRef.current?.talk?.();
    bubbleTimerRef.current = setTimeout(() => {
      setSpeech(null);
      bubbleTimerRef.current = null;
    }, 5_000);
  }, []);

  useEffect(() => {
    if (!replyText && figureReady && remoteBubble && remoteBubble.trim() !== "") {
      say(remoteBubble);
      onClearRemoteBubble();
    }
  }, [remoteBubble, say, onClearRemoteBubble, replyText, figureReady]);

  const sendToAgent = useCallback(
    async (userMessage: string) => {
      if (chatAbortRef.current || unmountedRef.current) return;
      const lang = detectLanguage();
      const pet = petRef.current;
      const doc = petRecordAsChatDoc({ ...pet, ...localSession.current });
      const ac = new AbortController();
      chatAbortRef.current = ac;
      const current = () => !ac.signal.aborted && chatAbortRef.current === ac;
      setLanguage(lang);
      dispatchChat({ type: "start", fromComposer: true });
      setSpeech(null);
      try {
        const result = await askPetAgent({
          doc,
          userMessage,
          lang,
          signal: ac.signal,
          onDelta: (text) => {
            if (current()) dispatchChat({ type: "delta", text });
          },
          onSessionReady: (sessionId, figureKey) => {
            if (!current()) return;
            const session = { chatSessionId: sessionId, chatFigureKey: figureKey };
            localSession.current = session;
            void onPatch(pet.id, { pet: session, makeActive: true });
          },
        });
        if (!current()) return;
        dispatchChat({ type: "success", text: result.text });
      } catch (err) {
        if (current()) {
          const text = formatPetChatError(err, lang);
          dispatchChat({ type: "failure", text });
          toastError(text);
        }
        return;
      } finally {
        if (chatAbortRef.current === ac) chatAbortRef.current = null;
      }
      figureRef.current?.cue?.("bounce");
    },
    [onPatch],
  );

  useEffect(() => {
    if (replyText && figureReady) figureRef.current?.talk?.();
  }, [replyText, figureReady]);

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
    let unregister: (() => void) | undefined;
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
        : spawnSlot.current;

    const stage: PetStage = {
      root: mountEl,
      bounds,
      displayScale: () => scaleRef.current,
      start: { x: Math.round(b0.W * startFrac), y: b0.floorY },
      emit(kind: string, detail?: unknown) {
        if (cancelled || unmountedRef.current) return;
        if (kind === "touch") {
          if (hasPointer()) return;
          const touchKind =
            detail && typeof detail === "object" && "kind" in detail ? detail.kind : undefined;
          if (touchKind !== undefined && touchKind !== "poke" && touchKind !== "pet") return;
          if (resolved.driverId !== "builtin") figureRef.current?.cue?.("bounce");
          requestPetChat(pet.id);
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
        const display: PetFigureInstance = scaleFigure(
          instance,
          stageRoot,
          () => scaleRef.current,
          () => clock.wake(display),
        );
        if (resolved.driverId === "builtin") display.step(0);
        unregister = clock.add(display, () => {
          surfaces.paint(
            display.layout(),
            hitBoxRef.current,
            chatBoxRef.current,
            bubbleRef.current,
          );
        });
        figureRef.current = display;
        (stageRoot as unknown as { __petFigure?: PetFigureInstance | null }).__petFigure = display;
        setFigureReady(true);
      })
      .catch((err) => {
        console.error("[pet] figure driver failed:", resolved.driverId, err);
        mountEl.remove();
        if (!cancelled && !unmountedRef.current) setFigureReady(false);
      });

    return () => {
      cancelled = true;
      unregister?.();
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
  }, [initialLoaded, driverConfigKey, drivers, say, clock, surfaces, hasPointer]);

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
    if (chatOpen || menuAt) fig.stopWalk?.();
    fig.set?.({
      roam: effectiveHabits.area === "spot" || resting || chatOpen || menuAt ? "off" : "free",
      dialogOpen: chatOpen,
      state: resting ? "sleep" : (pet.mood?.doing ?? "idle"),
      dark: isDarkDocument(),
    });
  }, [effectiveHabits.area, pet.mood?.doing, resting, chatOpen, figureReady, menuAt]);

  useEffect(() => {
    if (!figureReady || resting || chatOpen || menuAt || effectiveHabits.area === "spot") return;
    // Desynchronize walk starts for pets mounted together.
    const period = 8000 + Math.random() * 4000;
    const id = setInterval(() => {
      if (document.hidden || hasPointer()) return;
      const fig = figureRef.current;
      if (!fig) return;
      if (Math.random() < 0.35) {
        const W = window.innerWidth || 800;
        const margin = 90;
        const targetX = margin + Math.random() * Math.max(80, W - margin * 2);
        fig.walk?.(targetX, false);
      }
    }, period);
    return () => clearInterval(id);
  }, [figureReady, effectiveHabits.area, resting, chatOpen, menuAt, hasPointer]);

  const handleChat = useCallback(() => {
    setLanguage(detectLanguage());
    setChatOpen(true);
  }, []);

  useEffect(() => {
    if (!figureReady) return;
    return onPetChat(
      pet.id,
      () => {
        handleChat();
        chatBoxRef.current?.querySelector("input")?.focus({ preventScroll: true });
      },
      () => setChatOpen(false),
    );
  }, [pet.id, figureReady, handleChat]);

  const restingRef = useRef(resting);
  restingRef.current = resting;
  const handleToggleRest = useCallback(() => {
    const next = !restingRef.current;
    setResting(next);
    figureRef.current?.stopWalk?.();
    figureRef.current?.do?.(next ? "sleep" : "stand");
    void onPatch(petRef.current.id, { mood: { doing: next ? "sleep" : "idle" } });
  }, [onPatch]);

  const panelState = panelStateForPet(pet, shared, petCount, {
    resting,
    menuAt,
    language,
  });

  async function handleCare(action: CareAction) {
    if (pendingCare) return;
    const copy = PET_COPY[language];
    if (action === "feed") {
      if (panelState.fullness >= 100) return say(copy.feedFull);
      if (panelState.food < 1) return say(copy.feedEmpty);
    } else if (panelState.checkedInToday) {
      return;
    }

    // Disabling the pressed button would otherwise strand keyboard focus outside the form.
    const form = chatBoxRef.current;
    if (form?.contains(document.activeElement)) {
      form.querySelector("input")?.focus({ preventScroll: true });
    }
    const message = await onCare(panelState, action);
    if (!message || unmountedRef.current) return;
    figureRef.current?.cue?.("cheer");
    if (action === "feed") figureRef.current?.do?.("excited");
    say(message);
  }

  const menuCallbacks: PetMenuCallbacks = {
    onFeed: () => void handleCare("feed"),
    onChat: () => requestPetChat(pet.id),
    onToggleRest: handleToggleRest,
    onOpenWorkbench: () => void openWorkbenchForPet(petRef.current),
    onCloseMenu: () => setMenuAt(null),
  };

  const hasBubble = !!bubbleText;
  useLayoutEffect(() => {
    const figure = figureRef.current;
    if (!figureReady || !figure) return;
    const chat = chatBoxRef.current;
    const reply = bubbleRef.current;
    const update = () => {
      surfaces.invalidate();
      surfaces.paint(figure.layout(), hitBoxRef.current, chat, reply);
    };
    update();
    if (!chat && !reply) return;
    const observer = new ResizeObserver(update);
    if (chat) observer.observe(chat);
    if (reply) observer.observe(reply);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      surfaces.invalidate();
      observer.disconnect();
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [figureReady, chatOpen, hasBubble, size, surfaces]);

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
      >
        {resolvedDriver?.driverId === "builtin" && (
          <div
            data-pet-penguin
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              visibility: figureReady ? "visible" : "hidden",
              width: 128,
              height: 128,
            }}
          >
            <PenguinPreview size={128} />
          </div>
        )}
      </div>

      {figureReady && bubbleText && (
        <div
          ref={bubbleRef}
          data-pet-bubble
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            overflowY: "auto",
            overflowWrap: "anywhere",
            pointerEvents: chatOpen ? "auto" : "none",
            userSelect: "text",
            zIndex: 40,
            opacity: 0,
            inlineSize: "fit-content",
            maxInlineSize: "min(320px, calc(100vw - 20px))",
          }}
          className="pointer-events-none absolute z-40 max-w-[230px] rounded-md border border-line bg-overlay px-2.5 py-1.5 text-xs whitespace-pre-wrap text-fg shadow-lg"
        >
          {bubbleText}
        </div>
      )}

      <div
        ref={hitBoxRef}
        data-pet-hit
        title={panelState.name}
        role="button"
        tabIndex={figureReady ? 0 : -1}
        aria-label={
          language === "zh" ? "与" + panelState.name + "对话" : "Chat with " + panelState.name
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            requestPetChat(pet.id);
          }
        }}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          visibility: "hidden",
          width: "120px",
          height: "140px",
          pointerEvents: figureReady ? "auto" : "none",
          zIndex: 30,
          cursor: "grab",
          touchAction: "none",
          borderRadius: "9999px",
        }}
        className={
          figureReady
            ? "pointer-events-auto absolute z-30 cursor-grab rounded-full touch-none active:cursor-grabbing"
            : "pointer-events-none absolute z-30 rounded-full"
        }
        {...dragHandlers}
        onContextMenu={(e) => {
          e.preventDefault();
          setLanguage(detectLanguage());
          const rect = e.currentTarget.getBoundingClientRect();
          setMenuAt({ x: rect.left + rect.width / 2, y: rect.top });
        }}
      />

      {figureReady && chatOpen && (
        <form
          ref={chatBoxRef}
          data-pet-chat-box
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "320px",
            overflowY: "auto",
            userSelect: "text",
            pointerEvents: "auto",
            zIndex: 45,
            opacity: 0,
          }}
          className={`${menuPanelClass} pointer-events-auto absolute flex flex-col gap-1.5 p-2`}
          onSubmit={(e) => {
            e.preventDefault();
            const text = chatDraft.trim();
            if (!text || chatBusy || chatAbortRef.current) return;
            e.currentTarget.querySelector("input")?.focus({ preventScroll: true });
            void sendToAgent(text);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.stopPropagation();
              e.preventDefault();
              setChatOpen(false);
              dispatchChat({ type: "dismissError" });
            }
          }}
        >
          <StageCare
            state={panelState}
            pending={pendingCare}
            onFeed={() => void handleCare("feed")}
            onCheckIn={() => void handleCare("checkin")}
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <Input
                autoFocus
                type="text"
                size="sm"
                value={chatDraft}
                aria-label={language === "zh" ? "消息" : "Message"}
                onChange={(e) => dispatchChat({ type: "edit", text: e.target.value })}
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
                dispatchChat({ type: "dismissError" });
              }}
            />
          </div>
          {chatError && (
            <p
              role="alert"
              data-pet-chat-error
              style={{ overflowWrap: "anywhere", maxHeight: 54, overflowY: "auto" }}
              className="px-1 text-xs text-tone-danger-fg"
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
  return <PetStageLayerInner drivers={drivers} />;
}

function PetStageLayerInner({ drivers }: { drivers?: PetFigureDrivers }) {
  usePetDay();
  const [clock] = useState(() => new StageClock());
  const [doc, setDoc] = useState<StoredPetDoc>({});
  const docRef = useRef<StoredPetDoc>(doc);
  docRef.current = doc;
  // Bumped only by local writes so an in-flight read started before a write cannot roll it back,
  // while overlapping 3s polls simply skip rather than canceling a slow initial/in-flight sync.
  const writeEpochRef = useRef(0);
  const lastWriteId = useRef<string | null>(null);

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
      const epoch = ++writeEpochRef.current;
      const payload = buildMultiPetPatch(petId, changes);
      const next = await patchPetDoc(payload);
      if (next !== null) {
        // A late session save must not replace a newer pet or binding snapshot.
        if (epoch === writeEpochRef.current) {
          writeEpochRef.current += 1;
          setDoc(next);
          lastWriteId.current = notifyPetStateUpdated({ catalogChanged: false });
        } else {
          // Let our own subscription fetch the merged state as well.
          notifyPetStateUpdated({ catalogChanged: false });
        }
      }
      return next;
    },
    [],
  );

  // The pantry is shared. Switching pets or using a second gesture must not bypass the lock.
  const careInFlight = useRef(false);
  const [pendingCare, setPendingCare] = useState<PendingCare>(null);

  async function applyCare(state: PanelState, action: CareAction) {
    if (careInFlight.current) return null;
    careInFlight.current = true;
    const { petId, language } = state;
    setPendingCare({ action, petId });
    try {
      const day = localDay(new Date());
      const shared = action === "feed" ? { feedPetId: petId } : { checkInDay: day };
      const next = await applyPetPatch(petId, { shared });
      if (!next) {
        // A lost response may still have consumed food. Read back instead of replaying the PATCH.
        notifyPetStateUpdated({ catalogChanged: false });
        toastError(
          language === "zh"
            ? "未能确认操作结果，正在刷新宠物状态。"
            : "Couldn’t confirm the update. Refreshing pet status…",
        );
        return null;
      }
      if (action === "feed") {
        const fullness = next.pets?.[petId]?.fullness;
        if (typeof fullness === "number" && fullness > state.fullness) {
          const gain = Math.min(FULLNESS_PER_FEED, fullness - state.fullness);
          return language === "zh" ? `饱食度 +${gain}` : `+${gain} fullness`;
        }
        toastError(
          language === "zh"
            ? "喂食未生效，请检查口粮和饱食度。"
            : "Couldn’t feed. Check food and fullness.",
        );
      } else {
        if (next.shared?.checkin?.last === day) return PET_COPY[language].checkedInBtn;
        toastError(language === "zh" ? "签到未成功，请重试。" : "Couldn’t check in. Try again.");
      }
      return null;
    } finally {
      careInFlight.current = false;
      setPendingCare(null);
    }
  }

  // Initial load + non-overlapping periodic state poll (decoupled from token mining).
  useEffect(() => {
    let disposed = false;
    let pollInFlight = false;
    let resyncRequested = false;

    const syncOnce = async (isFirst: boolean) => {
      if (!isFirst && typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      if (pollInFlight) {
        resyncRequested = true;
        return;
      }
      pollInFlight = true;
      const startWriteEpoch = writeEpochRef.current;
      try {
        const remote = await fetchPetDoc();
        if (disposed || remote === null || startWriteEpoch !== writeEpochRef.current) return;
        let current = remote;
        const pool = normalizeMultiPet(current);

        // Always prune queued bubbles for hidden/deleted pets (including when 0 pets remain).
        const visibleIds = new Set(pool.pets.filter((p) => p.visible !== false).map((p) => p.id));
        setRemoteBubbles((prev) => {
          let changed = false;
          const next: Record<string, string> = {};
          for (const [id, text] of Object.entries(prev)) {
            if (visibleIds.has(id)) next[id] = text;
            else changed = true;
          }
          return changed ? next : prev;
        });

        // Only grant starter gift / process remote bubbles once at least one pet exists.
        if (pool.pets.length > 0 && pool.activePetId !== null) {
          if (isFirst && !pool.shared.gift) {
            const gifted = await patchPetDoc(
              buildMultiPetPatch(pool.activePetId, {
                shared: { gift: true, food: pool.shared.food || STARTER_FOOD },
              }),
            );
            if (disposed || startWriteEpoch !== writeEpochRef.current) return;
            if (gifted !== null) {
              current = gifted;
              lastWriteId.current = notifyPetStateUpdated({ catalogChanged: false });
            }
          }

          const curPool = normalizeMultiPet(current);
          for (const p of curPool.pets) {
            if (!visibleIds.has(p.id)) continue;
            const b = p.mood?.bubble;
            if (typeof b === "string" && b.trim() !== "") {
              setRemoteBubbles((prev) => ({ ...prev, [p.id]: b }));
              void patchPetDoc({ pets: { [p.id]: { mood: { bubble: null } } } });
            }
          }
        }

        if (
          !disposed &&
          startWriteEpoch === writeEpochRef.current &&
          JSON.stringify(current) !== JSON.stringify(docRef.current)
        )
          setDoc(current);
      } finally {
        pollInFlight = false;
        if (isFirst && !disposed) setInitialLoaded(true);
        if (resyncRequested && !disposed) {
          resyncRequested = false;
          void syncOnce(false);
        }
      }
    };

    void syncOnce(true);
    const unsubscribe = subscribePetStateUpdated(({ id }) => {
      if (id !== lastWriteId.current) void syncOnce(false);
    });
    const resume = () => {
      if (!document.hidden) void syncOnce(false);
    };
    document.addEventListener("visibilitychange", resume);
    const pollId = setInterval(() => void syncOnce(false), POLL_MS);
    return () => {
      disposed = true;
      unsubscribe();
      document.removeEventListener("visibilitychange", resume);
      clearInterval(pollId);
    };
  }, []);

  // Independent throttled token mining: sends the total token waterline to the server, which
  // adds earned delta coins atomically against the latest stored balance (never overwriting spends).
  useEffect(() => {
    let disposed = false;
    let mining = false;

    const mineOnce = async () => {
      if (mining || (typeof document !== "undefined" && document.visibilityState === "hidden")) {
        return;
      }
      const pool = normalizeMultiPet(docRef.current);
      if (pool.pets.length === 0) return;
      mining = true;
      try {
        const totalTokens = await readTotalTokens();
        if (disposed || totalTokens === null) return;
        const latestPool = normalizeMultiPet(docRef.current);
        if (latestPool.pets.length === 0 || totalTokens <= latestPool.shared.mined) return;
        const updated = await patchPetDoc({ shared: { mineTokens: totalTokens } });
        if (!disposed && updated !== null) {
          writeEpochRef.current += 1;
          setDoc(updated);
          lastWriteId.current = notifyPetStateUpdated({ catalogChanged: false });
        }
      } finally {
        mining = false;
      }
    };

    if (initialLoaded) void mineOnce();
    const id = setInterval(() => void mineOnce(), TOKEN_MINE_MS);
    return () => {
      disposed = true;
      clearInterval(id);
    };
  }, [initialLoaded]);

  // Hunger decay across all raised pets (applied server-side to existing pets only).
  useEffect(() => {
    let disposed = false;
    const id = setInterval(() => {
      if (normalizeMultiPet(docRef.current).pets.length === 0) return;
      const startEpoch = writeEpochRef.current;
      void patchPetDoc({ decayFullness: HUNGER_STEP }).then((next) => {
        if (!disposed && next !== null && startEpoch === writeEpochRef.current) {
          setDoc(next);
          lastWriteId.current = notifyPetStateUpdated({ catalogChanged: false });
        }
      });
    }, HUNGER_EVERY_MS);
    return () => {
      disposed = true;
      clearInterval(id);
    };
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
          clock={clock}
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
          pendingCare={pendingCare}
          onCare={applyCare}
          onPatch={applyPetPatch}
        />
      ))}
    </div>
  );
}
