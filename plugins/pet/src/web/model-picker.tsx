/** Shared appearance picker for setup, new pets and Settings. */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Button,
  Card,
  GlyphIcon,
  ICONS,
  Input,
  Link,
  Notice,
  Pill,
  RuledSection,
  Select,
  Text,
} from "@prismshadow/penguin-ui";
import { AppearanceGrid } from "./appearance-grid.js";
import { FolderPickerModal } from "./folder-picker.js";
import {
  CONTRIBUTIONS_API,
  ENGINE_META,
  MODELS_API,
  PLUGIN_CONFIG_API,
  ensureDriverAndDir,
  subscribePetStateUpdated,
  type CatalogModel,
  type DiscoveredChar,
} from "./model-client.js";
import { PenguinPreview } from "./penguin-preview.js";
import type { PanelFigureState, PetLanguage } from "./types.js";

export interface ResolvedModelFigure {
  figure: Record<string, unknown>;
  figureKey: string;
}

export interface ModelPickerHandle {
  resolveFigure(): Promise<ResolvedModelFigure | null>;
}

export interface ModelSelectionInfo {
  defaultName: string;
  summary: string;
  canResolve: boolean;
  needsDownload: boolean;
}

export interface ModelPickerProps {
  language: PetLanguage;
  mode: "create" | "settings";
  projectId?: string;
  activeFigure?: PanelFigureState;
  activeDisplayName?: string;
  disabled?: boolean;
  onSelectionChange?: (info: ModelSelectionInfo) => void;
  onBusyChange?: (busy: boolean) => void;
  onApplyFigure?: (figure: Record<string, unknown>) => Promise<void> | void;
  children?: ReactNode;
}

const PENGUIN = {
  driver: "builtin",
  modelId: "penguin",
  characterName: "Penguin",
  characterNameZh: "小企鹅",
} as const;

const COPY = {
  zh: {
    modelSection: "模型",
    appearanceSection: "形象",
    refresh: "刷新",
    loading: "正在检查可用模型…",
    prev: "上一个模型",
    next: "下一个模型",
    builtin: "内置",
    builtinNote: "无需下载，随时可以陪在你身边。",
    usePenguin: "改用小企鹅",
    customOption: "使用本地模型目录…",
    noneOption: "暂不显示形象",
    noneNote: "桌面上将不显示宠物。你可以随时在设置中选择形象。",
    ready: "已就绪",
    notInstalled: "未下载",
    installed: "已安装",
    needsDownload: "需下载",
    custom: "自定义",
    localFolder: "本地目录",
    noFigure: "无形象",
    hidden: "桌面隐藏",
    downloading: "下载中…",
    download: "下载",
    downloadAndUse: "下载并应用",
    apply: "应用",
    applying: "正在应用…",
    applied: "当前",
    officialPreview: "官方预览",
    previewWaitDownload: "下载后可预览",
    previewNone: "暂无预览图",
    engineLabel: "渲染引擎",
    dirLabelCoopanion: "模型目录 (web/)",
    dirLabelCubism: "模型目录",
    folderPlaceholder: "输入或浏览模型目录",
    browse: "浏览…",
    load: "校验",
    checking: "正在校验…",
    checked: "目录校验通过",
    characterLabel: "角色",
    trusted: "仅选择可信目录。更改模型目录会影响使用该引擎的其他宠物。",
    errInvalidFolder: "无法读取模型，请检查目录和渲染引擎。",
    defaultPetName: "宠物",
    catalogError: "模型列表加载失败。你仍可使用内置小企鹅。",
    unavailable: "此模型不可用，请刷新或选择其他形象。",
    driverUnknown: "无法确认驱动状态，请刷新后重试。",
    driverNeeded: "使用此形象时将尝试安装对应的驱动。",
    driverLoading: "正在配置驱动…",
    driverError: "驱动未就绪，请检查插件和模型目录后重试。",
    downloadError: "模型下载失败，请检查网络后重试。",
    applyError: "未能应用形象，请重试。",
  },
  en: {
    modelSection: "Model",
    appearanceSection: "Appearance",
    refresh: "Refresh",
    loading: "Checking available models…",
    prev: "Previous model",
    next: "Next model",
    builtin: "Built in",
    builtinNote: "Ready to join you on your desktop. No download needed.",
    usePenguin: "Use Penguin",
    customOption: "Use my own model folder…",
    noneOption: "Hide figure",
    noneNote:
      "Your pet will be hidden on the desktop. Choose an appearance in Settings at any time.",
    ready: "Ready",
    notInstalled: "Not downloaded",
    installed: "Installed",
    needsDownload: "Needs download",
    custom: "Custom",
    localFolder: "Local folder",
    noFigure: "No figure",
    hidden: "Hidden on desktop",
    downloading: "Downloading…",
    download: "Download",
    downloadAndUse: "Download & apply",
    apply: "Apply",
    applying: "Applying…",
    applied: "Active",
    officialPreview: "Official preview",
    previewWaitDownload: "Download to preview",
    previewNone: "No preview available",
    engineLabel: "Engine",
    dirLabelCoopanion: "Model folder (web/)",
    dirLabelCubism: "Model folder",
    folderPlaceholder: "Enter or browse for a model folder",
    browse: "Browse…",
    load: "Check",
    checking: "Checking…",
    checked: "Folder verified",
    characterLabel: "Character",
    trusted: "Choose a trusted folder. Changing it affects other pets using this engine.",
    errInvalidFolder: "Couldn’t load the model. Check the folder and engine.",
    defaultPetName: "Pet",
    catalogError: "Couldn’t load the model list. The built-in Penguin is still available.",
    unavailable: "Model unavailable. Refresh or choose another appearance.",
    driverUnknown: "Couldn’t check the driver. Refresh to try again.",
    driverNeeded: "We’ll try to install the driver when you use this appearance.",
    driverLoading: "Setting up driver…",
    driverError: "Driver unavailable. Check the plugin and model folder, then try again.",
    downloadError: "Download failed. Check your connection and try again.",
    applyError: "Couldn’t apply this appearance. Try again.",
  },
} as const;

type Engine = CatalogModel["engineId"];

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function readModels() {
  const { models } = await readJson<{ models: CatalogModel[] }>(MODELS_API);
  return models.filter((m) => m.engineId === "coopanion" || m.engineId === "cubism");
}

async function readModules() {
  const { modules } = await readJson<{ modules: string[] }>(CONTRIBUTIONS_API);
  return new Set(modules.map(String));
}

function driverRunning(engine: Engine, modules: ReadonlySet<string> | null) {
  return modules?.has(ENGINE_META[engine].serverModule) ?? false;
}

function localThumbnail(model?: CatalogModel) {
  return model?.installed && model.hasLocalThumb
    ? `${MODELS_API}/preview?model=${encodeURIComponent(model.id)}`
    : "";
}

function activeChoice(figure?: PanelFigureState) {
  if (figure?.driver === "none") return "none";
  if (figure?.driver === PENGUIN.driver) return PENGUIN.modelId;
  if (figure?.modelId) return figure.modelId;
  if (
    figure?.driver === ENGINE_META.cubism.driver ||
    figure?.driver === ENGINE_META.coopanion.driver
  ) {
    return "custom";
  }
  return undefined;
}

export const ModelPicker = forwardRef<ModelPickerHandle, ModelPickerProps>(
  function ModelPicker(props, ref) {
    // Reset drafts when switching pets/figures, never on a background catalog refresh.
    const figure = props.activeFigure;
    const key = JSON.stringify([figure?.driver, figure?.modelId, figure?.pack, figure?.rev]);
    return <Picker key={key} {...props} ref={ref} />;
  },
);

const Picker = forwardRef<ModelPickerHandle, ModelPickerProps>(function Picker(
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
    children,
  },
  ref,
) {
  const copy = COPY[language] ?? COPY.zh;
  const isSettings = mode === "settings";
  const penguin = language === "zh" ? PENGUIN.characterNameZh : PENGUIN.characterName;
  const labelOf = (item: { name: string; nameZh?: string }) =>
    language === "zh" ? item.nameZh || item.name : item.name;

  const [models, setModels] = useState<CatalogModel[]>([]);
  const [modules, setModules] = useState<ReadonlySet<string> | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState<"checking" | "downloading" | "driverLoading" | null>(null);
  const [applying, setApplying] = useState(false);
  const [brokenImage, setBrokenImage] = useState("");
  const [previewRevision, setPreviewRevision] = useState(0);
  const catalogSeq = useRef(0);
  const busy = disabled || applying || working !== null;

  const loadCatalog = useCallback(
    async ({ modelsOnly = false } = {}) => {
      const seq = ++catalogSeq.current;
      setRefreshing(true);
      const [list, running] = await Promise.all([
        readModels().catch(() => null),
        modelsOnly ? null : readModules().catch(() => null),
      ]);
      if (seq !== catalogSeq.current) return;
      setRefreshing(false);
      setCatalogError(!list);
      if (list) setModels(list);
      if (modelsOnly) return;
      setModules(running);
      if (!isSettings) {
        const ready = list?.find(
          (m) => m.installed && m.localDir && driverRunning(m.engineId, running),
        );
        // Only the first response may supply a default. User choices always take precedence.
        setSelection((prev) => prev ?? ready?.id ?? PENGUIN.modelId);
      }
    },
    [isSettings],
  );

  useEffect(() => {
    void loadCatalog();
    const unsubscribe = subscribePetStateUpdated(({ catalogChanged }) => {
      if (catalogChanged !== false) void loadCatalog();
    });
    return () => {
      catalogSeq.current++;
      unsubscribe();
    };
  }, [loadCatalog]);

  const active = activeChoice(activeFigure);
  const selected = selection ?? active ?? PENGUIN.modelId;
  const builtin = selected === PENGUIN.modelId;
  const custom = selected === "custom";
  const hidden = selected === "none";
  const model = models.find((item) => item.id === selected);
  const missing = !builtin && !custom && !hidden && !model;
  const needsDownload = !!model && !model.installed;
  const choices = [PENGUIN.modelId, ...models.map((m) => m.id), "custom", "none"];
  const choose = (value: string) => {
    setError("");
    setSelection(value);
  };
  const stepChoice = (delta: number) => {
    const idx = choices.indexOf(selected);
    choose(choices[(Math.max(idx, 0) + delta + choices.length) % choices.length]!);
  };

  const [customEngine, setCustomEngine] = useState<Engine>(
    activeFigure?.driver === ENGINE_META.cubism.driver ? "cubism" : "coopanion",
  );
  const [customDir, setCustomDir] = useState<string>();
  const [customPack, setCustomPack] = useState(activeFigure?.pack ?? "");
  const [customChars, setCustomChars] = useState<DiscoveredChar[]>([]);
  const [customModelName, setCustomModelName] = useState("");
  const [customValid, setCustomValid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Read admin configuration only when a local folder is actually requested.
  useEffect(() => {
    if (!custom || customDir !== undefined) return;
    let cancelled = false;
    const meta = ENGINE_META[customEngine];
    void readJson<{ plugins: Array<{ name: string; values?: Record<string, unknown> }> }>(
      PLUGIN_CONFIG_API,
    )
      .then(({ plugins }) => {
        const dir = plugins.find((p) => p.name === meta.configGroup)?.values?.[meta.dirKey];
        if (!cancelled && typeof dir === "string") setCustomDir((prev) => prev ?? dir);
      })
      .catch(() => {
        // Config may be inaccessible. Manual entry and the folder browser still work.
      });
    return () => {
      cancelled = true;
    };
  }, [custom, customDir, customEngine]);

  const changeFolder = (dir?: string) => {
    setError("");
    setCustomDir(dir);
    setCustomPack("");
    setCustomChars([]);
    setCustomModelName("");
    setCustomValid(false);
  };

  const engine = custom ? customEngine : model?.engineId;
  const hasDriver = engine && driverRunning(engine, modules);
  const current =
    isSettings &&
    active === selected &&
    (builtin || hidden || (model?.installed && hasDriver && model.driver === activeFigure?.driver));
  const canResolve =
    builtin || hidden || (!!modules && (custom ? !!customDir?.trim() : !!model && !catalogError));
  const character = customChars.find((ch) => ch.id === customPack);
  const defaultName = builtin
    ? penguin
    : model
      ? labelOf(model)
      : custom
        ? character
          ? labelOf(character)
          : customModelName || customPack || (customEngine === "cubism" ? "Live2D" : "Coopanion")
        : copy.defaultPetName;
  const summary = model
    ? `${defaultName} · ${model.engine}`
    : hidden
      ? copy.noneOption
      : defaultName;

  useEffect(() => {
    onBusyChange?.(applying || working !== null);
  }, [applying, working, onBusyChange]);

  useEffect(() => {
    onSelectionChange?.({ defaultName, summary, canResolve, needsDownload });
  }, [defaultName, summary, canResolve, needsDownload, onSelectionChange]);

  const inspectCustom = async (dir = customDir, pack = customPack) => {
    setWorking("checking");
    setError("");
    setCustomValid(false);
    try {
      const res = await fetch(`${MODELS_API}/inspect`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dir: dir?.trim(), engine: customEngine }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        dir?: string;
        modelName?: string;
        characters?: DiscoveredChar[];
      };
      const chars = data.characters ?? [];
      const ch = chars.find((item) => item.id === pack) ?? chars[0];
      if (!res.ok || !data.valid || !data.dir || (customEngine === "coopanion" && !ch)) {
        throw new Error(copy.errInvalidFolder);
      }
      setCustomDir(data.dir);
      setCustomChars(chars);
      setCustomPack(ch?.id ?? "");
      setCustomModelName(data.modelName ?? "");
      setCustomValid(true);
      return { dir: data.dir, ch, modelName: data.modelName };
    } catch {
      setCustomChars([]);
      setError(copy.errInvalidFolder);
      return null;
    } finally {
      setWorking(null);
    }
  };

  const downloadModel = async (item: CatalogModel) => {
    setWorking("downloading");
    setError("");
    try {
      const response = await fetch(`${MODELS_API}/${encodeURIComponent(item.id)}/download`, {
        method: "POST",
        credentials: "same-origin",
      });
      const { model: downloaded } = (await response.json()) as { model?: CatalogModel };
      if (
        !response.ok ||
        downloaded?.id !== item.id ||
        !downloaded.installed ||
        !downloaded.localDir
      ) {
        throw new Error(copy.downloadError);
      }
      setModels((prev) => prev.map((m) => (m.id === item.id ? downloaded : m)));
      // A pack can install sibling models. prepareDriver reads modules after installation.
      void loadCatalog({ modelsOnly: true });
      return downloaded.localDir;
    } catch {
      setError(copy.downloadError);
      return null;
    } finally {
      setWorking(null);
    }
  };

  const prepareDriver = async (engineId: Engine, dir: string) => {
    if (!modules) return false;
    setWorking("driverLoading");
    try {
      await ensureDriverAndDir(engineId, dir, modules, projectId);
      const running = await readModules();
      setModules(running);
      if (!driverRunning(engineId, running)) throw new Error(copy.driverError);
      return true;
    } catch {
      setError(copy.driverError);
      void loadCatalog();
      return false;
    } finally {
      setWorking(null);
    }
  };

  const resolveFigure = async (): Promise<ResolvedModelFigure | null> => {
    setError("");
    if (!canResolve || busy) return null;
    setSelection(selected);
    if (builtin) {
      return { figure: { ...PENGUIN, rev: Date.now() }, figureKey: PENGUIN.modelId };
    }
    if (hidden) {
      return { figure: { driver: "none", rev: Date.now() }, figureKey: "none" };
    }
    if (custom) {
      const inspected = await inspectCustom();
      if (!inspected) return null;
      const { dir, ch, modelName } = inspected;
      if ((customValid || customPack) && customPack !== (ch?.id ?? "")) {
        setError(copy.unavailable);
        return null;
      }
      if (!(await prepareDriver(customEngine, dir))) return null;
      const driver = ENGINE_META[customEngine].driver;
      const characterName = ch?.name || modelName || ch?.id;
      return {
        figure: {
          driver,
          rev: Date.now(),
          ...(ch?.id ? { pack: ch.id } : {}),
          ...(characterName ? { characterName } : {}),
          ...(ch?.nameZh ? { characterNameZh: ch.nameZh } : {}),
          ...(ch?.description ? { characterAbout: ch.description } : {}),
        },
        figureKey: ch?.id ? `${driver}:${ch.id}` : driver,
      };
    }
    if (!model) return null;

    let dir: string | null;
    if (model.installed) {
      // A cleanup in another tab may have removed the assets since the preview loaded.
      setWorking("checking");
      const list = await readModels().catch(() => null);
      setWorking(null);
      const fresh = list?.find((m) => m.id === model.id && m.installed);
      if (!fresh?.localDir) {
        if (list) setModels(list);
        setError(copy.unavailable);
        return null;
      }
      dir = fresh.localDir;
    } else {
      dir = await downloadModel(model);
    }
    if (!dir || !(await prepareDriver(model.engineId, dir))) return null;
    return {
      figure: {
        driver: model.driver,
        modelId: model.id,
        characterName: model.name,
        ...(model.nameZh ? { characterNameZh: model.nameZh } : {}),
        characterAbout: model.description,
        rev: Date.now(),
        ...(model.pack ? { pack: model.pack } : {}),
      },
      figureKey: model.id,
    };
  };

  useImperativeHandle(ref, () => ({ resolveFigure }));

  const applyInSettings = async () => {
    if (!onApplyFigure || busy) return;
    setApplying(true);
    try {
      const resolved = await resolveFigure();
      if (resolved) await onApplyFigure(resolved.figure);
    } catch {
      setError(copy.applyError);
    } finally {
      setApplying(false);
    }
  };

  let previewUrl = localThumbnail(model);
  if (custom && customValid && customDir && character?.hasLocalThumb) {
    const query = new URLSearchParams({ dir: customDir, pack: customPack });
    previewUrl = `${MODELS_API}/preview?${query}`;
  }
  const previewPlaceholder = hidden
    ? copy.noneOption
    : missing && refreshing
      ? copy.loading
      : model?.engineId === "coopanion" && needsDownload
        ? copy.previewWaitDownload
        : copy.previewNone;
  const license =
    language === "zh" && model?.licenseNote === "AGPL-3.0 (code) · third-party art"
      ? "AGPL-3.0（代码） · 第三方美术素材"
      : model?.licenseNote;
  const source = [model?.sourceLabel, license].filter(Boolean).join(" · ");
  const status = working ? copy[working] : refreshing ? copy.loading : "";
  const driverHint =
    engine && !hasDriver && !refreshing ? (modules ? copy.driverNeeded : copy.driverUnknown) : "";
  const showFallback = !builtin && !hidden && (error || driverHint || missing || catalogError);
  const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 } as const;

  const card = (
    <Card padding="md" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
      <div style={{ ...row, gap: 16, alignItems: "stretch" }}>
        {isSettings && (
          <div
            data-preview-box
            style={{
              flex: "1 1 8rem",
              display: "grid",
              placeItems: "center",
              minHeight: 128,
              minWidth: 0,
              padding: 12,
              textAlign: "center",
              borderRadius: 12,
              border: "1px solid var(--ui-line-muted)",
              backgroundColor: "var(--ui-surface-muted)",
              overflow: "hidden",
            }}
          >
            {builtin ? (
              <PenguinPreview size={100} />
            ) : previewUrl && brokenImage !== previewUrl ? (
              <img
                key={previewUrl}
                src={previewUrl}
                alt={defaultName}
                onError={() => setBrokenImage(previewUrl)}
                style={{
                  maxWidth: "100%",
                  maxHeight: 108,
                  objectFit: "contain",
                  alignSelf: "end",
                  marginBottom: -12,
                }}
              />
            ) : (
              <Text variant="caption">{previewPlaceholder}</Text>
            )}
          </div>
        )}

        <div
          style={{
            flex: "3 1 18rem",
            minWidth: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            gap: 10,
            alignContent: "center",
            overflowWrap: "anywhere",
          }}
        >
          <div style={{ ...row, justifyContent: "space-between" }}>
            <Text variant="label">{isSettings ? copy.modelSection : copy.appearanceSection}</Text>
            <div style={row}>
              <span role="status">{status && <Text variant="caption">{status}</Text>}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={copy.refresh}
                title={copy.refresh}
                disabled={refreshing || busy}
                onClick={() => {
                  setError("");
                  setBrokenImage("");
                  setPreviewRevision((revision) => revision + 1);
                  void loadCatalog();
                }}
              >
                <GlyphIcon d={ICONS.refresh} size={13} />
              </Button>
            </div>
          </div>
          {isSettings ? (
            <div
              style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", gap: 6 }}
            >
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={copy.prev}
                title={copy.prev}
                disabled={busy}
                onClick={() => stepChoice(-1)}
              >
                <GlyphIcon d={ICONS.chevronLeft} size={14} />
              </Button>
              <Select
                size="sm"
                value={selected}
                onChange={(e) => choose(e.target.value)}
                aria-label={copy.modelSection}
                disabled={busy}
              >
                <option value={PENGUIN.modelId}>{`${penguin} · ${copy.builtin}`}</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${labelOf(m)} [${m.engine}]${m.installed ? "" : " · " + copy.notInstalled}`}
                  </option>
                ))}
                {missing && (
                  <option disabled value={selected}>
                    {activeDisplayName || selected}
                  </option>
                )}
                <option value="custom">{copy.customOption}</option>
                <option value="none">{copy.noneOption}</option>
              </Select>
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={copy.next}
                title={copy.next}
                disabled={busy}
                onClick={() => stepChoice(1)}
              >
                <GlyphIcon d={ICONS.chevronRight} size={14} />
              </Button>
            </div>
          ) : (
            <AppearanceGrid
              key={previewRevision}
              label={copy.appearanceSection}
              selected={selected}
              disabled={busy}
              onChoose={choose}
              items={[
                { id: PENGUIN.modelId, name: penguin, status: copy.builtin },
                ...models.map((item) => ({
                  id: item.id,
                  name: labelOf(item),
                  engine: item.engine,
                  thumbnail: localThumbnail(item),
                  needsDownload: !item.installed,
                  status: item.installed
                    ? copy.installed
                    : selected === item.id && working === "downloading"
                      ? copy.downloading
                      : copy.needsDownload,
                })),
                {
                  id: "custom",
                  name: copy.custom,
                  status: custom && customValid ? defaultName : copy.localFolder,
                  thumbnail: custom ? previewUrl : "",
                },
                { id: "none", name: copy.noFigure, status: copy.hidden },
              ]}
            />
          )}

          {(builtin || hidden) && (
            <Text variant="small">{builtin ? copy.builtinNote : copy.noneNote}</Text>
          )}
          {model && (
            <>
              <div style={row}>
                {!isSettings ? (
                  <Text variant="label">{summary}</Text>
                ) : needsDownload ? (
                  <Pill>{copy.notInstalled}</Pill>
                ) : hasDriver && !current && !catalogError && !error ? (
                  <Pill tone="success">{copy.ready}</Pill>
                ) : null}
                {needsDownload && !isSettings && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    loading={working === "downloading"}
                    leading={<GlyphIcon d={ICONS.download} size={13} />}
                    onClick={() => void downloadModel(model)}
                  >
                    {copy.download}
                  </Button>
                )}
                {model.previewPageUrl && (
                  <Link href={model.previewPageUrl} external variant="standalone">
                    {copy.officialPreview}
                  </Link>
                )}
              </div>
              {source && <Text variant="caption">{source}</Text>}
            </>
          )}

          {custom && (
            <>
              <Select
                label={copy.engineLabel}
                size="sm"
                disabled={busy}
                value={customEngine}
                onChange={(e) => {
                  setCustomEngine(e.target.value === "cubism" ? "cubism" : "coopanion");
                  changeFolder();
                }}
              >
                <option value="coopanion">Coopanion</option>
                <option value="cubism">Live2D Cubism 5</option>
              </Select>
              <Input
                label={customEngine === "coopanion" ? copy.dirLabelCoopanion : copy.dirLabelCubism}
                size="sm"
                disabled={busy}
                value={customDir ?? ""}
                onChange={(e) => changeFolder(e.target.value)}
                placeholder={copy.folderPlaceholder}
                hint={copy.trusted}
              />
              <div style={row}>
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
                  disabled={busy || !customDir?.trim()}
                  onClick={() => void inspectCustom()}
                >
                  {copy.load}
                </Button>
                {customValid && <Pill tone="success">{copy.checked}</Pill>}
              </div>
              {customChars.length > 0 && (
                <Select
                  size="sm"
                  label={copy.characterLabel}
                  disabled={busy}
                  value={customPack}
                  onChange={(e) => setCustomPack(e.target.value)}
                >
                  {customChars.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.id ? `${labelOf(ch)} (${ch.id})` : labelOf(ch)}
                    </option>
                  ))}
                </Select>
              )}
            </>
          )}

          {!refreshing && catalogError && <Text variant="caption">{copy.catalogError}</Text>}
          {!refreshing && missing && !catalogError && (
            <Text variant="small">{copy.unavailable}</Text>
          )}
          {driverHint && !error && <Text variant="small">{driverHint}</Text>}
          {error && <Notice tone="danger">{error}</Notice>}
          {(isSettings || showFallback) && (
            <div style={row}>
              {current && !applying ? (
                <Pill tone="success">{copy.applied}</Pill>
              ) : (
                isSettings && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={busy || !canResolve || !onApplyFigure}
                    loading={applying}
                    onClick={() => void applyInSettings()}
                  >
                    {applying ? copy.applying : needsDownload ? copy.downloadAndUse : copy.apply}
                  </Button>
                )
              )}
              {showFallback && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => choose(PENGUIN.modelId)}
                >
                  {copy.usePenguin}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
      {children}
      {pickerOpen && (
        <FolderPickerModal
          open
          language={language}
          initialPath={customDir}
          projectId={projectId}
          onClose={() => setPickerOpen(false)}
          onSelect={(dir) => {
            changeFolder(dir);
            void inspectCustom(dir, "");
          }}
        />
      )}
    </Card>
  );

  if (!isSettings) return card;
  return (
    <RuledSection
      title={copy.appearanceSection}
      actions={activeDisplayName ? <Pill>{activeDisplayName}</Pill> : undefined}
    >
      {card}
    </RuledSection>
  );
});
