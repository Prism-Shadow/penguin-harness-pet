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
  PageHeader,
  Pill,
  Segmented,
  Select,
  Tabs,
  Text,
  toastError,
} from "@prismshadow/penguin-ui";
import { figureNameKey, resolveFigureName } from "./agent-chat.js";
import {
  ENGINE_META,
  MODELS_API,
  fetchPetDoc,
  notifyPetStateUpdated,
  patchPetDoc,
  subscribePetStateUpdated,
} from "./model-client.js";
import {
  FULLNESS_PER_FEED,
  buildMultiPetPatch,
  detectLanguage,
  displayNameForPet,
  normalizeMultiPet,
  panelStateForPet,
  petRecordAsChatDoc,
  type StoredPetDoc,
} from "./multi-pet.js";
import { HabitCard, PET_COPY, StatusCard, UsageCard } from "./panel.js";
import { PenguinPreview } from "./penguin-preview.js";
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
import { localDay } from "./usage.js";

type WorkbenchTabKey = "overview" | "usage" | "settings" | "manage";

const TAB_COPY = {
  zh: {
    overview: "概览",
    usage: "用量",
    settings: "设置",
    manage: "共享与数据",
    newPet: "新建宠物",
    hiddenMark: "已隐藏",
    selectPet: "切换宠物",
    chat: "对话",
    chatUnavailable: "暂时无法对话。请在应用内打开宠物工作台后重试。",
    hide: "隐藏宠物",
    gestures: "拖动桌面宠物可调整位置，右键点击可打开菜单。",
    hiddenHint: "显示宠物后即可在桌面上与它对话。",
    loading: "正在加载宠物…",
    loadError: "无法加载宠物，请重试。",
    stale: "无法刷新宠物信息。请先重新加载，再进行修改。",
    saveError: "保存失败，请重试。",
    retry: "重新加载",
  },
  en: {
    overview: "Overview",
    usage: "Usage",
    settings: "Settings",
    manage: "Shared & Data",
    newPet: "New pet",
    hiddenMark: "Hidden",
    selectPet: "Switch pet",
    chat: "Chat",
    chatUnavailable: "Chat is unavailable. Try again in the app with your pet on the desktop.",
    hide: "Hide pet",
    gestures: "Drag your pet to move it. Right-click for more actions.",
    hiddenHint: "Show your pet on the desktop to chat.",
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
  onVisibleChange,
  onToggleRest,
}: {
  state: PanelState;
  disabled: boolean;
  onVisibleChange(visible: boolean): void;
  onToggleRest(): void;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const tabCopy = TAB_COPY[state.language];
  const copy = PET_COPY[state.language];
  return (
    <div className="flex flex-wrap items-center gap-2" data-pet-actions>
      <Button
        data-pet-chat
        variant={state.visible ? "primary" : "secondary"}
        size="sm"
        leading={<GlyphIcon d={ICONS.bubbleLines} size={15} />}
        disabled={!state.visible || disabled}
        onClick={() => {
          if (state.visible) setUnavailable(!requestPetChat(state.petId));
        }}
      >
        {tabCopy.chat}
      </Button>
      <Button
        data-pet-visibility
        variant={state.visible ? "secondary" : "primary"}
        size="sm"
        leading={<GlyphIcon d={state.visible ? ICONS.eyeOff : ICONS.eye} size={15} />}
        disabled={disabled}
        onClick={() => onVisibleChange(!state.visible)}
      >
        {state.visible ? tabCopy.hide : copy.visibleLabel}
      </Button>
      <Button
        data-pet-rest
        variant="secondary"
        size="sm"
        leading={<GlyphIcon d={state.resting ? ICONS.sun : ICONS.moon} size={15} />}
        disabled={disabled}
        onClick={onToggleRest}
      >
        {state.resting ? copy.menuWake : copy.menuRest}
      </Button>
      {unavailable ? (
        <Notice tone="danger" variant="inline" role="alert">
          {tabCopy.chatUnavailable}
        </Notice>
      ) : (
        <Text variant="caption" style={{ marginInlineStart: "auto" }}>
          {state.visible ? tabCopy.gestures : tabCopy.hiddenHint}
        </Text>
      )}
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
  const [saving, setSaving] = useState(false);
  const docEpochRef = useRef(0);
  const lastWriteId = useRef<string | null>(null);
  const [language, setLanguage] = useState<PetLanguage>(detectLanguage);
  const [activeTab, setActiveTab] = useState<WorkbenchTabKey>("overview");
  const [createOpen, setCreateOpen] = useState(false);
  const [brokenThumbUrl, setBrokenThumbUrl] = useState<string | null>(null);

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

  async function applyPatch(petId: string, changes: Parameters<typeof buildMultiPetPatch>[1]) {
    if (saving || loadFailed) return;
    setSaving(true);
    docEpochRef.current += 1;
    const next = await patchPetDoc(buildMultiPetPatch(petId, changes));
    if (next === null) {
      toastError(tabCopy.saveError);
      // A lost response doesn't tell us whether the write reached the server.
      await refresh();
    } else {
      acceptSnapshot(next);
      lastWriteId.current = notifyPetStateUpdated({ catalogChanged: !!changes.pet?.figure });
    }
    setSaving(false);
  }

  const loadError = loadFailed && (
    <Notice tone="danger" role="alert" retry={{ label: tabCopy.retry, onClick: refresh }}>
      {doc ? tabCopy.stale : tabCopy.loadError}
    </Notice>
  );

  if (doc === null) {
    return (
      <PageFrame>
        {loadError || (
          <Text variant="small" role="status">
            {tabCopy.loading}
          </Text>
        )}
      </PageFrame>
    );
  }

  const pool = normalizeMultiPet(doc);
  const readOnly = saving || loadFailed;

  if (pool.pets.length === 0 || createOpen) {
    const isFirst = pool.pets.length === 0;
    const fallbackPet = pool.pets[0];
    return (
      <PageFrame contentClassName="space-y-4">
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
  const moodText = copy.moods[state.doing] ?? state.doing;
  const builtin = matchedPet.figure?.driver === "builtin";
  const headerThumbUrl =
    matchedPet.figure?.driver === ENGINE_META.coopanion.driver &&
    typeof matchedPet.figure.modelId === "string" &&
    matchedPet.figure.modelId.trim() !== ""
      ? `${MODELS_API}/preview?model=${encodeURIComponent(matchedPet.figure.modelId)}`
      : null;

  const roster = pool.pets.map((pet) => {
    const name = displayNameForPet(pet, language);
    const label = [name, pet.agentId, pet.visible === false && tabCopy.hiddenMark]
      .filter(Boolean)
      .join(" · ");
    return { value: pet.id, label, shortLabel: name };
  });

  const setVisible = (visible: boolean) => void applyPatch(state.petId, { pet: { visible } });

  return (
    <PageFrame contentClassName="space-y-4">
      <PageHeader
        media={
          <div
            className="flex items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-muted"
            style={{ width: 44, height: 44 }}
            aria-hidden="true"
          >
            {builtin ? (
              <PenguinPreview size={40} />
            ) : headerThumbUrl && brokenThumbUrl !== headerThumbUrl ? (
              <img
                src={headerThumbUrl}
                key={headerThumbUrl}
                alt=""
                onError={() => setBrokenThumbUrl(headerThumbUrl)}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            ) : (
              <Text variant="label">{Array.from(state.name)[0]}</Text>
            )}
          </div>
        }
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span style={{ overflowWrap: "anywhere" }}>{state.name}</span>
            {!state.visible && <Pill>{tabCopy.hiddenMark}</Pill>}
            <Pill tone={state.resting ? "neutral" : "info"}>{moodText}</Pill>
          </span>
        }
        actions={
          <Button
            variant="secondary"
            size="sm"
            leading={<GlyphIcon d={ICONS.plus} size={13} />}
            data-pet-new-btn
            disabled={readOnly}
            onClick={() => setCreateOpen(true)}
          >
            {tabCopy.newPet}
          </Button>
        }
      />

      {loadError}
      {roster.length > 1 && (
        <div data-pet-roster>
          {roster.length <= 5 ? (
            <>
              <style>{`
                [data-pet-roster] button {
                  overflow: hidden;
                  text-overflow: ellipsis;
                }
                [data-pet-roster] button[aria-pressed="true"] {
                  font-weight: 600;
                  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent);
                }
              `}</style>
              <Segmented
                cols={roster.length as 2 | 3 | 4 | 5}
                value={state.petId}
                onChange={setSelectedPetId}
                options={roster}
              />
            </>
          ) : (
            <Select
              aria-label={tabCopy.selectPet}
              value={state.petId}
              onChange={(event) => setSelectedPetId(event.target.value)}
            >
              {roster.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}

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
        <div data-pet-tab="overview" className="space-y-4">
          <DesktopActions
            key={`${state.petId}:${state.visible}`}
            state={state}
            disabled={readOnly}
            onVisibleChange={setVisible}
            onToggleRest={() =>
              void applyPatch(state.petId, { mood: { doing: state.resting ? "idle" : "sleep" } })
            }
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 310px), 1fr))",
              gap: 16,
            }}
          >
            <StatusCard
              disabled={readOnly}
              state={state}
              copy={copy}
              onFeed={() => {
                if (state.food < 1 || state.fullness >= 100) return;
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
                  shared: { buyFood: 1 },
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
              const nextName = resolveFigureName(petRecordAsChatDoc(matchedPet), figure, language);
              await applyPatch(matchedPet.id, {
                pet: { figure, name: nextName, chatSessionId: null, chatFigureKey: null },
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
            state={state}
            open={true}
            onCleaned={(nextState) => {
              const nextDoc = nextState as StoredPetDoc;
              acceptSnapshot(nextDoc);
              const nextPool = normalizeMultiPet(nextDoc);
              setSelectedPetId(nextPool.activePetId);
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
