/**
 * Unified full-page native React pet creation / first-time onboarding view (`PetCreatorForm`).
 * Preserves the polished two-card layout from the original onboarding workbench (full-width model
 * selector + 204px dotted-grid preview stage + rich detail/download/local-folder panel + bottom
 * settings & submit card) while using `@prismshadow/penguin-ui` controls, tokens, and i18n natively.
 */
import { useCallback, useEffect, useId, useState } from "react";
import {
  Badge,
  Button,
  Card,
  FieldLabel,
  Input,
  PageHeader,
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

const COPY = {
  zh: {
    onboardingTitle: "设置你的宠物",
    newPetTitle: "新建宠物",
    back: "返回",
    modelSection: "模型",
    refresh: "刷新",
    prev: "上一个模型",
    next: "下一个模型",
    groupCoopanion: "内置模型 · Coopanion",
    groupCubism: "内置模型 · Live2D Cubism 5",
    groupOther: "其他",
    customOption: "使用本地模型目录…",
    noneOption: "暂不显示形象 / 让 Agent 帮我配置",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    download: "下载",
    officialPreview: "官方预览 ↗",
    previewWaitDownload: "下载后可预览",
    previewNone: "暂无预览图",
    setFolder: "待选择目录",
    engineLabel: "渲染引擎",
    dirLabelCoopanion: "模型目录 (web/)",
    dirLabelCubism: "模型目录",
    folderPlaceholder: "输入或浏览本地模型目录",
    browse: "浏览…",
    load: "校验",
    characterLabel: "角色",
    agentPrompt: "请帮我配置 @penguinharness/pet 的 Live2D 模型（Coopanion 或 Live2D Cubism 5）。",
    copyPrompt: "复制提示词",
    copied: "已复制",
    nameLabel: "宠物名称",
    namePlaceholder: "输入宠物名称",
    agentLabel: "对话 Agent",
    agentLoading: "读取中…",
    agentNone: "暂无可用 Agent",
    areaLabel: "活动范围",
    talkLabel: "聊天频率",
    inheritShared: "跟随共享默认",
    areas: { page: "全屏", lower: "下半屏", dock: "底部停靠", spot: "原地不动" },
    talks: { normal: "适中", quiet: "安静", rare: "偶尔", chatty: "话痨" },
    submitFirst: "完成设置",
    submitNew: "创建宠物",
    creating: "保存中…",
    cancel: "取消",
    errEnterName: "请输入宠物名称",
    errInvalidFolder: "请先选择有效的本地模型目录",
    defaultPetName: "宠物",
  },
  en: {
    onboardingTitle: "Set up your Pet",
    newPetTitle: "New pet",
    back: "Back",
    modelSection: "Model",
    refresh: "Refresh",
    prev: "Previous model",
    next: "Next model",
    groupCoopanion: "Built-in · Coopanion",
    groupCubism: "Built-in · Live2D Cubism 5",
    groupOther: "Other",
    customOption: "Use my own model folder…",
    noneOption: "Leave blank / Ask Agent",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    download: "Download",
    officialPreview: "Official preview ↗",
    previewWaitDownload: "Preview is not available until download.",
    previewNone: "No preview image.",
    setFolder: "Set folder",
    engineLabel: "Engine",
    dirLabelCoopanion: "Folder (web/)",
    dirLabelCubism: "Model folder",
    folderPlaceholder: "/path/to/model",
    browse: "Browse…",
    load: "Load",
    characterLabel: "Character",
    agentPrompt: "Help me set up a model for @penguinharness/pet (Coopanion or Live2D Cubism 5).",
    copyPrompt: "Copy prompt",
    copied: "Copied",
    nameLabel: "Pet name",
    namePlaceholder: "Pet name",
    agentLabel: "Chat Agent",
    agentLoading: "Loading…",
    agentNone: "No Agents available",
    areaLabel: "Roam area",
    talkLabel: "Chatter",
    inheritShared: "Use shared default",
    areas: { page: "Whole page", lower: "Lower half", dock: "Bottom edge", spot: "Stay in place" },
    talks: { normal: "Normal", quiet: "Quiet", rare: "Rare", chatty: "Chatty" },
    submitFirst: "Complete setup",
    submitNew: "Create pet",
    creating: "Saving…",
    cancel: "Cancel",
    errEnterName: "Enter a pet name",
    errInvalidFolder: "Choose a valid local model folder",
    defaultPetName: "Pet",
  },
} as const;

function PawIcon() {
  return (
    <div
      aria-hidden="true"
      style={{
        width: "44px",
        height: "44px",
        borderRadius: "12px",
        border: "1px solid var(--ui-line)",
        backgroundColor: "var(--ui-surface)",
        color: "var(--ui-fg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="5.5" cy="9.5" r="1.75" />
        <circle cx="9.7" cy="6" r="1.85" />
        <circle cx="14.3" cy="6" r="1.85" />
        <circle cx="18.5" cy="9.5" r="1.75" />
        <path d="M12 11c-2.5 0-4.9 2.2-5.1 4.8-.15 1.8 1.25 3.2 3 3.2.85 0 1.45-.35 2.1-.35s1.25.35 2.1.35c1.75 0 3.15-1.4 3-3.2-.2-2.6-2.6-4.8-5.1-4.8Z" />
      </svg>
    </div>
  );
}

export function PetCreatorForm({
  doc,
  language,
  mode,
  defaultProjectId,
  defaultAgentId,
  onCancel,
  onCreated,
}: {
  doc: StoredPetDoc;
  language: PetLanguage;
  mode: "onboarding" | "new";
  defaultProjectId?: string;
  defaultAgentId?: string;
  onCancel?: () => void;
  onCreated(petId: string, nextDoc: StoredPetDoc): void;
}) {
  const copy = COPY[language] ?? COPY.zh;
  const nameInputId = useId();
  const agentSelectId = useId();
  const areaSelectId = useId();
  const talkSelectId = useId();
  const engineSelectId = useId();
  const folderInputId = useId();
  const packInputId = useId();

  const [models, setModels] = useState<CatalogModel[]>([]);
  const [runningModules, setRunningModules] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState<string>("");
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);

  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [agentId, setAgentId] = useState(defaultAgentId ?? "");
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [area, setArea] = useState<string>("");
  const [talk, setTalk] = useState<string>("");

  const [customEngine, setCustomEngine] = useState<"coopanion" | "cubism">("coopanion");
  const [customDir, setCustomDir] = useState("");
  const [customPack, setCustomPack] = useState("");
  const [customChars, setCustomChars] = useState<DiscoveredChar[]>([]);
  const [customMsg, setCustomMsg] = useState<string | null>(null);
  const [customValid, setCustomValid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);

  const labelOf = useCallback(
    (item: { name: string; nameZh?: string }) =>
      language === "zh" ? item.nameZh || item.name : item.name,
    [language],
  );

  const loadMeta = useCallback(async () => {
    setRefreshing(true);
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
      setSelected((prev) => {
        if (prev) return prev;
        const installed = list.find((m) => m.installed);
        return installed?.id ?? list[0]?.id ?? "none";
      });
    } finally {
      setAgentsLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on mount / scope change
  }, [defaultProjectId, defaultAgentId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const coopanionModels = models.filter((m) => m.engineId === "coopanion");
  const cubismModels = models.filter((m) => m.engineId === "cubism");
  const choices = [...models.map((m) => m.id), "custom", "none"];
  const currentIdx = choices.indexOf(selected);
  const activeBuiltin = models.find((m) => m.id === selected) ?? null;

  useEffect(() => {
    if (nameEdited) return;
    if (activeBuiltin) {
      setName(labelOf(activeBuiltin));
    } else if (selected === "custom") {
      const ch = customChars.find((c) => c.id === customPack);
      setName(
        ch ? labelOf(ch) : customPack || (customEngine === "cubism" ? "Live2D" : "Coopanion"),
      );
    } else if (selected === "none") {
      setName(copy.defaultPetName);
    }
  }, [
    activeBuiltin,
    selected,
    customChars,
    customPack,
    customEngine,
    nameEdited,
    labelOf,
    copy.defaultPetName,
  ]);

  const stepChoice = (delta: number) => {
    if (choices.length <= 1) return;
    const nextIdx = ((currentIdx < 0 ? 0 : currentIdx) + delta + choices.length) % choices.length;
    setNameEdited(false);
    setSelected(choices[nextIdx]!);
  };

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

      if (selected === "none") {
        figure = { driver: "none", rev: Date.now() };
      } else if (selected === "custom") {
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
          ...(area ? { area } : {}),
          ...(talk ? { talk } : {}),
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

  // Compute preview image URL (works for both installed built-in and local Coopanion character).
  let previewUrl: string | null = null;
  let previewAlt = "";
  let previewPlaceholder: string = copy.previewNone;
  if (activeBuiltin) {
    previewAlt = labelOf(activeBuiltin);
    if (activeBuiltin.installed && activeBuiltin.hasLocalThumb) {
      previewUrl = `${MODELS_API}/preview?model=${encodeURIComponent(activeBuiltin.id)}`;
    } else {
      previewPlaceholder = activeBuiltin.installed ? copy.previewNone : copy.previewWaitDownload;
    }
  } else if (selected === "custom") {
    const activeChar = customChars.find((c) => c.id === customPack);
    previewAlt = activeChar ? labelOf(activeChar) : customPack || "Model";
    if (customValid && customDir.trim()) {
      const qs = new URLSearchParams({ dir: customDir.trim() });
      if (customEngine === "coopanion" && customPack.trim()) {
        qs.set("pack", customPack.trim());
      }
      if (customEngine === "cubism" || activeChar?.hasLocalThumb) {
        previewUrl = `${MODELS_API}/preview?${qs.toString()}`;
      }
    }
  }

  useEffect(() => {
    setImgBroken(false);
  }, [previewUrl]);

  const busy = submitting || downloadingId !== null;
  const sourceMetaParts = activeBuiltin
    ? [activeBuiltin.sourceLabel, activeBuiltin.licenseNote].filter(Boolean)
    : [];

  const summaryParts = [
    name.trim() || copy.defaultPetName,
    activeBuiltin
      ? `${labelOf(activeBuiltin)} · ${activeBuiltin.engine}`
      : selected === "custom"
        ? customEngine === "cubism"
          ? "Live2D Cubism 5"
          : customPack || "Coopanion"
        : copy.noneOption,
    agentId || null,
  ].filter(Boolean);

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: "16px" }}
      data-pet-creator
      data-pet-onboarding-native={mode === "onboarding" ? "" : undefined}
    >
      <PageHeader
        media={<PawIcon />}
        title={mode === "onboarding" ? copy.onboardingTitle : copy.newPetTitle}
        back={onCancel ? { label: copy.back, onClick: onCancel } : undefined}
      />

      {/* Card 1: Model selection & generous preview stage */}
      <Card padding="none">
        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <span className="text-sm font-semibold text-fg">{copy.modelSection}</span>
              {currentIdx >= 0 && choices.length > 0 && (
                <span className="text-xs text-fg-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {currentIdx + 1} / {choices.length}
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={refreshing || busy}
              onClick={() => void loadMeta()}
            >
              {copy.refresh}
            </Button>
          </div>

          {/* Model selector row: prev + full-width grouped select + next */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Button
              type="button"
              variant="secondary"
              size="md"
              aria-label={copy.prev}
              title={copy.prev}
              disabled={choices.length <= 1 || busy}
              onClick={() => stepChoice(-1)}
            >
              ‹
            </Button>
            <div className="min-w-0 flex-1">
              <Select
                value={selected}
                onChange={(e) => {
                  setNameEdited(false);
                  setSelected(e.target.value);
                }}
                aria-label={copy.modelSection}
                disabled={busy}
              >
                {coopanionModels.length > 0 && (
                  <optgroup label={copy.groupCoopanion}>
                    {coopanionModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {labelOf(m)} [{m.engine}]{m.installed ? "" : ` · ${copy.notInstalled}`}
                      </option>
                    ))}
                  </optgroup>
                )}
                {cubismModels.length > 0 && (
                  <optgroup label={copy.groupCubism}>
                    {cubismModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {labelOf(m)} [{m.engine}]{m.installed ? "" : ` · ${copy.notInstalled}`}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={copy.groupOther}>
                  <option value="custom">{copy.customOption}</option>
                  <option value="none">{copy.noneOption}</option>
                </optgroup>
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="md"
              aria-label={copy.next}
              title={copy.next}
              disabled={choices.length <= 1 || busy}
              onClick={() => stepChoice(1)}
            >
              ›
            </Button>
          </div>

          {/* Two-column preview stage + right details panel */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "204px minmax(0, 1fr)",
              gap: "20px",
              alignItems: "stretch",
              paddingTop: "4px",
            }}
          >
            {/* Left: large dotted-grid preview box */}
            <div
              data-preview-box
              style={{
                width: "204px",
                minHeight: "204px",
                border: "1px solid var(--ui-line)",
                borderRadius: "12px",
                backgroundColor: "var(--ui-inset)",
                backgroundImage:
                  "radial-gradient(rgba(148, 163, 184, 0.25) 1px, transparent 1px)",
                backgroundSize: "14px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "12px",
                overflow: "hidden",
              }}
            >
              {previewUrl && !imgBroken ? (
                <img
                  src={previewUrl}
                  alt={previewAlt}
                  onError={() => setImgBroken(true)}
                  style={{
                    maxWidth: "100%",
                    maxHeight: "180px",
                    width: "auto",
                    height: "auto",
                    objectFit: "contain",
                    display: "block",
                  }}
                />
              ) : (
                <span
                  className="text-xs text-fg-muted"
                  style={{ textAlign: "center", lineHeight: 1.5, padding: "8px" }}
                >
                  {previewPlaceholder}
                </span>
              )}
            </div>

            {/* Right: detail panel for built-in / custom / blank */}
            <div
              style={{
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              {activeBuiltin && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <h3 className="text-base font-semibold text-fg">
                          {labelOf(activeBuiltin)}
                        </h3>
                        <Badge tone="info">{activeBuiltin.engine}</Badge>
                      </div>
                      <Badge tone={activeBuiltin.installed ? "success" : "neutral"}>
                        {downloadingId === activeBuiltin.id
                          ? copy.downloading
                          : activeBuiltin.installed
                            ? copy.ready
                            : copy.notInstalled}
                      </Badge>
                    </div>
                    <p className="text-sm text-fg-muted">{activeBuiltin.description}</p>
                    {sourceMetaParts.length > 0 && (
                      <p className="text-xs text-fg-muted">{sourceMetaParts.join(" · ")}</p>
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "12px",
                      paddingTop: "4px",
                    }}
                  >
                    {!activeBuiltin.installed && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        disabled={busy}
                        loading={downloadingId === activeBuiltin.id}
                        onClick={() =>
                          void downloadBuiltin(activeBuiltin).catch((err) =>
                            toastError(err instanceof Error ? err.message : String(err)),
                          )
                        }
                      >
                        {copy.download}
                      </Button>
                    )}
                    {activeBuiltin.previewPageUrl && (
                      <a
                        href={activeBuiltin.previewPageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-fg-muted hover:text-fg"
                        style={{ textDecoration: "none" }}
                      >
                        {copy.officialPreview}
                      </a>
                    )}
                  </div>
                </>
              )}

              {selected === "custom" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                      <Badge tone="info">
                        {customEngine === "cubism" ? "Live2D Cubism 5" : "Coopanion"}
                      </Badge>
                      {customMsg && (
                        <span
                          className="truncate text-xs"
                          style={{
                            color: customValid
                              ? "var(--ui-fg-muted)"
                              : "var(--ui-tone-danger-fg, #dc2626)",
                          }}
                        >
                          {customMsg}
                        </span>
                      )}
                    </div>
                    <Badge tone={customValid ? "success" : "neutral"}>
                      {customValid ? copy.ready : copy.setFolder}
                    </Badge>
                  </div>

                  <div>
                    <FieldLabel htmlFor={engineSelectId}>{copy.engineLabel}</FieldLabel>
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
                    <FieldLabel htmlFor={folderInputId}>
                      {customEngine === "coopanion" ? copy.dirLabelCoopanion : copy.dirLabelCubism}
                    </FieldLabel>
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

                  {customEngine === "coopanion" && customChars.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <FieldLabel htmlFor={packInputId} block={false}>
                          {copy.characterLabel}
                        </FieldLabel>
                        {customChars.map((ch) => (
                          <Button
                            key={ch.id}
                            type="button"
                            size="xs"
                            variant={customPack === ch.id ? "primary" : "secondary"}
                            onClick={() => {
                              setCustomPack(ch.id);
                              setNameEdited(false);
                            }}
                          >
                            {labelOf(ch) ? `${labelOf(ch)} (${ch.id})` : ch.id}
                          </Button>
                        ))}
                      </div>
                      <Input
                        id={packInputId}
                        value={customPack}
                        onChange={(e) => setCustomPack(e.target.value)}
                        placeholder="whale"
                      />
                    </div>
                  )}
                </div>
              )}

              {selected === "none" && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "12px",
                    height: "100%",
                  }}
                >
                  <pre
                    className="text-xs text-fg"
                    style={{
                      margin: 0,
                      padding: "12px 14px",
                      borderRadius: "8px",
                      border: "1px solid var(--ui-line)",
                      backgroundColor: "var(--ui-inset)",
                      whiteSpace: "pre-wrap",
                      fontFamily: "inherit",
                      lineHeight: 1.5,
                    }}
                  >
                    {copy.agentPrompt}
                  </pre>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard?.writeText(copy.agentPrompt).then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1800);
                        });
                      }}
                    >
                      {copy.copyPrompt}
                    </Button>
                    {copied && <span className="text-xs text-fg-muted">{copy.copied}</span>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Card 2: Pet basic fields + submit */}
      <Card padding="none">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "16px" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "14px",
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

            <div>
              <FieldLabel htmlFor={areaSelectId}>{copy.areaLabel}</FieldLabel>
              <Select
                id={areaSelectId}
                value={area}
                disabled={busy}
                onChange={(e) => setArea(e.target.value)}
              >
                <option value="">{copy.inheritShared}</option>
                <option value="page">{copy.areas.page}</option>
                <option value="lower">{copy.areas.lower}</option>
                <option value="dock">{copy.areas.dock}</option>
                <option value="spot">{copy.areas.spot}</option>
              </Select>
            </div>

            <div>
              <FieldLabel htmlFor={talkSelectId}>{copy.talkLabel}</FieldLabel>
              <Select
                id={talkSelectId}
                value={talk}
                disabled={busy}
                onChange={(e) => setTalk(e.target.value)}
              >
                <option value="">{copy.inheritShared}</option>
                <option value="normal">{copy.talks.normal}</option>
                <option value="quiet">{copy.talks.quiet}</option>
                <option value="rare">{copy.talks.rare}</option>
                <option value="chatty">{copy.talks.chatty}</option>
              </Select>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <Button type="submit" variant="primary" size="md" disabled={busy} loading={submitting}>
              {submitting
                ? copy.creating
                : mode === "onboarding"
                  ? copy.submitFirst
                  : copy.submitNew}
            </Button>
            {onCancel && (
              <Button type="button" variant="ghost" size="md" disabled={busy} onClick={onCancel}>
                {copy.cancel}
              </Button>
            )}
            <span className="text-xs text-fg-muted">{summaryParts.join(" · ")}</span>
          </div>
        </form>
      </Card>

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
    </div>
  );
}
