/**
 * Settings cards mounted inside the 3-Tab Pet workbench (`PetPage` / `PetEmbedPage`):
 *   - `PetIdentityCard`  — rename pet, pick chat Agent (shared Agents allowed), toggle desktop visibility.
 *   - `AppearanceCard`   — switch built-in Live2D/Coopanion models, download, or browse a local folder.
 *   - `SharedHabitsCard` — configure shared default roam area & chatter inherited across pets.
 *   - `DangerZoneCard`   — selective, confirmed cleanup of pet state, shared data, driver paths, or models.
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
  ToggleRow,
  toastError,
  toastSuccess,
} from "@prismshadow/penguin-ui";
import { describeActiveCharacter, resolvePetAgent } from "./agent-chat.js";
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
  type AgentOption,
  type CatalogModel,
  type DiscoveredChar,
} from "./model-client.js";
import type { PanelState, RoamArea, TalkFreq } from "./types.js";

const AREA_KEYS: readonly RoamArea[] = ["page", "lower", "dock", "spot"];
const TALK_KEYS: readonly TalkFreq[] = ["off", "rare", "normal", "chatty"];

const COPY = {
  zh: {
    identityTitle: "基本信息",
    nameLabel: "名称",
    saveName: "保存",
    agentLabel: "对话 Agent",
    agentLoading: "读取中…",
    visibleLabel: "桌面显示",
    appearanceTitle: "形象",
    prev: "上一个",
    next: "下一个",
    customOption: "本地模型目录",
    noneOption: "隐藏形象",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    downloadAndUse: "下载并应用",
    apply: "应用",
    applied: "当前",
    engine: "引擎",
    folderPlaceholder: "模型目录绝对路径",
    browse: "浏览…",
    load: "校验",
    character: "角色",
    noPreview: "未下载",
    sharedHabitsTitle: "共享默认习惯",
    sharedBadge: "多宠共享",
    areaLabel: "默认活动范围",
    talkLabel: "默认主动说话",
    areas: { page: "全屏", lower: "下半屏", dock: "底部边缘", spot: "原地" } as Record<RoamArea, string>,
    talks: { off: "关闭", rare: "偶尔", normal: "正常", chatty: "频繁" } as Record<TalkFreq, string>,
    dangerTitle: "危险区域",
    optChatLabel: "清除对话绑定",
    optChatHint: "保留 Agent 历史会话",
    optStateLabel: (multi: boolean, name: string) =>
      multi ? `删除宠物（${name}）` : "重置当前宠物",
    optStateHint: (multi: boolean) =>
      multi ? "保留共享库存与其他宠物" : "清空饱食度、昵称、习惯与形象",
    optSharedLabel: "重置全部宠物与共享数据",
    optSharedHint: "共享库存、代币、签到与全部宠物",
    optDriverLabel: "清空驱动目录配置",
    optDriverHint: "Coopanion / Cubism 目录",
    optModelsLabel: "删除已下载的模型",
    optModelsHint: (count: number) => (count > 0 ? `${count} 个内置模型` : "无已下载模型"),
    selectAll: "全选",
    clearSelection: "取消全选",
    selectedSummary: (count: number) => (count > 0 ? `已选 ${count} 项` : ""),
    cleanBtn: (count: number) => (count > 0 ? `清理 (${count})` : "清理"),
    confirmTitle: "确认清理所选数据？",
    confirmIntro: "以下数据将被立即清除且无法恢复：",
    confirmModelsPath: (root: string) => root,
    confirmBtn: "确认清理",
    cancelBtn: "取消",
    cleanedToast: (count: number) => `已清理 ${count} 项`,
    savedToast: "已保存",
  },
  en: {
    identityTitle: "Basics",
    nameLabel: "Name",
    saveName: "Save",
    agentLabel: "Chat Agent",
    agentLoading: "Loading…",
    visibleLabel: "Show on desktop",
    appearanceTitle: "Appearance",
    prev: "Previous",
    next: "Next",
    customOption: "Local model folder",
    noneOption: "Hide figure",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    downloadAndUse: "Download & apply",
    apply: "Apply",
    applied: "Active",
    engine: "Engine",
    folderPlaceholder: "/path/to/model",
    browse: "Browse…",
    load: "Load",
    character: "Character",
    noPreview: "Not downloaded",
    sharedHabitsTitle: "Shared Default Habits",
    sharedBadge: "Shared",
    areaLabel: "Default roam area",
    talkLabel: "Default chatter",
    areas: {
      page: "Whole page",
      lower: "Lower half",
      dock: "Bottom edge",
      spot: "Stay in place",
    } as Record<RoamArea, string>,
    talks: { off: "Off", rare: "Rare", normal: "Normal", chatty: "Frequent" } as Record<TalkFreq, string>,
    dangerTitle: "Danger Zone",
    optChatLabel: "Clear chat link",
    optChatHint: "Keeps Agent chat history",
    optStateLabel: (multi: boolean, name: string) =>
      multi ? `Delete pet (${name})` : "Reset current pet",
    optStateHint: (multi: boolean) =>
      multi ? "Keeps shared pantry and other pets" : "Fullness, nicknames, habits, and figure",
    optSharedLabel: "Reset all pets & shared data",
    optSharedHint: "Shared pantry, coins, check-ins, and all pets",
    optDriverLabel: "Clear driver paths",
    optDriverHint: "Coopanion / Cubism folders",
    optModelsLabel: "Delete downloaded models",
    optModelsHint: (count: number) =>
      count > 0 ? `${count} built-in model(s)` : "No downloaded models",
    selectAll: "Select all",
    clearSelection: "Clear all",
    selectedSummary: (count: number) => (count > 0 ? `${count} selected` : ""),
    cleanBtn: (count: number) => (count > 0 ? `Clean (${count})` : "Clean"),
    confirmTitle: "Clean selected data?",
    confirmIntro: "The following items will be cleared immediately:",
    confirmModelsPath: (root: string) => root,
    confirmBtn: "Clean",
    cancelBtn: "Cancel",
    cleanedToast: (count: number) => `Cleaned ${count} item(s)`,
    savedToast: "Saved",
  },
} as const;

export function PetIdentityCard({
  state,
  open,
  onRename,
  onAgentChange,
  onVisibleChange,
}: {
  state: PanelState;
  open: boolean;
  onRename(name: string): void;
  onAgentChange(projectId: string, agentId: string): void;
  onVisibleChange(visible: boolean): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  const [nameDraft, setNameDraft] = useState(state.name);
  const [projectId, setProjectId] = useState(state.projectId ?? "");
  const [activeAgentId, setActiveAgentId] = useState(state.agentId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setNameDraft(state.name);
  }, [state.petId, state.name]);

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
        const list = await listProjectAgents(resolved.projectId);
        if (!cancelled) setAgents(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, state.petId, state.projectId, state.agentId]);

  const currentAgent = agents.find((a) => a.agentId === activeAgentId);
  const badgeText = activeAgentId
    ? currentAgent && currentAgent.name !== activeAgentId
      ? `${currentAgent.name} (${activeAgentId})`
      : activeAgentId
    : copy.agentLoading;
  const trimmedName = nameDraft.trim();
  const nameDirty = trimmedName.length > 0 && trimmedName !== state.name;

  return (
    <Card padding="md" className="space-y-1" data-pet-identity-card>
      <CardHeader
        title={copy.identityTitle}
        actions={
          <Badge tone="info" data-pet-active-agent={activeAgentId}>
            {badgeText}
          </Badge>
        }
      />
      <div className="divide-y divide-line-muted">
        <PrefRow label={copy.nameLabel}>
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!nameDirty) return;
              onRename(trimmedName);
              toastSuccess(copy.savedToast);
            }}
          >
            <div className="w-40">
              <Input
                size="sm"
                maxLength={40}
                value={nameDraft}
                aria-label={copy.nameLabel}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" disabled={!nameDirty}>
              {copy.saveName}
            </Button>
          </form>
        </PrefRow>
        <PrefRow label={copy.agentLabel}>
          <div className="w-56">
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
        <ToggleRow
          label={copy.visibleLabel}
          checked={state.visible}
          onChange={onVisibleChange}
        />
      </div>
    </Card>
  );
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
  const [pickerOpen, setPickerOpen] = useState(false);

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
  }, [state.petId, state.figure?.driver, state.figure?.modelId, state.figure?.pack]);

  useEffect(() => {
    if (!open) return;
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
        await ensureDriverAndDir(customEngine, res.dir, runningModules, state.projectId);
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
      await ensureDriverAndDir(activeBuiltin.engineId, targetDir, runningModules, state.projectId);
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
              style={{
                width: "56px",
                height: "56px",
                fontSize: "10px",
                padding: "4px",
                flexShrink: 0,
              }}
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
              <div className="min-w-0 flex-1">
                <Input
                  value={customDir}
                  onChange={(e) => setCustomDir(e.target.value)}
                  placeholder={copy.folderPlaceholder}
                  size="sm"
                />
              </div>
              <Button variant="secondary" size="sm" onClick={() => setPickerOpen(true)}>
                {copy.browse}
              </Button>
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
                  size="xs"
                  variant={customPack === ch.id ? "primary" : "secondary"}
                  onClick={() => setCustomPack(ch.id)}
                >
                  {labelOf(ch) || ch.id}
                </Button>
              ))}
            </div>
          )}
          {customMsg && (
            <div
              className="text-xs"
              style={{
                color: customValid
                  ? "var(--ui-success, #15803d)"
                  : "var(--ui-tone-danger-fg, #dc2626)",
              }}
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

      <FolderPickerModal
        open={pickerOpen}
        language={state.language}
        initialPath={customDir}
        projectId={state.projectId}
        onClose={() => setPickerOpen(false)}
        onSelect={(dir) => {
          setCustomDir(dir);
          void inspectCustom(dir);
        }}
      />
    </Card>
  );
}

export function SharedHabitsCard({
  state,
  onSharedHabitChange,
}: {
  state: PanelState;
  onSharedHabitChange(patch: { area?: RoamArea; talk?: TalkFreq }): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  return (
    <Card padding="md" className="space-y-1" data-pet-shared-habits-card>
      <CardHeader
        title={copy.sharedHabitsTitle}
        actions={<Badge tone="neutral">{copy.sharedBadge}</Badge>}
      />
      <div className="divide-y divide-line-muted">
        <PrefRow label={copy.areaLabel}>
          <div className="w-48">
            <Select
              size="sm"
              value={state.sharedArea}
              aria-label={copy.areaLabel}
              onChange={(e) => onSharedHabitChange({ area: e.target.value as RoamArea })}
            >
              {AREA_KEYS.map((value) => (
                <option key={value} value={value}>
                  {copy.areas[value]}
                </option>
              ))}
            </Select>
          </div>
        </PrefRow>
        <PrefRow label={copy.talkLabel}>
          <div className="w-48">
            <Select
              size="sm"
              value={state.sharedTalk}
              aria-label={copy.talkLabel}
              onChange={(e) => onSharedHabitChange({ talk: e.target.value as TalkFreq })}
            >
              {TALK_KEYS.map((value) => (
                <option key={value} value={value}>
                  {copy.talks[value]}
                </option>
              ))}
            </Select>
          </div>
        </PrefRow>
      </div>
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
      if (
        ev.data &&
        typeof ev.data === "object" &&
        (ev.data as { type?: unknown }).type === "pet:state-updated"
      ) {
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
      notifyPetStateUpdated();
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
            <span style={{ color: "var(--ui-tone-danger-fg, #dc2626)" }}>{copy.dangerTitle}</span>
          }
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
          <span className="text-xs text-fg-muted">
            {copy.selectedSummary(selectedItems.length)}
          </span>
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
