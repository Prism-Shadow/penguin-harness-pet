import { live2DId } from "./contract.js";
/**
 * Shared Live2D / Coopanion model picker (`ModelPicker`) reused by both `PetCreatorForm`
 * (onboarding & "+ New pet") and `AppearanceCard` (Settings tab). Single source of truth for
 * catalog loading, prev/next stepping, local folder inspection, on-demand download, driver
 * enablement, and dotted-grid character preview.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Button,
  Card,
  Field,
  GlyphIcon,
  Heading,
  ICONS,
  Input,
  Link,
  Notice,
  Pill,
  RuledSection,
  Select,
  Text,
  toastError,
} from "@prismshadow/penguin-ui";
import { FolderPickerModal } from "./folder-picker.js";
import {
  CONTRIBUTIONS_API,
  ENGINE_META,
  MODELS_API,
  PLUGIN_CONFIG_API,
  ensureDriverAndDir,
  type CatalogModel,
  type DiscoveredChar,
} from "./model-client.js";
import type { PanelFigureState, PetLanguage } from "./types.js";

export interface ResolvedModelFigure {
  figure: Record<string, unknown>;
  figureKey: string;
}

export interface ModelPickerHandle {
  /** Ensures driver & model download/validation, returning the resolved figure or null on error. */
  resolveFigure(): Promise<ResolvedModelFigure | null>;
}

export interface ModelSelectionInfo {
  defaultName: string;
  summary: string;
}

const COPY = {
  zh: {
    modelSection: "模型",
    appearanceSection: "形象",
    refresh: "刷新",
    prev: "上一个模型",
    next: "下一个模型",
    customOption: "使用本地模型目录…",
    noneOption: "暂不显示形象",
    noneNote: "暂不在桌面显示形象，稍后可随时在「设置」中启用。",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    download: "下载",
    downloadAndUse: "下载并应用",
    apply: "应用",
    applied: "当前",
    officialPreview: "官方预览",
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
    errInvalidFolder: "请先选择有效的本地模型目录",
    defaultPetName: "宠物",
  },
  en: {
    modelSection: "Model",
    appearanceSection: "Appearance",
    refresh: "Refresh",
    prev: "Previous model",
    next: "Next model",
    customOption: "Use my own model folder…",
    noneOption: "Hide figure",
    noneNote: "No desktop figure shown yet. You can enable one later in Settings.",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    download: "Download",
    downloadAndUse: "Download & apply",
    apply: "Apply",
    applied: "Active",
    officialPreview: "Official preview",
    previewWaitDownload: "Preview is not available until download.",
    previewNone: "No preview image.",
    setFolder: "Set folder",
    engineLabel: "Engine",
    dirLabelCoopanion: "Folder (web/)",
    dirLabelCubism: "Model folder",
    folderPlaceholder: "/path/to/model",
    browse: "Browse…",
    load: "Check",
    characterLabel: "Character",
    errInvalidFolder: "Choose a valid local model folder",
    defaultPetName: "Pet",
  },
} as const;

export interface ModelPickerProps {
  language: PetLanguage;
  mode: "create" | "settings";
  projectId?: string;
  /** Active figure in settings mode (used to preselect & compute `Active` state). */
  activeFigure?: PanelFigureState;
  /** Label shown in settings section header (e.g. current character display name). */
  activeDisplayName?: string;
  /** Disables controls while an outer form is submitting. */
  disabled?: boolean;
  /** Fired whenever the chosen model changes (create mode uses this for default pet name & summary). */
  onSelectionChange?: (info: ModelSelectionInfo) => void;
  /** Fired when busy state changes (downloading / applying). */
  onBusyChange?: (busy: boolean) => void;
  /** Settings mode: applies the chosen figure directly (awaited while busy). */
  onApplyFigure?: (figure: Record<string, unknown>) => Promise<void> | void;
}

export const ModelPicker = forwardRef<ModelPickerHandle, ModelPickerProps>(function ModelPicker(
  {
    language,
    mode,
    projectId,
    activeFigure,
    activeDisplayName,
    disabled = false,
    onSelectionChange,
    onBusyChange,
    onApplyFigure,
  },
  ref,
) {
  const copy = COPY[language] ?? COPY.zh;
  const packInputId = useId();

  const [models, setModels] = useState<CatalogModel[]>([]);
  const [runningModules, setRunningModules] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState<string>("");
  const [customEngine, setCustomEngine] = useState<"coopanion" | "cubism">("coopanion");
  const [customDir, setCustomDir] = useState("");
  const [customPack, setCustomPack] = useState("");
  const [customChars, setCustomChars] = useState<DiscoveredChar[]>([]);
  const [customMsg, setCustomMsg] = useState<string | null>(null);
  const [customValid, setCustomValid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const inspectSeqRef = useRef(0);

  const labelOf = useCallback(
    (item: { name: string; nameZh?: string }) =>
      language === "zh" ? item.nameZh || item.name : item.name,
    [language],
  );

  const loadCatalog = useCallback(async () => {
    setRefreshing(true);
    try {
      const [modelsRes, contribRes, cfgRes] = await Promise.all([
        fetch(MODELS_API, { credentials: "same-origin" }),
        fetch(CONTRIBUTIONS_API, { credentials: "same-origin" }),
        fetch(PLUGIN_CONFIG_API, { credentials: "same-origin" }),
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
      const dirByGroup = new Map<string, Record<string, unknown>>();
      if (cfgRes.ok) {
        const data = (await cfgRes.json()) as {
          plugins?: Array<{ name?: string; values?: Record<string, unknown> }>;
        };
        for (const group of data.plugins ?? []) {
          if (group.name) dirByGroup.set(group.name, group.values ?? {});
        }
      }

      const coopDir = String(dirByGroup.get(ENGINE_META.coopanion.configGroup)?.packDir ?? "");
      if (mode === "settings" && activeFigure) {
        if (activeFigure.driver === "none") {
          setSelected("none");
        } else if (activeFigure.modelId && list.some((m) => m.id === activeFigure.modelId)) {
          setSelected(activeFigure.modelId);
        } else if (live2DId(String(activeFigure.driver)) === ENGINE_META.cubism.driver) {
          setCustomEngine("cubism");
          setCustomDir(String(dirByGroup.get(ENGINE_META.cubism.configGroup)?.modelDir ?? ""));
          setSelected("custom");
        } else if (live2DId(String(activeFigure.driver)) === ENGINE_META.coopanion.driver) {
          const match = list.find((m) => m.pack && m.pack === activeFigure.pack);
          if (match) {
            setSelected(match.id);
          } else {
            setCustomEngine("coopanion");
            setCustomDir(coopDir);
            setCustomPack(activeFigure.pack ?? "");
            setSelected("custom");
          }
        } else if (list.length > 0) {
          setSelected(list[0]!.id);
        } else {
          setSelected("none");
        }
      } else {
        if (coopDir && !customDir) setCustomDir(coopDir);
        setSelected((prev) => {
          if (prev) return prev;
          const installed = list.find((m) => m.installed);
          return installed?.id ?? list[0]?.id ?? "none";
        });
      }
    } catch {
      setSelected((prev) => prev || "none");
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync when active figure changes
  }, [mode, activeFigure?.driver, activeFigure?.modelId, activeFigure?.pack]);

  useEffect(() => {
    void loadCatalog();
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (
        ev.data &&
        typeof ev.data === "object" &&
        (ev.data as { type?: unknown }).type === "pet:state-updated"
      ) {
        void loadCatalog();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [loadCatalog]);

  const orderedModels = [
    ...models.filter((m) => m.engineId === "coopanion"),
    ...models.filter((m) => m.engineId === "cubism"),
  ];
  const choices = [...orderedModels.map((m) => m.id), "custom", "none"];
  const currentIdx = choices.indexOf(selected);
  const activeBuiltin = models.find((m) => m.id === selected) ?? null;

  const isCurrentActive =
    mode === "settings" &&
    ((selected === "none" && activeFigure?.driver === "none") ||
      (activeBuiltin !== null &&
        live2DId(String(activeFigure?.driver)) === activeBuiltin.driver &&
        (activeFigure?.modelId === activeBuiltin.id ||
          (activeBuiltin.pack !== undefined && activeFigure?.pack === activeBuiltin.pack))));

  const busy = disabled || applying || downloadingId !== null || selected === "";
  useEffect(() => {
    onBusyChange?.(applying || downloadingId !== null || selected === "");
  }, [applying, downloadingId, selected, onBusyChange]);

  useEffect(() => {
    if (!onSelectionChange) return;
    if (activeBuiltin) {
      const name = labelOf(activeBuiltin);
      onSelectionChange({ defaultName: name, summary: `${name} · ${activeBuiltin.engine}` });
    } else if (selected === "custom") {
      const ch = customChars.find((c) => c.id === customPack);
      const name = ch
        ? labelOf(ch)
        : customPack || (customEngine === "cubism" ? "Live2D" : "Coopanion");
      onSelectionChange({
        defaultName: name,
        summary: customEngine === "cubism" ? "Live2D Cubism 5" : customPack || "Coopanion",
      });
    } else if (selected === "none") {
      onSelectionChange({ defaultName: copy.defaultPetName, summary: copy.noneOption });
    }
  }, [
    activeBuiltin,
    selected,
    customChars,
    customPack,
    customEngine,
    labelOf,
    copy.defaultPetName,
    copy.noneOption,
    onSelectionChange,
  ]);

  const stepChoice = (delta: number) => {
    if (choices.length <= 1) return;
    const nextIdx = ((currentIdx < 0 ? 0 : currentIdx) + delta + choices.length) % choices.length;
    setSelected(choices[nextIdx]!);
  };

  const inspectCustom = async (
    dirOverride?: string,
  ): Promise<{
    valid: boolean;
    dir: string;
    chars: DiscoveredChar[];
    selectedPack: string;
    message?: string;
    modelName?: string;
    stale?: boolean;
  }> => {
    const seq = ++inspectSeqRef.current;
    const dir = (dirOverride ?? customDir).trim();
    if (!dir) {
      setCustomValid(false);
      setCustomMsg(copy.folderPlaceholder);
      return {
        valid: false,
        dir: "",
        chars: [],
        selectedPack: "",
        message: copy.folderPlaceholder,
      };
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
    const currentPack = customPack.trim();
    const selectedPack =
      customEngine === "coopanion"
        ? chars.length > 0 && !chars.some((c) => c.id === currentPack)
          ? chars[0]!.id
          : currentPack
        : "";
    if (seq !== inspectSeqRef.current) {
      return {
        valid: false,
        dir: resolvedDir,
        chars,
        selectedPack,
        stale: true,
      };
    }
    setCustomDir(resolvedDir);
    setCustomChars(chars);
    setCustomValid(Boolean(data.valid));
    setCustomMsg(data.message ?? null);
    if (customEngine === "coopanion" && selectedPack !== customPack) {
      setCustomPack(selectedPack);
    }
    return {
      valid: Boolean(data.valid),
      dir: resolvedDir,
      chars,
      selectedPack,
      ...(typeof data.message === "string" && data.message ? { message: data.message } : {}),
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
      await loadCatalog();
      return targetDir;
    } finally {
      setDownloadingId(null);
    }
  };

  const resolveFigure = async (): Promise<ResolvedModelFigure | null> => {
    if (selected === "none") {
      return { figure: { driver: "none", rev: Date.now() }, figureKey: "none" };
    }
    if (selected === "custom") {
      const inspected = await inspectCustom();
      if (inspected.stale) return null;
      if (!inspected.valid) {
        toastError(inspected.message || copy.errInvalidFolder);
        return null;
      }
      await ensureDriverAndDir(customEngine, inspected.dir, runningModules, projectId);
      const pack = inspected.selectedPack;
      const ch = inspected.chars.find((c) => c.id === pack);
      const characterName = ch?.name || inspected.modelName || pack || undefined;
      const characterNameZh = ch?.nameZh || undefined;
      return {
        figure: {
          driver: ENGINE_META[customEngine].driver,
          rev: Date.now(),
          ...(pack ? { pack } : {}),
          ...(characterName ? { characterName } : {}),
          ...(characterNameZh ? { characterNameZh } : {}),
          ...(ch?.description ? { characterAbout: ch.description } : {}),
        },
        figureKey: pack
          ? `${ENGINE_META[customEngine].driver}:${pack}`
          : ENGINE_META[customEngine].driver,
      };
    }
    if (activeBuiltin) {
      const targetDir = activeBuiltin.installed
        ? activeBuiltin.localDir
        : await downloadBuiltin(activeBuiltin);
      await ensureDriverAndDir(activeBuiltin.engineId, targetDir, runningModules, projectId);
      return {
        figure: {
          driver: activeBuiltin.driver,
          modelId: activeBuiltin.id,
          characterName: activeBuiltin.name,
          ...(activeBuiltin.nameZh ? { characterNameZh: activeBuiltin.nameZh } : {}),
          characterAbout: activeBuiltin.description,
          rev: Date.now(),
          ...(activeBuiltin.pack ? { pack: activeBuiltin.pack } : {}),
        },
        figureKey: activeBuiltin.id,
      };
    }
    return { figure: { driver: "none", rev: Date.now() }, figureKey: "none" };
  };

  useImperativeHandle(ref, () => ({ resolveFigure }));

  const applyInSettings = async () => {
    if (!onApplyFigure) return;
    setApplying(true);
    try {
      const resolved = await resolveFigure();
      if (resolved) await onApplyFigure(resolved.figure);
    } catch (err) {
      toastError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplying(false);
    }
  };

  // Preview image (supports both installed built-in and local Coopanion characters).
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

  const previewPx = mode === "create" ? 204 : 144;
  const sourceMetaParts = activeBuiltin
    ? [activeBuiltin.sourceLabel, activeBuiltin.licenseNote].filter(Boolean)
    : [];

  return (
    <RuledSection
      title={mode === "create" ? copy.modelSection : copy.appearanceSection}
      actions={
        mode === "settings" && activeDisplayName ? (
          <Pill>
            {currentIdx >= 0 && choices.length > 0
              ? `${activeDisplayName} · ${currentIdx + 1}/${choices.length}`
              : activeDisplayName}
          </Pill>
        ) : (
          <>
            {currentIdx >= 0 && choices.length > 0 && (
              <Text variant="caption" style={{ fontVariantNumeric: "tabular-nums" }}>
                {currentIdx + 1} / {choices.length}
              </Text>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leading={<GlyphIcon d={ICONS.refresh} size={13} />}
              disabled={refreshing || busy}
              onClick={() => void loadCatalog()}
            >
              {copy.refresh}
            </Button>
          </>
        )
      }
    >
      <Card padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label={copy.prev}
            title={copy.prev}
            disabled={choices.length <= 1 || busy}
            onClick={() => stepChoice(-1)}
          >
            <GlyphIcon d={ICONS.chevronLeft} size={14} />
          </Button>
          <div className="min-w-0 flex-1">
            <Select
              size="sm"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              aria-label={mode === "create" ? copy.modelSection : copy.appearanceSection}
              disabled={busy}
            >
              {orderedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {labelOf(m)} [{m.engine}]{m.installed ? "" : ` · ${copy.notInstalled}`}
                </option>
              ))}
              <option value="custom">{copy.customOption}</option>
              <option value="none">{copy.noneOption}</option>
            </Select>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label={copy.next}
            title={copy.next}
            disabled={choices.length <= 1 || busy}
            onClick={() => stepChoice(1)}
          >
            <GlyphIcon d={ICONS.chevronRight} size={14} />
          </Button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `${previewPx}px minmax(0, 1fr)`,
            gap: "18px",
            alignItems: "stretch",
          }}
        >
          <div
            data-preview-box
            className="flex items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-inset p-3"
            style={{
              width: `${previewPx}px`,
              minHeight: `${previewPx}px`,
              backgroundImage: "radial-gradient(rgba(148, 163, 184, 0.25) 1px, transparent 1px)",
              backgroundSize: "14px 14px",
            }}
          >
            {previewUrl && !imgBroken ? (
              <img
                src={previewUrl}
                alt={previewAlt}
                onError={() => setImgBroken(true)}
                style={{
                  maxWidth: "100%",
                  maxHeight: `${previewPx - 24}px`,
                  width: "auto",
                  height: "auto",
                  objectFit: "contain",
                  display: "block",
                }}
              />
            ) : (
              <Text variant="caption" className="px-2 text-center">
                {previewPlaceholder}
              </Text>
            )}
          </div>

          <div className="flex min-w-0 flex-col justify-between gap-3">
            {activeBuiltin && (
              <>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Heading level={3}>{labelOf(activeBuiltin)}</Heading>
                      <Pill tone="info">{activeBuiltin.engine}</Pill>
                    </div>
                    <Pill tone={activeBuiltin.installed ? "success" : "neutral"}>
                      {downloadingId === activeBuiltin.id
                        ? copy.downloading
                        : activeBuiltin.installed
                          ? copy.ready
                          : copy.notInstalled}
                    </Pill>
                  </div>
                  <Text variant="body" as="p" className="text-fg-muted">
                    {activeBuiltin.description}
                  </Text>
                  {sourceMetaParts.length > 0 && (
                    <Text variant="caption" as="p">
                      {sourceMetaParts.join(" · ")}
                    </Text>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {mode === "settings" ? (
                    <Button
                      type="button"
                      variant={isCurrentActive ? "secondary" : "primary"}
                      size="sm"
                      disabled={busy || isCurrentActive}
                      loading={applying || downloadingId === activeBuiltin.id}
                      onClick={() => void applyInSettings()}
                    >
                      {applying || downloadingId === activeBuiltin.id
                        ? copy.downloading
                        : isCurrentActive
                          ? copy.applied
                          : activeBuiltin.installed
                            ? copy.apply
                            : copy.downloadAndUse}
                    </Button>
                  ) : (
                    !activeBuiltin.installed && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leading={<GlyphIcon d={ICONS.download} size={13} />}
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
                    )
                  )}
                  {activeBuiltin.previewPageUrl && (
                    <Link
                      href={activeBuiltin.previewPageUrl}
                      external
                      variant="standalone"
                      className="text-sm"
                    >
                      {copy.officialPreview}
                    </Link>
                  )}
                </div>
              </>
            )}

            {selected === "custom" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Pill tone="info">
                    {customEngine === "cubism" ? "Live2D Cubism 5" : "Coopanion"}
                  </Pill>
                  <Pill tone={customValid ? "success" : "neutral"}>
                    {customValid ? copy.ready : copy.setFolder}
                  </Pill>
                </div>

                <Field label={copy.engineLabel}>
                  <Select
                    size="sm"
                    disabled={busy}
                    value={customEngine}
                    onChange={(e) => {
                      inspectSeqRef.current += 1;
                      setCustomEngine(e.target.value === "cubism" ? "cubism" : "coopanion");
                      setCustomChars([]);
                      setCustomValid(false);
                      setCustomMsg(null);
                    }}
                  >
                    <option value="coopanion">Coopanion</option>
                    <option value="cubism">Live2D Cubism 5</option>
                  </Select>
                </Field>

                <Field
                  label={
                    customEngine === "coopanion" ? copy.dirLabelCoopanion : copy.dirLabelCubism
                  }
                >
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <Input
                        size="sm"
                        disabled={busy}
                        value={customDir}
                        onChange={(e) => {
                          inspectSeqRef.current += 1;
                          setCustomDir(e.target.value);
                          setCustomValid(false);
                          setCustomMsg(null);
                        }}
                        placeholder={copy.folderPlaceholder}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      leading={<GlyphIcon d={ICONS.folder} size={13} />}
                      onClick={() => setPickerOpen(true)}
                    >
                      {copy.browse}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => void inspectCustom()}
                    >
                      {copy.load}
                    </Button>
                  </div>
                </Field>

                {customMsg && (
                  <Notice tone={customValid ? "success" : "danger"}>{customMsg}</Notice>
                )}

                {customEngine === "coopanion" && customChars.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Text variant="label" as="span">
                        {copy.characterLabel}
                      </Text>
                      {customChars.map((ch) => (
                        <Button
                          key={ch.id}
                          type="button"
                          size="xs"
                          disabled={busy}
                          variant={customPack === ch.id ? "primary" : "secondary"}
                          onClick={() => setCustomPack(ch.id)}
                        >
                          {labelOf(ch) ? `${labelOf(ch)} (${ch.id})` : ch.id}
                        </Button>
                      ))}
                    </div>
                    <Input
                      id={packInputId}
                      size="sm"
                      disabled={busy}
                      value={customPack}
                      onChange={(e) => setCustomPack(e.target.value)}
                      placeholder="whale"
                    />
                  </div>
                )}

                {mode === "settings" && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      loading={applying}
                      onClick={() => void applyInSettings()}
                    >
                      {copy.apply}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {selected === "none" && (
              <div className="flex flex-col justify-between gap-3">
                <Text variant="small" as="p" className="text-fg-muted">
                  {copy.noneNote}
                </Text>
                {mode === "settings" && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant={isCurrentActive ? "secondary" : "primary"}
                      size="sm"
                      disabled={busy || isCurrentActive}
                      onClick={() => void applyInSettings()}
                    >
                      {isCurrentActive ? copy.applied : copy.apply}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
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
    </RuledSection>
  );
});
