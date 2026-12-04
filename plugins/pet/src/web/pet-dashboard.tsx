/**
 * The Pet 3-Tab workbench dashboard (`PetPage` for `/pet` and `PetEmbedPage` for `/pet/embed`),
 * separated cleanly from the desktop stage overlay (`stage-layer.tsx`).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Button,
  GlyphIcon,
  ICONS,
  PageFrame,
  PageHeader,
  Pill,
  Segmented,
  Tabs,
} from "@prismshadow/penguin-ui";
import { figureNameKey, resolveFigureName } from "./agent-chat.js";
import { MODELS_API, notifyPetStateUpdated } from "./model-client.js";
import {
  buildMultiPetPatch,
  normalizeMultiPet,
  petIdOf,
  petRecordAsChatDoc,
  type StoredPetDoc,
} from "./multi-pet.js";
import { HabitCard, PET_COPY, StatusCard, UsageCard } from "./panel.js";
import { PetCreatorForm } from "./pet-creator.js";
import {
  AppearanceCard,
  DangerZoneCard,
  PetIdentityCard,
  SharedHabitsCard,
} from "./settings-cards.js";
import {
  FOOD_PER_COIN,
  FULLNESS_PER_FEED,
  detectLanguage,
  displayNameForPet,
  fetchPetDoc,
  panelStateForPet,
  patchPetDoc,
} from "./stage-layer.js";
import type { PetLanguage } from "./types.js";
import { localDay } from "./usage.js";

type WorkbenchTabKey = "overview" | "settings" | "manage";

const TAB_COPY = {
  zh: {
    overview: "概览",
    settings: "设置",
    manage: "共享与数据",
    newPet: "新建宠物",
    hiddenMark: "已隐藏",
  },
  en: {
    overview: "Overview",
    settings: "Settings",
    manage: "Shared & Data",
    newPet: "New pet",
    hiddenMark: "hidden",
  },
} as const;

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
  // Host PR #2037 skips `/workbench-ui.css` when `data-penguin-ui` is present; keep a light
  // one-shot mount cleanup for backwards compatibility with older PenguinHarness builds.
  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-penguin-ui", "");
    for (const link of Array.from(document.head.querySelectorAll('link[rel="stylesheet"]'))) {
      const href = link.getAttribute("href") ?? "";
      if (href === "/workbench-ui.css" || href.endsWith("/workbench-ui.css")) {
        link.remove();
      } else if (href.includes("/assets/")) {
        link.setAttribute("data-penguin-ui", "");
      }
    }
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
