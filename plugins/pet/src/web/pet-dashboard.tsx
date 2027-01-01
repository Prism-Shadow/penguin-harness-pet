/**
 * The Pet workbench dashboard (`PetPage` for `/pet` and `PetEmbedPage` for `/pet/embed`),
 * separated cleanly from the desktop stage overlay (`stage-layer.tsx`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  GlyphIcon,
  ICONS,
  Notice,
  PageFrame,
  Tabs,
  Text,
  toastError,
  toastSuccess,
} from "@prismshadow/penguin-ui";
import { figureNameKey, resolveFigureName } from "./agent-chat.js";
import {
  fetchPetDoc,
  notifyPetStateUpdated,
  patchPetDoc,
  subscribePetStateUpdated,
} from "./model-client.js";
import {
  buildMultiPetPatch,
  detectLanguage,
  normalizeMultiPet,
  panelStateForPet,
  petRecordAsChatDoc,
  type StoredPetDoc,
} from "./multi-pet.js";
import { StatusCard, type CareAction } from "./growth-card.js";
import { usePetDay } from "./use-pet-day.js";
import { HabitCard, PET_COPY, UsageCard } from "./panel.js";
import { PetAvatar, PetRoster, rosterStyles } from "./pet-roster.js";
import { requestPetChat } from "./pet-actions.js";
import { PetCreatorForm } from "./pet-creator.js";
import { PetSizeControl } from "./pet-size-control.js";
import {
  AppearanceCard,
  DangerZoneCard,
  PetIdentityCard,
  SharedHabitsCard,
} from "./settings-cards.js";
import type { PanelState, PetLanguage } from "./types.js";
import { petGrowth } from "./growth.js";
import { localDay } from "./usage.js";

type PendingAction = CareAction | "visibility" | "rest" | "settings";
type WorkbenchTabKey = "overview" | "usage" | "settings" | "manage";

const TAB_COPY = {
  zh: {
    overview: "概览",
    levelUp: (n: number) => `宠物升至 ${n} 级！`,
    usage: "用量",
    settings: "设置",
    manage: "共享与数据",
    hiddenMark: "已从桌面隐藏",
    shown: "桌面显示中",
    choose: "选择形象",
    noFigure: "尚未选择形象",
    show: "显示宠物",
    chat: "对话",
    chatUnavailable: "暂时无法对话。请在应用内打开宠物工作台后重试。",
    hide: "隐藏宠物",
    gestures: "拖动宠物移位，右键打开菜单。",
    loading: "正在加载宠物…",
    loadError: "无法加载宠物，请重试。",
    stale: "无法刷新宠物信息。请先重新加载，再进行修改。",
    saveError: "保存失败，请重试。",
    retry: "重新加载",
  },
  en: {
    overview: "Overview",
    levelUp: (n: number) => `Your pets reached level ${n}!`,
    usage: "Usage",
    settings: "Settings",
    manage: "Shared & Data",
    hiddenMark: "Hidden from desktop",
    shown: "On desktop",
    choose: "Choose appearance",
    noFigure: "No appearance",
    show: "Show pet",
    chat: "Chat",
    chatUnavailable: "Chat is unavailable. Try again in the app with your pet on the desktop.",
    hide: "Hide pet",
    gestures: "Drag to move. Right-click for more.",
    loading: "Loading pets…",
    loadError: "Couldn’t load pets. Try again.",
    stale: "Couldn’t refresh pet data. Reload before making changes.",
    saveError: "Couldn’t save changes. Try again.",
    retry: "Reload",
  },
} as const;

function DesktopActions({
  state,
  disabled,
  pending,
  canChat,
  onVisibleChange,
  onToggleRest,
  needsFigure,
  onChoose,
}: {
  state: PanelState;
  disabled: boolean;
  pending?: PendingAction;
  canChat: boolean;
  onVisibleChange(visible: boolean): void;
  onToggleRest(): void;
  needsFigure: boolean;
  onChoose(): void;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const tabCopy = TAB_COPY[state.language];
  const copy = PET_COPY[state.language];
  if (needsFigure || !state.visible)
    return (
      <div data-pet-actions>
        <Button
          variant="primary"
          disabled={disabled}
          loading={pending === "visibility"}
          data-pet-visibility={needsFigure ? undefined : ""}
          leading={<GlyphIcon d={needsFigure ? ICONS.plus : ICONS.eye} size={17} />}
          onClick={() => (needsFigure ? onChoose() : onVisibleChange(true))}
        >
          {needsFigure ? tabCopy.choose : tabCopy.show}
        </Button>
      </div>
    );
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-pet-actions
      title={state.visible ? tabCopy.gestures : undefined}
    >
      <Button
        data-pet-chat
        variant="primary"
        size="sm"
        leading={<GlyphIcon d={ICONS.bubbleLines} size={15} />}
        disabled={!canChat}
        onClick={() => {
          setUnavailable(!requestPetChat(state.petId));
        }}
      >
        {tabCopy.chat}
      </Button>
      <Button
        data-pet-rest
        loading={pending === "rest"}
        variant="secondary"
        size="sm"
        leading={<GlyphIcon d={state.resting ? ICONS.sun : ICONS.moon} size={15} />}
        disabled={disabled}
        onClick={onToggleRest}
      >
        {state.resting ? copy.menuWake : copy.menuRest}
      </Button>
      <Button
        data-pet-visibility
        loading={pending === "visibility"}
        variant="ghost"
        size="sm"
        leading={<GlyphIcon d={ICONS.eyeOff} size={15} />}
        disabled={disabled}
        onClick={() => onVisibleChange(false)}
      >
        {tabCopy.hide}
      </Button>
      {unavailable ? (
        <Notice tone="danger" variant="inline" role="alert">
          {tabCopy.chatUnavailable}
        </Notice>
      ) : null}
    </div>
  );
}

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
  const [doc, setDoc] = useState<StoredPetDoc | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState<{ id: string; action: PendingAction }>();
  const writing = useRef(false);
  usePetDay();
  const docEpochRef = useRef(0);
  const lastWriteId = useRef<string | null>(null);
  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [activeTab, setActiveTab] = useState<WorkbenchTabKey>("overview");
  const [createOpen, setCreateOpen] = useState(false);

  const [selectedPetId, setSelectedPetId] = useState<string | null>(initialPetId ?? null);

  const refresh = useCallback(async () => {
    const epoch = ++docEpochRef.current;
    const remote = await fetchPetDoc();
    if (epoch !== docEpochRef.current) return;
    setLoadFailed(remote === null);
    if (remote !== null) setDoc(remote);
  }, []);

  useEffect(() => {
    void refresh();
    const langObs = new MutationObserver(() => setLanguage(detectLanguage()));
    langObs.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    const unsubscribe = subscribePetStateUpdated(({ id }) => {
      if (id !== lastWriteId.current) void refresh();
    });
    return () => {
      docEpochRef.current += 1;
      langObs.disconnect();
      unsubscribe();
    };
  }, [refresh]);

  const tabCopy = TAB_COPY[language];
  const copy = PET_COPY[language];

  // Creation, cleanup and PATCH return full snapshots. Discard older refreshes,
  // including any started by stage notifications while the write was pending.
  function acceptSnapshot(next: StoredPetDoc) {
    docEpochRef.current += 1;
    setDoc(next);
    setLoadFailed(false);
  }

  async function applyPatch(
    petId: string,
    changes: Parameters<typeof buildMultiPetPatch>[1],
    action: PendingAction = "settings",
  ) {
    if (writing.current || loadFailed) return;
    writing.current = true;
    setPending({ id: petId, action });
    try {
      docEpochRef.current += 1;
      const next = await patchPetDoc(buildMultiPetPatch(petId, changes));
      if (next === null) {
        toastError(tabCopy.saveError);
        // A lost response doesn't tell us whether the write reached the server.
        await refresh();
      } else {
        if (action === "checkin" && next.shared?.checkin?.last === changes.shared?.checkInDay) {
          const level = petGrowth(next.shared?.mined ?? 0, next.shared?.checkin?.xp ?? 0).level;
          if (level > petGrowth(doc?.shared?.mined ?? 0, doc?.shared?.checkin?.xp ?? 0).level)
            toastSuccess(tabCopy.levelUp(level));
        }
        acceptSnapshot(next);
        lastWriteId.current = notifyPetStateUpdated({ catalogChanged: !!changes.pet?.figure });
      }
    } finally {
      writing.current = false;
      setPending(undefined);
    }
  }

  const loadError = loadFailed && (
    <Notice tone="danger" role="alert" retry={{ label: tabCopy.retry, onClick: refresh }}>
      {doc ? tabCopy.stale : tabCopy.loadError}
    </Notice>
  );

  if (doc === null) {
    return (
      <PageFrame width="xl">
        {loadError || (
          <div data-pet-workbench data-pet-loading role="status" aria-busy="true">
            <style>{rosterStyles}</style>
            <div data-pet-columns>
              <div data-pet-sidebar aria-hidden="true">
                {[20, 30, 60].map((height) => (
                  <div key={height} className="rounded-lg bg-surface-muted" style={{ height }} />
                ))}
              </div>
              <div style={{ display: "grid", gap: 14 }}>
                <div className="flex items-center gap-3">
                  <div data-pet-scene aria-hidden="true" />
                  <Text variant="small">{tabCopy.loading}</Text>
                </div>
                {[36, 178, 128].map((height) => (
                  <div
                    key={height}
                    aria-hidden="true"
                    className="rounded-lg bg-surface-muted"
                    style={{ height }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </PageFrame>
    );
  }

  const pool = normalizeMultiPet(doc);
  const readOnly = !!pending || loadFailed;

  if (pool.pets.length === 0 || createOpen) {
    const isFirst = pool.pets.length === 0;
    const fallbackPet =
      pool.pets.find((p) => p.id === (selectedPetId ?? initialPetId ?? pool.activePetId)) ??
      pool.pets[0];
    return (
      <PageFrame key="creator" width="xl" contentClassName="space-y-4">
        {loadError}
        <div inert={readOnly}>
          <PetCreatorForm
            doc={doc}
            language={language}
            mode={isFirst ? "onboarding" : "new"}
            defaultProjectId={initialProjectId ?? fallbackPet?.projectId}
            defaultAgentId={initialAgentId ?? fallbackPet?.agentId}
            onCancel={isFirst ? undefined : () => setCreateOpen(false)}
            onCreated={(petId, nextDoc) => {
              acceptSnapshot(nextDoc);
              setSelectedPetId(petId);
              setCreateOpen(false);
              setActiveTab("overview");
            }}
          />
        </div>
      </PageFrame>
    );
  }

  const matchesScope = (p: (typeof pool.pets)[number]): boolean => {
    if (!initialAgentId) return false;
    if (p.agentId !== initialAgentId) return false;
    if (initialProjectId && p.projectId && p.projectId !== initialProjectId) return false;
    return !initialProjectId || p.projectId === initialProjectId;
  };
  const matchedPet =
    (selectedPetId ? pool.pets.find((p) => p.id === selectedPetId) : undefined) ??
    (initialPetId ? pool.pets.find((p) => p.id === initialPetId) : undefined) ??
    (initialAgentId ? pool.pets.find(matchesScope) : undefined) ??
    (pool.activePetId ? pool.pets.find((p) => p.id === pool.activePetId) : undefined) ??
    pool.pets[0]!;

  const state = panelStateForPet(matchedPet, pool.shared, pool.pets.length, {
    resting: matchedPet.mood?.doing === "sleep",
    menuAt: null,
    language,
  });
  const needsFigure = matchedPet.figure?.driver === "none";
  const moodText = copy.moods[state.doing] ?? state.doing;
  const currentAction = pending?.id === state.petId ? pending.action : undefined;
  const setVisible = (visible: boolean) =>
    void applyPatch(state.petId, { pet: { visible } }, "visibility");

  return (
    <PageFrame width="xl">
      <div data-pet-workbench>
        <style>{rosterStyles}</style>
        <div data-pet-columns>
          <PetRoster
            pets={pool.pets}
            language={language}
            selected={state.petId}
            disabled={readOnly}
            onSelect={setSelectedPetId}
            visibilityPending={pending?.action === "visibility" ? pending.id : undefined}
            onVisibility={(id, visible) => void applyPatch(id, { pet: { visible } }, "visibility")}
            onCreate={() => setCreateOpen(true)}
          />
          <div className="min-w-0 space-y-4" data-pet-detail>
            {loadError}
            <header data-pet-profile>
              <div data-pet-identity>
                <PetAvatar pet={matchedPet} name={state.name} size={84} portrait />
                <div style={{ minWidth: 0 }}>
                  <h1 title={state.name}>{state.name}</h1>
                  <div data-pet-presence={state.visible && !needsFigure ? "shown" : "hidden"}>
                    {needsFigure
                      ? tabCopy.noFigure
                      : state.visible
                        ? tabCopy.shown + " · " + moodText
                        : tabCopy.hiddenMark}
                  </div>
                </div>
              </div>
              <DesktopActions
                key={state.petId + ":" + state.visible}
                state={state}
                disabled={readOnly}
                pending={currentAction}
                canChat={!loadFailed && currentAction !== "visibility"}
                needsFigure={needsFigure}
                onChoose={() => setActiveTab("settings")}
                onVisibleChange={setVisible}
                onToggleRest={() =>
                  void applyPatch(
                    state.petId,
                    {
                      mood: { doing: state.resting ? "idle" : "sleep" },
                    },
                    "rest",
                  )
                }
              />
            </header>
            <Tabs<WorkbenchTabKey>
              items={[
                { key: "overview", label: tabCopy.overview },
                { key: "usage", label: tabCopy.usage },
                { key: "settings", label: tabCopy.settings },
                { key: "manage", label: tabCopy.manage },
              ]}
              active={activeTab}
              onChange={setActiveTab}
            />

            {activeTab === "overview" && (
              <div
                data-pet-tab="overview"
                style={{ containerType: "inline-size", containerName: "pet-overview" }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 12 }}>
                  <StatusCard
                    disabled={readOnly}
                    pending={
                      currentAction === "feed" ||
                      currentAction === "checkin" ||
                      currentAction === "buy"
                        ? currentAction
                        : undefined
                    }
                    state={state}
                    copy={copy}
                    onFeed={() =>
                      void applyPatch(state.petId, { shared: { feedPetId: state.petId } }, "feed")
                    }
                    onCheckIn={() =>
                      void applyPatch(
                        state.petId,
                        { shared: { checkInDay: localDay(new Date()) } },
                        "checkin",
                      )
                    }
                    onBuyFood={() =>
                      void applyPatch(state.petId, { shared: { buyFood: 1 } }, "buy")
                    }
                  />
                  <HabitCard
                    state={state}
                    copy={copy}
                    onAreaChange={(area) =>
                      void applyPatch(matchedPet.id, {
                        pet: { area: area === "shared" ? null : area },
                      })
                    }
                    onTalkChange={(talk) =>
                      void applyPatch(matchedPet.id, {
                        pet: { talk: talk === "shared" ? null : talk },
                      })
                    }
                    onSharedHabitChange={(patch) =>
                      void applyPatch(matchedPet.id, { shared: patch })
                    }
                    disabled={readOnly}
                    onEditDefaults={() => setActiveTab("manage")}
                  >
                    <PetSizeControl petId={state.petId} language={language} />
                  </HabitCard>
                </div>
              </div>
            )}

            {activeTab === "usage" && (
              <div data-pet-tab="usage">
                <UsageCard open={true} copy={copy} weeks={embedded ? 36 : 52} />
              </div>
            )}

            {activeTab === "settings" && (
              <div data-pet-tab="settings" className="space-y-6" inert={readOnly}>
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
                  onVisibleChange={setVisible}
                />
                <AppearanceCard
                  state={state}
                  open={true}
                  onFigureChange={async (figure) => {
                    const nextName = resolveFigureName(
                      petRecordAsChatDoc(matchedPet),
                      figure,
                      language,
                    );
                    await applyPatch(matchedPet.id, {
                      pet: {
                        figure,
                        ...(needsFigure && figure.driver !== "none" ? { visible: true } : {}),
                        name: nextName,
                        chatSessionId: null,
                        chatFigureKey: null,
                      },
                      makeActive: true,
                    });
                  }}
                />
              </div>
            )}

            {activeTab === "manage" && (
              <div data-pet-tab="manage" className="space-y-6" inert={readOnly}>
                <SharedHabitsCard
                  state={state}
                  onSharedHabitChange={(patch) => void applyPatch(matchedPet.id, { shared: patch })}
                />
                <DangerZoneCard
                  key={state.petId}
                  state={state}
                  open={true}
                  onCleaned={(nextDoc) => {
                    acceptSnapshot(nextDoc);
                    const nextPool = normalizeMultiPet(nextDoc);
                    setSelectedPetId(
                      nextPool.pets.some((p) => p.id === state.petId)
                        ? state.petId
                        : nextPool.activePetId,
                    );
                    if (!nextPool.pets.some((p) => p.id === state.petId)) setActiveTab("overview");
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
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
