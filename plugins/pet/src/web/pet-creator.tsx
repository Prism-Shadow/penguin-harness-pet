/**
 * Unified native React pet creation / first-time onboarding form (`PetCreatorForm`) and modal
 * (`CreatePetModal`). Replaces the legacy vanilla HTML `pet-onboarding` workbench so first-time
 * setup and "+ New pet" share the exact same `@prismshadow/penguin-ui` controls, theme, and i18n.
 */
import { useCallback, useEffect, useId, useState } from "react";
import {
  Badge,
  Button,
  Card,
  FieldLabel,
  Input,
  Modal,
  Segmented,
  Select,
  toastError,
} from "@prismshadow/penguin-ui";
import { FolderPickerModal } from "./folder-picker.js";
import {
  CONTRIBUTIONS_API,
  ENGINE_META,
  MODELS_API,
  PLUGIN_CONFIG_API,
  STATE_API,
  ensureDriverAndDir,
  listProjectAgents,
  notifyPetStateUpdated,
  resolveDefaultProjectId,
  type AgentOption,
  type CatalogModel,
  type DiscoveredChar,
} from "./model-client.js";
import {
  STARTER_FOOD,
  buildMultiPetPatch,
  createPetId,
  defaultSlotX,
  normalizeMultiPet,
  petIdOf,
  type StoredPetDoc,
} from "./multi-pet.js";
import type { PetLanguage } from "./types.js";

type AppearanceSource = "builtin" | "custom" | "none";

const COPY = {
  zh: {
    onboardingTitle: "创建你的第一只宠物",
    modalTitle: "新建宠物",
    appearanceLabel: "选择形象",
    sourceBuiltin: "内置形象",
    sourceCustom: "本地目录",
    sourceNone: "暂不显示",
    noneNote: "暂不在桌面显示形象，稍后可随时在「设置」中切换模型。",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    downloadNow: "立即下载",
    autoDownloadHint: "未下载的模型会在创建时自动下载",
    engine: "渲染引擎",
    folderLabel: "模型目录",
    folderPlaceholder: "输入或浏览本地模型目录路径",
    browse: "浏览…",
    load: "校验",
    character: "角色",
    nameLabel: "名称",
    namePlaceholder: "输入宠物名称",
    agentLabel: "对话 Agent",
    agentLoading: "读取中…",
    agentNone: "暂无可用 Agent",
    submitFirst: "创建宠物",
    submitNew: "创建宠物",
    creating: "创建中…",
    cancel: "取消",
    errEnterName: "请输入宠物名称",
    errInvalidFolder: "请先选择有效的本地模型目录",
    defaultPetName: "宠物",
  },
  en: {
    onboardingTitle: "Create your first pet",
    modalTitle: "New pet",
    appearanceLabel: "Appearance",
    sourceBuiltin: "Built-in",
    sourceCustom: "Local folder",
    sourceNone: "No figure",
    noneNote: "No desktop figure will be shown yet. You can pick one later in Settings.",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    downloadNow: "Download now",
    autoDownloadHint: "Uninstalled models download automatically on create",
    engine: "Engine",
    folderLabel: "Model folder",
    folderPlaceholder: "Enter or browse local model directory",
    browse: "Browse…",
    load: "Check",
    character: "Character",
    nameLabel: "Name",
    namePlaceholder: "Enter pet name",
    agentLabel: "Chat Agent",
    agentLoading: "Loading…",
    agentNone: "No Agents available",
    submitFirst: "Create pet",
    submitNew: "Create pet",
    creating: "Creating…",
    cancel: "Cancel",
    errEnterName: "Enter a pet name",
    errInvalidFolder: "Choose a valid local model folder",
    defaultPetName: "Pet",
  },
} as const;

export function PetCreatorForm({
  doc,
  language,
  mode,
  defaultProjectId,
  defaultAgentId,
  formId,
  hideActions,
  onBusyChange,
  onCancel,
  onCreated,
}: {
  doc: StoredPetDoc;
  language: PetLanguage;
  mode: "onboarding" | "modal";
  defaultProjectId?: string;
  defaultAgentId?: string;
  formId?: string;
  hideActions?: boolean;
  onBusyChange?: (state: { busy: boolean; submitting: boolean }) => void;
  onCancel?: () => void;
  onCreated(petId: string, nextDoc: StoredPetDoc): void;
}) {
  const copy = COPY[language] ?? COPY.zh;
  const nameInputId = useId();
  const agentSelectId = useId();
  const engineSelectId = useId();
  const folderInputId = useId();

  const [models, setModels] = useState<CatalogModel[]>([]);
  const [runningModules, setRunningModules] = useState<ReadonlySet<string>>(() => new Set());
  const [source, setSource] = useState<AppearanceSource>("builtin");
  const [selectedModelId, setSelectedModelId] = useState<string>("");
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);

  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [agentId, setAgentId] = useState(defaultAgentId ?? "");
  const [agentsLoading, setAgentsLoading] = useState(true);

  const [customEngine, setCustomEngine] = useState<"coopanion" | "cubism">("coopanion");
  const [customDir, setCustomDir] = useState("");
  const [customPack, setCustomPack] = useState("");
  const [customChars, setCustomChars] = useState<DiscoveredChar[]>([]);
  const [customMsg, setCustomMsg] = useState<string | null>(null);
  const [customValid, setCustomValid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const labelOf = useCallback(
    (item: { name: string; nameZh?: string }) =>
      language === "zh" ? item.nameZh || item.name : item.name,
    [language],
  );

  const loadMeta = useCallback(async () => {
    try {
      const pid = await resolveDefaultProjectId(defaultProjectId);
      setProjectId(pid);
      const [modelsRes, contribRes, cfgRes, agentList] = await Promise.all([
        fetch(MODELS_API, { credentials: "same-origin" }),
        fetch(CONTRIBUTIONS_API, { credentials: "same-origin" }),
        fetch(PLUGIN_CONFIG_API, { credentials: "same-origin" }),
        listProjectAgents(pid),
      ]);
      let list: CatalogModel[] = [];
      if (modelsRes.ok) {
        const data = (await modelsRes.json()) as { models?: CatalogModel[] };
        list = Array.isArray(data.models) ? data.models : [];
        setModels(list);
      }
      if (contribRes.ok) {
        const data = (await contribRes.json()) as { modules?: string[] };
        setRunningModules(new Set((data.modules ?? []).map(String)));
      }
      if (cfgRes.ok) {
        const data = (await cfgRes.json()) as {
          plugins?: Array<{ name?: string; values?: Record<string, unknown> }>;
        };
        const coop = data.plugins?.find((g) => g.name === "pet-live2d-coopanion")?.values;
        const dir = typeof coop?.packDir === "string" ? coop.packDir : "";
        if (dir && !customDir) setCustomDir(dir);
      }
      setAgents(agentList);
      setAgentId((prev) => {
        if (prev && agentList.some((a) => a.agentId === prev)) return prev;
        if (defaultAgentId && agentList.some((a) => a.agentId === defaultAgentId)) {
          return defaultAgentId;
        }
        return agentList[0]?.agentId ?? "";
      });
      setSelectedModelId((prev) => {
        if (prev && list.some((m) => m.id === prev)) return prev;
        const installed = list.find((m) => m.installed);
        return installed?.id ?? list[0]?.id ?? "";
      });
    } finally {
      setAgentsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on mount / scope change
  }, [defaultProjectId, defaultAgentId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const activeBuiltin =
    source === "builtin" ? (models.find((m) => m.id === selectedModelId) ?? null) : null;

  useEffect(() => {
    if (nameEdited) return;
    if (source === "builtin" && activeBuiltin) {
      setName(labelOf(activeBuiltin));
    } else if (source === "custom") {
      const ch = customChars.find((c) => c.id === customPack);
      setName(
        ch ? labelOf(ch) : customPack || (customEngine === "cubism" ? "Live2D" : "Coopanion"),
      );
    } else if (source === "none") {
      setName(copy.defaultPetName);
    }
  }, [
    source,
    activeBuiltin,
    customChars,
    customPack,
    customEngine,
    nameEdited,
    labelOf,
    copy.defaultPetName,
  ]);

  const busy = submitting || downloadingId !== null;
  useEffect(() => {
    onBusyChange?.({ busy, submitting });
  }, [busy, submitting, onBusyChange]);

  const inspectCustom = async (
    dirOverride?: string,
  ): Promise<{
    valid: boolean;
    dir: string;
    chars: DiscoveredChar[];
    modelName?: string;
  }> => {
    const dir = (dirOverride ?? customDir).trim();
    if (!dir) {
      setCustomValid(false);
      setCustomMsg(copy.folderPlaceholder);
      return { valid: false, dir: "", chars: [] };
    }
    const res = await fetch(`${MODELS_API}/inspect`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dir, engine: customEngine }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      valid?: boolean;
      dir?: string;
      message?: string;
      modelName?: string;
      characters?: DiscoveredChar[];
    };
    const resolvedDir = data.dir || dir;
    const chars = Array.isArray(data.characters) ? data.characters : [];
    setCustomDir(resolvedDir);
    setCustomChars(chars);
    setCustomValid(Boolean(data.valid));
    setCustomMsg(data.message ?? null);
    if (
      customEngine === "coopanion" &&
      chars.length > 0 &&
      !chars.some((c) => c.id === customPack)
    ) {
      setCustomPack(chars[0]!.id);
    }
    return {
      valid: Boolean(data.valid),
      dir: resolvedDir,
      chars,
      ...(typeof data.modelName === "string" && data.modelName.trim()
        ? { modelName: data.modelName.trim() }
        : {}),
    };
  };

  const downloadBuiltin = async (model: CatalogModel): Promise<string> => {
    setDownloadingId(model.id);
    try {
      const dlRes = await fetch(`${MODELS_API}/${encodeURIComponent(model.id)}/download`, {
        method: "POST",
        credentials: "same-origin",
      });
      const payload = (await dlRes.json().catch(() => ({}))) as {
        localDir?: string;
        message?: string;
      };
      if (!dlRes.ok) {
        throw new Error(payload.message || `Download failed (${dlRes.status})`);
      }
      const targetDir = payload.localDir || model.localDir;
      await ensureDriverAndDir(model.engineId, targetDir, runningModules, projectId);
      await loadMeta();
      return targetDir;
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toastError(copy.errEnterName);
      return;
    }
    setSubmitting(true);
    try {
      let figure: Record<string, unknown>;
      let figureKey = "none";

      if (source === "none") {
        figure = { driver: "none", rev: Date.now() };
      } else if (source === "custom") {
        const inspected = await inspectCustom();
        if (!inspected.valid) {
          toastError(customMsg || copy.errInvalidFolder);
          return;
        }
        await ensureDriverAndDir(customEngine, inspected.dir, runningModules, projectId);
        const pack = customEngine === "coopanion" ? customPack.trim() : "";
        const ch = inspected.chars.find((c) => c.id === pack);
        const characterName = ch?.name || inspected.modelName || pack || undefined;
        const characterNameZh = ch?.nameZh || undefined;
        figure = {
          driver: ENGINE_META[customEngine].driver,
          rev: Date.now(),
          ...(pack ? { pack } : {}),
          ...(characterName ? { characterName } : {}),
          ...(characterNameZh ? { characterNameZh } : {}),
          ...(ch?.description ? { characterAbout: ch.description } : {}),
        };
        figureKey = pack
          ? `${ENGINE_META[customEngine].driver}:${pack}`
          : ENGINE_META[customEngine].driver;
      } else if (activeBuiltin) {
        const targetDir = activeBuiltin.installed
          ? activeBuiltin.localDir
          : await downloadBuiltin(activeBuiltin);
        await ensureDriverAndDir(activeBuiltin.engineId, targetDir, runningModules, projectId);
        figure = {
          driver: activeBuiltin.driver,
          modelId: activeBuiltin.id,
          characterName: activeBuiltin.name,
          ...(activeBuiltin.nameZh ? { characterNameZh: activeBuiltin.nameZh } : {}),
          characterAbout: activeBuiltin.description,
          rev: Date.now(),
          ...(activeBuiltin.pack ? { pack: activeBuiltin.pack } : {}),
        };
        figureKey = activeBuiltin.id;
      } else {
        figure = { driver: "none", rev: Date.now() };
      }

      const pool = normalizeMultiPet(doc);
      const existingIds = new Set(pool.pets.map((p) => p.id));
      const candidateId = petIdOf(projectId, agentId);
      const newPetId =
        candidateId !== "default" && !existingIds.has(candidateId)
          ? candidateId
          : createPetId(existingIds);
      const slotX =
        Math.round(defaultSlotX(pool.pets.length, pool.pets.length + 1) * 1000) / 1000;

      const sharedPatch: Record<string, unknown> = {};
      if (!pool.shared.gift) {
        sharedPatch.gift = true;
        sharedPatch.food = pool.shared.food || STARTER_FOOD;
      }

      const patch = buildMultiPetPatch(doc, newPetId, {
        pet: {
          id: newPetId,
          name: trimmedName,
          figureNames: { [figureKey]: trimmedName },
          fullness: 80,
          visible: true,
          onboarded: true,
          slotX,
          figure,
          ...(projectId ? { projectId } : {}),
          ...(agentId ? { agentId } : {}),
        },
        ...(Object.keys(sharedPatch).length > 0 ? { shared: sharedPatch } : {}),
        makeActive: true,
      });

      const res = await fetch(STATE_API, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        throw new Error(`Save failed (${res.status})`);
      }
      const payload = (await res.json()) as { state?: StoredPetDoc };
      notifyPetStateUpdated();
      onCreated(newPetId, payload.state ?? doc);
    } catch (err) {
      toastError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const formContent = (
    <form
      id={formId}
      style={{ display: "flex", flexDirection: "column", gap: "20px" }}
      onSubmit={(e) => void handleSubmit(e)}
      data-pet-creator
    >
      {/* Section 1: Appearance picker */}
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <span className="text-sm font-semibold text-fg">{copy.appearanceLabel}</span>
          <div style={{ minWidth: "260px" }}>
            <Segmented<AppearanceSource>
              cols={3}
              value={source}
              onChange={(next) => {
                setSource(next);
                setNameEdited(false);
              }}
              options={[
                { value: "builtin", label: copy.sourceBuiltin },
                { value: "custom", label: copy.sourceCustom },
                { value: "none", label: copy.sourceNone },
              ]}
            />
          </div>
        </div>

        {source === "builtin" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
                gap: "12px",
              }}
            >
              {models.map((m) => {
                const active = m.id === selectedModelId;
                const displayName = labelOf(m);
                const previewSrc =
                  m.installed && m.hasLocalThumb
                    ? `${MODELS_API}/preview?model=${encodeURIComponent(m.id)}`
                    : null;
                const isDl = downloadingId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedModelId(m.id);
                      setNameEdited(false);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      textAlign: "left",
                      borderRadius: "var(--ui-radius-lg, 10px)",
                      border: active
                        ? "2px solid var(--ui-accent)"
                        : "1px solid var(--ui-line)",
                      backgroundColor: active
                        ? "var(--ui-accent-tint, var(--ui-surface))"
                        : "var(--ui-surface)",
                      overflow: "hidden",
                      cursor: busy ? "not-allowed" : "pointer",
                      padding: 0,
                      transition: "border-color 140ms ease, background-color 140ms ease",
                    }}
                  >
                    <div
                      style={{
                        height: "112px",
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: "var(--ui-inset)",
                        position: "relative",
                        padding: "10px",
                      }}
                    >
                      {previewSrc ? (
                        <img
                          src={previewSrc}
                          alt={displayName}
                          style={{
                            maxWidth: "92px",
                            maxHeight: "92px",
                            objectFit: "contain",
                            display: "block",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "26px",
                              fontWeight: 600,
                              lineHeight: 1,
                              color: active ? "var(--ui-accent)" : "var(--ui-fg-muted)",
                              opacity: active ? 0.9 : 0.65,
                            }}
                          >
                            {displayName.slice(0, 1)}
                          </span>
                          <span
                            style={{
                              fontSize: "11px",
                              color: "var(--ui-fg-subtle, var(--ui-fg-muted))",
                            }}
                          >
                            {m.engine === "Coopanion" ? "Coopanion" : "Cubism 5"}
                          </span>
                        </div>
                      )}
                      <div style={{ position: "absolute", top: "8px", right: "8px" }}>
                        <Badge tone={m.installed ? "info" : "neutral"}>
                          {isDl ? copy.downloading : m.installed ? copy.ready : copy.notInstalled}
                        </Badge>
                      </div>
                    </div>

                    <div
                      style={{
                        padding: "10px 12px 12px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                      }}
                    >
                      <span
                        className="truncate text-sm font-semibold text-fg"
                        style={{ display: "block" }}
                      >
                        {displayName}
                      </span>
                      <span
                        className="truncate text-xs text-fg-muted"
                        style={{ display: "block" }}
                      >
                        {m.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeBuiltin && !activeBuiltin.installed && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "10px 14px",
                  borderRadius: "var(--ui-radius-md, 8px)",
                  border: "1px solid var(--ui-line)",
                  backgroundColor: "var(--ui-inset)",
                }}
              >
                <span className="text-xs text-fg-muted">
                  {labelOf(activeBuiltin)} · {activeBuiltin.engine} · {copy.autoDownloadHint}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  loading={downloadingId === activeBuiltin.id}
                  onClick={() =>
                    void downloadBuiltin(activeBuiltin).catch((err) =>
                      toastError(err instanceof Error ? err.message : String(err)),
                    )
                  }
                >
                  {copy.downloadNow}
                </Button>
              </div>
            )}
          </div>
        )}

        {source === "custom" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              padding: "16px",
              borderRadius: "var(--ui-radius-lg, 10px)",
              border: "1px solid var(--ui-line)",
              backgroundColor: "var(--ui-inset)",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(160px, 210px) minmax(0, 1fr)",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div>
                <FieldLabel htmlFor={engineSelectId}>{copy.engine}</FieldLabel>
                <Select
                  id={engineSelectId}
                  value={customEngine}
                  onChange={(e) => {
                    setCustomEngine(e.target.value === "cubism" ? "cubism" : "coopanion");
                    setCustomChars([]);
                    setCustomValid(false);
                    setCustomMsg(null);
                  }}
                >
                  <option value="coopanion">Coopanion</option>
                  <option value="cubism">Live2D Cubism 5</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor={folderInputId}>{copy.folderLabel}</FieldLabel>
                <div style={{ display: "flex", gap: "8px" }}>
                  <div className="min-w-0 flex-1">
                    <Input
                      id={folderInputId}
                      value={customDir}
                      onChange={(e) => setCustomDir(e.target.value)}
                      placeholder={copy.folderPlaceholder}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setPickerOpen(true)}
                  >
                    {copy.browse}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => void inspectCustom()}
                  >
                    {copy.load}
                  </Button>
                </div>
              </div>
            </div>

            {customEngine === "coopanion" && customChars.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                <span className="text-xs font-medium text-fg-muted">{copy.character}</span>
                {customChars.map((ch) => (
                  <Button
                    key={ch.id}
                    type="button"
                    size="sm"
                    variant={customPack === ch.id ? "primary" : "secondary"}
                    onClick={() => {
                      setCustomPack(ch.id);
                      setNameEdited(false);
                    }}
                  >
                    {labelOf(ch) || ch.id}
                  </Button>
                ))}
              </div>
            )}

            {customMsg && (
              <p
                className="text-xs"
                style={{
                  color: customValid
                    ? "var(--ui-tone-success-fg, #15803d)"
                    : "var(--ui-tone-danger-fg, #dc2626)",
                }}
              >
                {customMsg}
              </p>
            )}
          </div>
        )}

        {source === "none" && (
          <div
            style={{
              padding: "16px",
              borderRadius: "var(--ui-radius-lg, 10px)",
              border: "1px solid var(--ui-line)",
              backgroundColor: "var(--ui-inset)",
            }}
          >
            <p className="text-sm text-fg-muted">{copy.noneNote}</p>
          </div>
        )}
      </div>

      {/* Section 2: Name & Chat Agent side by side */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "16px",
          paddingTop: "16px",
          borderTop: "1px solid var(--ui-line-muted)",
        }}
      >
        <div>
          <FieldLabel htmlFor={nameInputId} required>
            {copy.nameLabel}
          </FieldLabel>
          <Input
            id={nameInputId}
            maxLength={40}
            value={name}
            placeholder={copy.namePlaceholder}
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value);
              setNameEdited(e.target.value.trim().length > 0);
            }}
          />
        </div>

        <div>
          <FieldLabel htmlFor={agentSelectId}>{copy.agentLabel}</FieldLabel>
          <Select
            id={agentSelectId}
            value={agentId}
            disabled={agentsLoading || agents.length === 0 || busy}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agentsLoading ? (
              <option value="">{copy.agentLoading}</option>
            ) : agents.length === 0 ? (
              <option value="">{copy.agentNone}</option>
            ) : (
              agents.map((a) => (
                <option key={a.agentId} value={a.agentId}>
                  {a.name !== a.agentId ? `${a.name} (${a.agentId})` : a.agentId}
                </option>
              ))
            )}
          </Select>
        </div>
      </div>

      {!hideActions && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "10px",
            paddingTop: "16px",
            borderTop: "1px solid var(--ui-line-muted)",
          }}
        >
          {onCancel && (
            <Button type="button" variant="ghost" size="md" disabled={busy} onClick={onCancel}>
              {copy.cancel}
            </Button>
          )}
          <Button type="submit" variant="primary" size="md" disabled={busy} loading={submitting}>
            {submitting
              ? copy.creating
              : mode === "onboarding"
                ? copy.submitFirst
                : copy.submitNew}
          </Button>
        </div>
      )}

      <FolderPickerModal
        open={pickerOpen}
        language={language}
        initialPath={customDir}
        projectId={projectId}
        onClose={() => setPickerOpen(false)}
        onSelect={(dir) => {
          setCustomDir(dir);
          void inspectCustom(dir);
        }}
      />
    </form>
  );

  if (mode === "onboarding") {
    return (
      <div className="mx-auto w-full" style={{ maxWidth: "880px" }}>
        <Card padding="none" data-pet-onboarding-native>
          <div
            style={{
              padding: "24px 28px",
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            <h1 className="text-lg font-semibold text-fg">{copy.onboardingTitle}</h1>
            {formContent}
          </div>
        </Card>
      </div>
    );
  }

  return formContent;
}

export function CreatePetModal({
  open,
  doc,
  language,
  defaultProjectId,
  defaultAgentId,
  onClose,
  onCreated,
}: {
  open: boolean;
  doc: StoredPetDoc;
  language: PetLanguage;
  defaultProjectId?: string;
  defaultAgentId?: string;
  onClose(): void;
  onCreated(petId: string, nextDoc: StoredPetDoc): void;
}) {
  const copy = COPY[language] ?? COPY.zh;
  const formId = useId();
  const [formState, setFormState] = useState({ busy: false, submitting: false });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={copy.modalTitle}
      widthClass="sm:max-w-3xl"
      footer={
        <>
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={formState.busy}
            onClick={onClose}
          >
            {copy.cancel}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            disabled={formState.busy}
            loading={formState.submitting}
          >
            {formState.submitting ? copy.creating : copy.submitNew}
          </Button>
        </>
      }
    >
      {open && (
        <div style={{ padding: "4px 4px 8px" }}>
          <PetCreatorForm
            doc={doc}
            language={language}
            mode="modal"
            formId={formId}
            hideActions
            onBusyChange={setFormState}
            defaultProjectId={defaultProjectId}
            defaultAgentId={defaultAgentId}
            onCancel={onClose}
            onCreated={(petId, nextDoc) => {
              onCreated(petId, nextDoc);
              onClose();
            }}
          />
        </div>
      )}
    </Modal>
  );
}
