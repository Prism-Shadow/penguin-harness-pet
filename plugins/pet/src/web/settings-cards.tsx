/**
 * Settings cards shared by the pet's right-click settings dialog (`PetDialog`) and `/pet` page
 * (`PetPage`):
 *   - `AppearanceCard` — switch Live2D / Coopanion models with Prev/Next, dropdown, preview,
 *     on-demand download, or a custom local folder.
 *   - `AgentCard` — view and pick which Agent drives the pet's live conversation.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmModal,
  Input,
  PrefRow,
  Select,
  toastError,
  toastSuccess,
} from "@prismshadow/penguin-ui";
import { describeActiveCharacter, resolvePetAgent } from "./agent-chat.js";
import type { PanelState, PetLanguage } from "./types.js";

const STATE_API = "/api/plugins/@penguinharness/pet/state";
const MODELS_API = "/api/plugins/@penguinharness/pet/models";
const CONTRIBUTIONS_API = "/api/contributions";
const PLUGIN_CONFIG_API = "/api/admin/plugin-config";
const PROJECTS_API = "/api/projects";

interface CatalogModel {
  id: string;
  name: string;
  nameZh?: string;
  description: string;
  engine: "Coopanion" | "Live2D Cubism 5";
  engineId: "coopanion" | "cubism";
  driver: string;
  pack?: string;
  installed: boolean;
  hasLocalThumb: boolean;
  localDir: string;
}

interface DiscoveredChar {
  id: string;
  name: string;
  nameZh?: string;
  description: string;
  hasLocalThumb: boolean;
}

interface AgentOption {
  agentId: string;
  name: string;
}

const ENGINE_META = {
  coopanion: {
    driver: "@penguinharness/pet-live2d-coopanion",
    serverModule: "PetLive2dCoopanion",
    configGroup: "pet-live2d-coopanion",
    dirKey: "packDir",
  },
  cubism: {
    driver: "@penguinharness/pet-live2d-cubism",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
  },
} as const;

const COPY = {
  zh: {
    appearanceTitle: "Live2D 形象",
    appearanceSub: "切换内置角色或加载本地 Live2D 模型目录",
    prev: "上一个形象",
    next: "下一个形象",
    customOption: "使用本地模型目录",
    noneOption: "暂不显示形象",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    downloadAndUse: "下载并切换",
    apply: "应用形象",
    applied: "当前形象",
    engine: "渲染引擎",
    folder: "本地目录",
    folderPlaceholder: "输入模型目录绝对路径",
    load: "校验",
    character: "角色",
    noPreview: "下载后可预览",
    agentTitle: "对话 Agent",
    agentSub: "当前负责宠物对话与回应的 Agent",
    agentLabel: "当前 Agent",
    agentLoading: "读取中…",
    agentSwitch: "切换后会自动开启新对话会话",
    dangerTitle: "危险区域",
    dangerSub: "勾选要清理的数据项，清理后无法撤销",
    optChatLabel: "清除当前宠物对话绑定",
    optChatHint: "下次对话开启新会话，保留 Agent 历史记录",
    optStateLabel: (multi: boolean, name: string) =>
      multi ? `移除当前宠物（${name}）` : "重置宠物状态与存档",
    optStateHint: (multi: boolean) =>
      multi
        ? "仅移除这只宠物的状态与形象，保留共享金币、口粮和其他宠物"
        : "清空饱食度、口粮、金币、签到、形象昵称与当前形象",
    optSharedLabel: "重置全部宠物与共享数据",
    optSharedHint: "清空共享金币、口粮库存、签到记录、默认习惯及全部宠物存档",
    optDriverLabel: "清空 Live2D 驱动路径",
    optDriverHint: "清除 Coopanion 与 Cubism 保存的模型目录",
    optModelsLabel: "删除已下载的模型文件",
    optModelsHint: (count: number) =>
      count > 0
        ? `已下载 ${count} 个内置模型，删除后可随时重新下载`
        : "当前没有已下载的内置模型",
    selectAll: "全选",
    clearSelection: "取消全选",
    selectedSummary: (count: number) =>
      count > 0 ? `已选 ${count} 项` : "请勾选需要清理的项目",
    cleanBtn: (count: number) => (count > 0 ? `清理所选 (${count})` : "清理所选"),
    confirmTitle: "确认清理所选宠物数据？",
    confirmIntro: "以下项目将被立即清理且无法撤销：",
    confirmModelsPath: (root: string) => `模型目录：${root}`,
    confirmBtn: "确认清理",
    cancelBtn: "取消",
    cleanedToast: (count: number) => `已清理 ${count} 项宠物数据`,
  },
  en: {
    appearanceTitle: "Live2D Appearance",
    appearanceSub: "Switch built-in figures or load a local Live2D model folder",
    prev: "Previous model",
    next: "Next model",
    customOption: "Use local model folder",
    noneOption: "Hide figure",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    downloadAndUse: "Download & use",
    apply: "Apply",
    applied: "Active",
    engine: "Engine",
    folder: "Local folder",
    folderPlaceholder: "/path/to/model",
    load: "Load",
    character: "Character",
    noPreview: "Preview available after download",
    agentTitle: "Chat Agent",
    agentSub: "The Agent powering this pet's dialogue",
    agentLabel: "Active Agent",
    agentLoading: "Loading…",
    agentSwitch: "Switching starts a fresh chat session",
    dangerTitle: "Danger Zone",
    dangerSub: "Choose which local pet data to remove. Actions cannot be undone.",
    optChatLabel: "Clear this pet's chat link",
    optChatHint: "Starts a fresh chat next time; Agent history is kept",
    optStateLabel: (multi: boolean, name: string) =>
      multi ? `Remove this pet (${name})` : "Reset companion state",
    optStateHint: (multi: boolean) =>
      multi
        ? "Removes only this pet; shared coins, pantry, and other pets are kept"
        : "Clears fullness, treats, coins, check-ins, nicknames, and active figure",
    optSharedLabel: "Reset all pets & shared data",
    optSharedHint: "Clears shared coins, pantry, check-ins, default habits, and every pet",
    optDriverLabel: "Clear Live2D driver paths",
    optDriverHint: "Resets saved model folders for Coopanion and Cubism",
    optModelsLabel: "Delete downloaded models",
    optModelsHint: (count: number) =>
      count > 0
        ? `${count} built-in model(s) downloaded; can be downloaded again later`
        : "No built-in models downloaded",
    selectAll: "Select all",
    clearSelection: "Clear all",
    selectedSummary: (count: number) =>
      count > 0 ? `${count} selected` : "Select items to clean",
    cleanBtn: (count: number) => (count > 0 ? `Clean selected (${count})` : "Clean selected"),
    confirmTitle: "Clean selected pet data?",
    confirmIntro: "The following items will be cleared immediately and cannot be undone:",
    confirmModelsPath: (root: string) => `Models folder: ${root}`,
    confirmBtn: "Clean data",
    cancelBtn: "Cancel",
    cleanedToast: (count: number) => `Cleaned ${count} pet data item(s)`,
  },
} as const;

async function resolveDefaultProjectId(): Promise<string> {
  try {
    const res = await fetch(PROJECTS_API, { credentials: "same-origin" });
    if (!res.ok) return "default_project";
    const body = (await res.json()) as {
      projects?: Array<{ projectId?: string; id?: string }>;
    };
    const first = body.projects?.[0];
    return first?.projectId || first?.id || "default_project";
  } catch {
    return "default_project";
  }
}

async function ensureDriverAndDir(
  engineId: "coopanion" | "cubism",
  dir: string,
  runningModules: ReadonlySet<string>,
): Promise<void> {
  const meta = ENGINE_META[engineId];
  if (!runningModules.has(meta.serverModule)) {
    const projectId = await resolveDefaultProjectId();
    const installedUrl = `${PROJECTS_API}/${encodeURIComponent(projectId)}/plugins/installed`;
    // Prefer POST (this server's own plugin table) so drivers can be uninstalled cleanly via UI.
    const postRes = await fetch(installedUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ specifier: meta.driver }),
    });
    if (!postRes.ok) {
      let existing: string[] = [];
      const getRes = await fetch(installedUrl, { credentials: "same-origin" });
      if (getRes.ok) {
        const data = (await getRes.json()) as {
          plugins?: Array<{ specifier?: string; everywhere?: boolean }>;
        };
        existing = (data.plugins ?? [])
          .filter((p) => typeof p.specifier === "string" && p.everywhere === true)
          .map((p) => p.specifier!);
      }
      const nextList = existing.includes(meta.driver) ? existing : [...existing, meta.driver];
      await fetch(installedUrl, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plugins: nextList }),
      });
    }
  }
  if (dir) {
    const cfgRes = await fetch(PLUGIN_CONFIG_API, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: meta.configGroup, values: { [meta.dirKey]: dir } }),
    });
    if (!cfgRes.ok) {
      throw new Error(`Could not save model folder (${cfgRes.status})`);
    }
  }
}

export function AppearanceCard({
  state,
  open,
  onFigureChange,
}: {
  state: PanelState;
  open: boolean;
  onFigureChange(figure: Record<string, unknown>): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [runningModules, setRunningModules] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [customEngine, setCustomEngine] = useState<"coopanion" | "cubism">("coopanion");
  const [customDir, setCustomDir] = useState("");
  const [customPack, setCustomPack] = useState("");
  const [customChars, setCustomChars] = useState<DiscoveredChar[]>([]);
  const [customMsg, setCustomMsg] = useState<string | null>(null);
  const [customValid, setCustomValid] = useState(false);

  const loadCatalog = useCallback(async () => {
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
      const fig = state.figure;
      if (fig?.driver === "none") {
        setSelected("none");
      } else if (fig?.modelId && list.some((m) => m.id === fig.modelId)) {
        setSelected(fig.modelId);
      } else if (fig?.driver === ENGINE_META.cubism.driver) {
        const dir = String(dirByGroup.get("pet-live2d-cubism")?.modelDir ?? "");
        setCustomEngine("cubism");
        setCustomDir(dir);
        setSelected("custom");
      } else if (fig?.driver === ENGINE_META.coopanion.driver) {
        const match = list.find((m) => m.pack && m.pack === fig.pack);
        if (match) {
          setSelected(match.id);
        } else {
          const dir = String(dirByGroup.get("pet-live2d-coopanion")?.packDir ?? "");
          setCustomEngine("coopanion");
          setCustomDir(dir);
          setCustomPack(fig.pack ?? "");
          setSelected("custom");
        }
      } else if (list.length > 0) {
        setSelected(list[0]!.id);
      }
    } catch {
      // ignore initial load error
    }
  }, [state.figure?.driver, state.figure?.modelId, state.figure?.pack]);

  useEffect(() => {
    if (!open) return;
    void loadCatalog();
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && typeof ev.data === "object" && (ev.data as { type?: unknown }).type === "pet:state-updated") {
        void loadCatalog();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, loadCatalog]);

  const choices = [...models.map((m) => m.id), "custom", "none"];
  const currentIdx = choices.indexOf(selected);
  const stepChoice = (delta: number) => {
    if (choices.length <= 1) return;
    const nextIdx = ((currentIdx < 0 ? 0 : currentIdx) + delta + choices.length) % choices.length;
    setSelected(choices[nextIdx]!);
  };

  const activeBuiltin = models.find((m) => m.id === selected) ?? null;
  const isCurrentActive =
    (selected === "none" && state.figure?.driver === "none") ||
    (activeBuiltin !== null &&
      state.figure?.driver === activeBuiltin.driver &&
      (state.figure?.modelId === activeBuiltin.id ||
        (activeBuiltin.pack !== undefined && state.figure?.pack === activeBuiltin.pack)));

  const inspectCustom = async (): Promise<{
    valid: boolean;
    dir: string;
    chars: DiscoveredChar[];
    modelName?: string;
  }> => {
    const dir = customDir.trim();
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
    if (customEngine === "coopanion" && chars.length > 0 && !chars.some((c) => c.id === customPack)) {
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

  const applySelection = async () => {
    setBusy(true);
    try {
      if (selected === "none") {
        onFigureChange({ driver: "none", rev: Date.now() });
        return;
      }
      if (selected === "custom") {
        const res = await inspectCustom();
        if (!res.valid) {
          toastError(customMsg || "Invalid model folder.");
          return;
        }
        await ensureDriverAndDir(customEngine, res.dir, runningModules);
        const pack = customEngine === "coopanion" ? customPack.trim() : "";
        const ch = res.chars.find((c) => c.id === pack);
        const characterName = ch?.name || res.modelName || pack || undefined;
        const characterNameZh = ch?.nameZh || undefined;
        onFigureChange({
          driver: ENGINE_META[customEngine].driver,
          rev: Date.now(),
          ...(pack ? { pack } : {}),
          ...(characterName ? { characterName } : {}),
          ...(characterNameZh ? { characterNameZh } : {}),
          ...(ch?.description ? { characterAbout: ch.description } : {}),
        });
        return;
      }
      if (!activeBuiltin) return;
      let targetDir = activeBuiltin.localDir;
      if (!activeBuiltin.installed) {
        const dlRes = await fetch(`${MODELS_API}/${encodeURIComponent(activeBuiltin.id)}/download`, {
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
        if (payload.localDir) targetDir = payload.localDir;
      }
      await ensureDriverAndDir(activeBuiltin.engineId, targetDir, runningModules);
      onFigureChange({
        driver: activeBuiltin.driver,
        modelId: activeBuiltin.id,
        characterName: activeBuiltin.name,
        ...(activeBuiltin.nameZh ? { characterNameZh: activeBuiltin.nameZh } : {}),
        characterAbout: activeBuiltin.description,
        rev: Date.now(),
        ...(activeBuiltin.pack ? { pack: activeBuiltin.pack } : {}),
      });
      await loadCatalog();
    } catch (err) {
      toastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const labelOf = (item: { name: string; nameZh?: string }) =>
    state.language === "zh" ? item.nameZh || item.name : item.name;
  const activeChar = describeActiveCharacter(
    { pet: { name: state.name, figure: state.figure } },
    state.language,
  );
  const thumbUrl =
    activeBuiltin && activeBuiltin.installed && activeBuiltin.hasLocalThumb
      ? `${MODELS_API}/preview?model=${encodeURIComponent(activeBuiltin.id)}`
      : null;

  return (
    <Card padding="md" className="space-y-3" data-pet-appearance-card>
      <CardHeader
        title={copy.appearanceTitle}
        description={copy.appearanceSub}
        actions={
          <Badge tone="neutral">
            {currentIdx >= 0 && choices.length > 0
              ? `${activeChar.displayName} · ${currentIdx + 1}/${choices.length}`
              : activeChar.displayName}
          </Badge>
        }
      />

      <div className="flex items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          aria-label={copy.prev}
          disabled={choices.length <= 1 || busy}
          onClick={() => stepChoice(-1)}
        >
          ‹
        </Button>
        <div className="min-w-0 flex-1">
          <Select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            aria-label={copy.appearanceTitle}
            size="sm"
            disabled={busy}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {labelOf(m)} ({m.engine}){m.installed ? "" : ` · ${copy.notInstalled}`}
              </option>
            ))}
            <option value="custom">{copy.customOption}</option>
            <option value="none">{copy.noneOption}</option>
          </Select>
        </div>
        <Button
          variant="secondary"
          size="sm"
          aria-label={copy.next}
          disabled={choices.length <= 1 || busy}
          onClick={() => stepChoice(1)}
        >
          ›
        </Button>
      </div>

      {activeBuiltin && (
        <div
          className="flex items-center gap-3 rounded-md border border-line p-2.5"
          style={{ backgroundColor: "var(--ui-inset)" }}
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={labelOf(activeBuiltin)}
              style={{ width: "56px", height: "56px", objectFit: "contain", flexShrink: 0 }}
            />
          ) : (
            <div
              className="flex items-center justify-center rounded border border-line text-center text-fg-muted"
              style={{ width: "56px", height: "56px", fontSize: "10px", padding: "4px", flexShrink: 0 }}
            >
              {activeBuiltin.engine === "Coopanion" ? copy.noPreview : "Live2D"}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-medium text-fg">{labelOf(activeBuiltin)}</span>
              <Badge tone={activeBuiltin.installed ? "info" : "neutral"}>
                {busy
                  ? copy.downloading
                  : activeBuiltin.installed
                    ? copy.ready
                    : copy.notInstalled}
              </Badge>
            </div>
            <div className="truncate text-fg-muted" style={{ fontSize: "11px" }}>
              {activeBuiltin.description}
            </div>
          </div>
          <Button
            variant={isCurrentActive ? "secondary" : "primary"}
            size="sm"
            disabled={busy || isCurrentActive}
            onClick={() => void applySelection()}
          >
            {busy
              ? copy.downloading
              : isCurrentActive
                ? copy.applied
                : activeBuiltin.installed
                  ? copy.apply
                  : copy.downloadAndUse}
          </Button>
        </div>
      )}

      {selected === "custom" && (
        <div className="space-y-2 rounded-md border border-line p-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              value={customEngine}
              onChange={(e) => {
                setCustomEngine(e.target.value === "cubism" ? "cubism" : "coopanion");
                setCustomChars([]);
                setCustomValid(false);
                setCustomMsg(null);
              }}
              aria-label={copy.engine}
              size="sm"
            >
              <option value="coopanion">Coopanion</option>
              <option value="cubism">Live2D Cubism 5</option>
            </Select>
            <div className="flex gap-1.5 sm:col-span-2">
              <Input
                value={customDir}
                onChange={(e) => setCustomDir(e.target.value)}
                placeholder={copy.folderPlaceholder}
                size="sm"
              />
              <Button variant="secondary" size="sm" onClick={() => void inspectCustom()}>
                {copy.load}
              </Button>
            </div>
          </div>
          {customEngine === "coopanion" && customChars.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-fg-muted">{copy.character}:</span>
              {customChars.map((ch) => (
                <Button
                  key={ch.id}
                  size="sm"
                  variant={customPack === ch.id ? "primary" : "secondary"}
                  onClick={() => setCustomPack(ch.id)}
                >
                  {ch.name || ch.id}
                </Button>
              ))}
            </div>
          )}
          {customMsg && (
            <div
              className="text-xs"
              style={{ color: customValid ? "var(--ui-success, #15803d)" : "var(--ui-danger, #dc2626)" }}
            >
              {customMsg}
            </div>
          )}
          <div className="flex justify-end">
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void applySelection()}>
              {copy.apply}
            </Button>
          </div>
        </div>
      )}

      {selected === "none" && (
        <div className="flex justify-end">
          <Button
            variant={isCurrentActive ? "secondary" : "primary"}
            size="sm"
            disabled={busy || isCurrentActive}
            onClick={() => void applySelection()}
          >
            {isCurrentActive ? copy.applied : copy.apply}
          </Button>
        </div>
      )}
    </Card>
  );
}

export function AgentCard({
  state,
  open,
  onAgentChange,
}: {
  state: PanelState;
  open: boolean;
  onAgentChange(projectId: string, agentId: string): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  const [projectId, setProjectId] = useState(state.projectId ?? "");
  const [activeAgentId, setActiveAgentId] = useState(state.agentId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const resolved = await resolvePetAgent({
          pet: { projectId: state.projectId, agentId: state.agentId },
        });
        if (cancelled) return;
        setProjectId(resolved.projectId);
        setActiveAgentId(resolved.agentId);
        const res = await fetch(
          `${PROJECTS_API}/${encodeURIComponent(resolved.projectId)}/agents`,
          { credentials: "same-origin" },
        );
        if (!res.ok || cancelled) return;
        const body = (await res.json()) as {
          agents?: Array<{ agentId?: string; name?: string; system?: boolean }>;
        };
        const list = (body.agents ?? [])
          .filter(
            (a) =>
              typeof a.agentId === "string" &&
              a.agentId !== "" &&
              a.agentId !== "system_agent" &&
              !a.system,
          )
          .map((a) => ({
            agentId: a.agentId!,
            name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : a.agentId!,
          }));
        if (!cancelled) setAgents(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, state.projectId, state.agentId]);

  const currentAgent = agents.find((a) => a.agentId === activeAgentId);
  const badgeText = activeAgentId
    ? currentAgent && currentAgent.name !== activeAgentId
      ? `${currentAgent.name} (${activeAgentId})`
      : activeAgentId
    : copy.agentLoading;

  return (
    <Card padding="md" className="space-y-1" data-pet-agent-card>
      <CardHeader
        title={copy.agentTitle}
        description={copy.agentSub}
        actions={<Badge tone="info" data-pet-active-agent={activeAgentId}>{badgeText}</Badge>}
      />
      <PrefRow label={copy.agentLabel} hint={copy.agentSwitch}>
        <div className="w-48">
          <Select
            value={activeAgentId}
            disabled={loading || agents.length === 0}
            aria-label={copy.agentLabel}
            size="sm"
            onChange={(e) => {
              const nextId = e.target.value;
              setActiveAgentId(nextId);
              if (projectId && nextId) {
                onAgentChange(projectId, nextId);
              }
            }}
          >
            {agents.length === 0 ? (
              <option value={activeAgentId}>{badgeText}</option>
            ) : (
              agents.map((a) => (
                <option key={a.agentId} value={a.agentId}>
                  {a.name !== a.agentId ? `${a.name} (${a.agentId})` : a.agentId}
                </option>
              ))
            )}
          </Select>
        </div>
      </PrefRow>
    </Card>
  );
}

type CleanupOptionKey =
  | "chatSession"
  | "petState"
  | "sharedState"
  | "driverConfigs"
  | "downloadedModels";

const EMPTY_CLEANUP_SELECTION: Record<CleanupOptionKey, boolean> = {
  chatSession: false,
  petState: false,
  sharedState: false,
  driverConfigs: false,
  downloadedModels: false,
};

export function DangerZoneCard({
  state,
  open,
  onCleaned,
}: {
  state: PanelState;
  open: boolean;
  onCleaned(nextState: Record<string, unknown>): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  const multi = state.petCount > 1;
  const [selection, setSelection] = useState<Record<CleanupOptionKey, boolean>>(
    EMPTY_CLEANUP_SELECTION,
  );
  const [downloadedCount, setDownloadedCount] = useState<number>(0);
  const [modelsRoot, setModelsRoot] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadModelsInfo = useCallback(async () => {
    try {
      const res = await fetch(MODELS_API, { credentials: "same-origin" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        modelsRoot?: string;
        models?: Array<{ installed?: boolean }>;
      };
      setModelsRoot(typeof data.modelsRoot === "string" ? data.modelsRoot : "");
      setDownloadedCount((data.models ?? []).filter((m) => m.installed === true).length);
    } catch {
      // ignore initial info failure
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadModelsInfo();
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && typeof ev.data === "object" && (ev.data as { type?: unknown }).type === "pet:state-updated") {
        void loadModelsInfo();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, loadModelsInfo]);

  const options: ReadonlyArray<{
    key: CleanupOptionKey;
    label: string;
    hint: string;
    title?: string;
  }> = [
    { key: "chatSession", label: copy.optChatLabel, hint: copy.optChatHint },
    {
      key: "petState",
      label: copy.optStateLabel(multi, state.name),
      hint: copy.optStateHint(multi),
    },
    ...(multi
      ? [{ key: "sharedState" as const, label: copy.optSharedLabel, hint: copy.optSharedHint }]
      : []),
    { key: "driverConfigs", label: copy.optDriverLabel, hint: copy.optDriverHint },
    {
      key: "downloadedModels",
      label: copy.optModelsLabel,
      hint: copy.optModelsHint(downloadedCount),
      ...(modelsRoot ? { title: modelsRoot } : {}),
    },
  ];

  const selectedItems = options.filter((o) => selection[o.key]);
  const allSelected = selectedItems.length === options.length;

  const toggleAll = () => {
    const next = !allSelected;
    const updated: Record<CleanupOptionKey, boolean> = { ...EMPTY_CLEANUP_SELECTION };
    for (const opt of options) updated[opt.key] = next;
    setSelection(updated);
  };

  const runCleanup = async () => {
    if (selectedItems.length === 0 || busy) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        ...(multi ? { petId: state.petId } : {}),
        chatSession: selection.chatSession,
        petState: selection.petState,
        sharedState: selection.sharedState,
        driverConfigs: selection.driverConfigs,
        downloadedModels: selection.downloadedModels,
      };
      const res = await fetch(`${STATE_API}/cleanup`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        state?: Record<string, unknown>;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(payload.message || `Cleanup failed (${res.status})`);
      }
      const count = selectedItems.length;
      setConfirmOpen(false);
      setSelection(EMPTY_CLEANUP_SELECTION);
      onCleaned(payload.state && typeof payload.state === "object" ? payload.state : {});
      window.postMessage({ type: "pet:state-updated" }, window.location.origin);
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "pet:state-updated" }, window.location.origin);
        }
      } catch {
        // ignore cross-origin framing
      }
      void loadModelsInfo();
      toastSuccess(copy.cleanedToast(count));
    } catch (err) {
      toastError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card padding="md" className="space-y-1" data-pet-danger-zone>
        <CardHeader
          title={
            <span style={{ color: "var(--ui-tone-danger-fg, #dc2626)" }}>
              {copy.dangerTitle}
            </span>
          }
          description={copy.dangerSub}
          actions={
            <Button variant="link" size="sm" disabled={busy} onClick={toggleAll}>
              {allSelected ? copy.clearSelection : copy.selectAll}
            </Button>
          }
        />
        <ul
          className="divide-y divide-line-muted border-t border-line-muted"
          style={{ marginTop: "8px", paddingLeft: "12px", paddingRight: "8px" }}
        >
          {options.map((opt) => (
            <li key={opt.key}>
              <label
                title={opt.title}
                className="flex w-full cursor-pointer items-start gap-3"
                style={{ paddingTop: "12px", paddingBottom: "12px" }}
              >
                <span className="shrink-0" style={{ paddingTop: "3px" }}>
                  <Checkbox
                    checked={selection[opt.key]}
                    disabled={busy}
                    aria-label={opt.label}
                    onChange={(checked) =>
                      setSelection((prev) => ({
                        ...prev,
                        [opt.key]: checked,
                      }))
                    }
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-fg" style={{ lineHeight: 1.4 }}>
                    {opt.label}
                  </p>
                  <p
                    className="text-xs text-fg-muted"
                    style={{ marginTop: "4px", paddingLeft: "2px", lineHeight: 1.5 }}
                  >
                    {opt.hint}
                  </p>
                </div>
              </label>
            </li>
          ))}
        </ul>
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line-muted"
          style={{ paddingTop: "12px", paddingLeft: "12px", paddingRight: "4px" }}
        >
          <span className="text-xs text-fg-muted">{copy.selectedSummary(selectedItems.length)}</span>
          <Button
            variant="danger"
            size="sm"
            disabled={selectedItems.length === 0 || busy}
            loading={busy}
            data-pet-danger-clean
            onClick={() => setConfirmOpen(true)}
          >
            {copy.cleanBtn(selectedItems.length)}
          </Button>
        </div>
      </Card>
      <ConfirmModal
        open={confirmOpen}
        tone="danger"
        title={copy.confirmTitle}
        confirmLabel={copy.confirmBtn}
        cancelLabel={copy.cancelBtn}
        busy={busy}
        onClose={() => {
          if (!busy) setConfirmOpen(false);
        }}
        onConfirm={() => void runCleanup()}
      >
        <div className="space-y-2.5 text-sm">
          <p className="font-medium text-fg">{copy.confirmTitle}</p>
          <p className="text-fg-muted" style={{ paddingLeft: "2px", lineHeight: 1.5 }}>
            {copy.confirmIntro}
          </p>
          <ul
            className="list-disc space-y-1.5 text-xs text-fg"
            style={{ paddingLeft: "20px", lineHeight: 1.5 }}
          >
            {selectedItems.map((item) => (
              <li key={item.key}>{item.label}</li>
            ))}
          </ul>
          {selection.downloadedModels && modelsRoot && (
            <p
              className="break-all font-mono text-xs text-fg-muted"
              style={{ paddingLeft: "4px", lineHeight: 1.5 }}
            >
              {copy.confirmModelsPath(modelsRoot)}
            </p>
          )}
        </div>
      </ConfirmModal>
    </>
  );
}
