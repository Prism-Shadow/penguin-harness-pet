/**
 * Settings sections mounted inside the Pet workbench (`PetPage` / `PetEmbedPage`),
 * built with `@prismshadow/penguin-ui` (`RuledSection`, `SettingsGroup`, `PrefRow`, `ToggleRow`,
 * `Card`, `Pill`, `GlyphIcon`, `Checkbox`, `ConfirmModal`, `ImpactList`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  GlyphIcon,
  ICONS,
  ImpactList,
  Input,
  Pill,
  PrefRow,
  RuledSection,
  Select,
  SettingsGroup,
  Text,
  ToggleRow,
  Notice,
  toastSuccess,
} from "@prismshadow/penguin-ui";
import type { StoredPetDoc } from "./multi-pet.js";
import { cleanPetData } from "./cleanup.js";
import { describeActiveCharacter } from "./agent-chat.js";
import {
  MODELS_API,
  agentLabel,
  listProjectAgents,
  notifyPetStateUpdated,
  resolveDefaultProjectId,
  type AgentOption,
} from "./model-client.js";
import { ModelPicker } from "./model-picker.js";
import { PET_COPY } from "./panel.js";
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
    agentUnbound: "未绑定",
    visibleLabel: "桌面显示",
    sharedHabitsTitle: "共享默认习惯",
    sharedBadge: "多宠共享",
    areaLabel: "默认活动范围",
    talkLabel: "默认主动说话",
    dangerTitle: "管理宠物数据",
    uncertain: "未能确认清理结果，请刷新后核对。",
    removed: (name: string) => `已删除「${name}」`,
    deleteNow: "删除宠物",
    deleteTitle: (name: string) => `删除「${name}」？`,
    deleteHint: "删除后无法恢复。共享口粮、对话历史和其他宠物都会保留。",
    optChatLabel: "清除对话绑定",
    optChatHint: "保留 Agent 历史会话",
    optStateLabel: (name: string) => `删除宠物（${name}）`,
    optStateHint: (multi: boolean) =>
      multi ? "保留共享库存与其他宠物" : "清空饱食度、昵称、习惯与形象",
    optSharedLabel: "重置共享数据",
    optSharedHint:
      "清空共享口粮、代币、签到成长值和连续天数，重置默认习惯。Token 成长值会随用量重新计算。",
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
    confirmMore: (n: number) => `另有 ${n} 项`,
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
    agentUnbound: "Unbound",
    visibleLabel: "Show on desktop",
    sharedHabitsTitle: "Shared Default Habits",
    sharedBadge: "Shared",
    areaLabel: "Default roam area",
    talkLabel: "Default chatter",
    dangerTitle: "Manage pet data",
    uncertain: "Couldn’t confirm the cleanup. Refresh and check what changed before trying again.",
    removed: (name: string) => `Deleted ${name}`,
    deleteNow: "Delete pet",
    deleteTitle: (name: string) => `Delete ${name}?`,
    deleteHint: "This cannot be undone. Other pets, shared supplies and chat history are kept.",
    optChatLabel: "Clear chat link",
    optChatHint: "Keeps Agent chat history",
    optStateLabel: (name: string) => `Delete pet (${name})`,
    optStateHint: (multi: boolean) =>
      multi ? "Keeps shared pantry and other pets" : "Fullness, nicknames, habits, and figure",
    optSharedLabel: "Reset shared data",
    optSharedHint:
      "Resets supplies, coins, check-in XP, streak and habits. Token XP returns when usage syncs.",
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
    confirmMore: (n: number) => `${n} more`,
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
  const savedAgentId = state.agentId?.trim() ?? "";
  const [nameDraft, setNameDraft] = useState(state.name);
  const [projectId, setProjectId] = useState(state.projectId?.trim() ?? "");
  const [activeAgentId, setActiveAgentId] = useState(savedAgentId);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setNameDraft(state.name);
  }, [state.petId, state.name]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setActiveAgentId(savedAgentId);
    void (async () => {
      try {
        // Bound pets without an explicit projectId resolve to `default_project` (matching
        // `resolvePetAgent` in agent-chat.ts); only discover a default project for unbound pets.
        const pid = savedAgentId
          ? state.projectId?.trim() || "default_project"
          : await resolveDefaultProjectId(state.projectId);
        if (cancelled) return;
        setProjectId(pid);
        const list = await listProjectAgents(pid);
        if (!cancelled) setAgents(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, state.petId, state.projectId, savedAgentId]);

  const currentAgent = agents.find((a) => a.agentId === activeAgentId);
  const badgeText = activeAgentId
    ? currentAgent && currentAgent.name !== activeAgentId
      ? `${currentAgent.name} (${activeAgentId})`
      : activeAgentId
    : loading
      ? copy.agentLoading
      : copy.agentUnbound;
  const trimmedName = nameDraft.trim();
  const nameDirty = trimmedName.length > 0 && trimmedName !== state.name;

  return (
    <div data-pet-identity-card>
      <RuledSection
        title={copy.identityTitle}
        actions={
          <span data-pet-active-agent={activeAgentId}>
            <Pill tone="info">{badgeText}</Pill>
          </span>
        }
      >
        <SettingsGroup>
          <PrefRow label={copy.nameLabel}>
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!nameDirty) return;
                onRename(trimmedName);
                toastSuccess(copy.savedToast);
              }}
            >
              <div className="w-44">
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
                {!currentAgent && <option value={activeAgentId}>{badgeText}</option>}
                {agents.map((a) => (
                  <option key={a.agentId} value={a.agentId}>
                    {agentLabel(a, agents)}
                  </option>
                ))}
              </Select>
            </div>
          </PrefRow>
          {state.figure?.driver !== "none" && (
            <ToggleRow
              label={copy.visibleLabel}
              checked={state.visible}
              onChange={onVisibleChange}
            />
          )}
        </SettingsGroup>
      </RuledSection>
    </div>
  );
}

export function AppearanceCard({
  state,
  open,
  onFigureChange,
}: {
  state: PanelState;
  open: boolean;
  onFigureChange(figure: Record<string, unknown>): Promise<void> | void;
}) {
  if (!open) return null;
  const activeChar = describeActiveCharacter(
    { pet: { name: state.name, figure: state.figure } },
    state.language,
  );
  return (
    <div data-pet-appearance-card>
      <ModelPicker
        language={state.language}
        mode="settings"
        projectId={state.projectId}
        activeFigure={state.figure}
        activeDisplayName={activeChar.displayName}
        onApplyFigure={onFigureChange}
      />
    </div>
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
  const sharedCopy = PET_COPY[state.language] ?? PET_COPY.zh;
  return (
    <div data-pet-shared-habits-card>
      <RuledSection title={copy.sharedHabitsTitle} actions={<Pill>{copy.sharedBadge}</Pill>}>
        <SettingsGroup>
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
                    {sharedCopy.areas[value]}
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
                    {sharedCopy.talks[value]}
                  </option>
                ))}
              </Select>
            </div>
          </PrefRow>
        </SettingsGroup>
      </RuledSection>
    </div>
  );
}

type CleanupOptionKey =
  "chatSession" | "petState" | "sharedState" | "driverConfigs" | "downloadedModels";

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
  onCleaned(nextState: StoredPetDoc): void;
}) {
  const copy = COPY[state.language] ?? COPY.zh;
  const multi = state.petCount > 1;
  const [selection, setSelection] =
    useState<Record<CleanupOptionKey, boolean>>(EMPTY_CLEANUP_SELECTION);
  const [downloadedCount, setDownloadedCount] = useState<number>(0);
  const [modelsRoot, setModelsRoot] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const submitting = useRef(false);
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
      label: copy.optStateLabel(state.name),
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

  const deletingPet = selection.petState && selectedItems.length === 1;
  const runCleanup = async () => {
    if (!confirmOpen || !selectedItems.length || submitting.current) return;
    submitting.current = true;
    setUnconfirmed(false);
    setBusy(true);
    try {
      // Always target the confirmed pet even if another window just added a second one.
      const next = await cleanPetData({
        ...selection,
        petId: state.petId,
        sharedState: multi && selection.sharedState,
      });
      if (!next) {
        setUnconfirmed(true);
        notifyPetStateUpdated();
        return;
      }
      setConfirmOpen(false);
      setSelection(EMPTY_CLEANUP_SELECTION);
      onCleaned(next);
      notifyPetStateUpdated({
        catalogChanged: selection.downloadedModels || selection.driverConfigs,
      });
      toastSuccess(
        deletingPet ? copy.removed(state.name) : copy.cleanedToast(selectedItems.length),
      );
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  };

  return (
    <div data-pet-danger-zone>
      <RuledSection
        title={copy.dangerTitle}
        actions={
          <Button variant="link" size="sm" disabled={busy} onClick={toggleAll}>
            {allSelected ? copy.clearSelection : copy.selectAll}
          </Button>
        }
      >
        <Card padding="none">
          <ul className="divide-y divide-line-muted">
            {options.map((opt) => (
              <li key={opt.key}>
                <label
                  title={opt.title}
                  className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 hover:bg-control-hover"
                >
                  <span className="shrink-0 pt-0.5">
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
                    <Text variant="body" as="p" className="font-medium text-fg">
                      {opt.label}
                    </Text>
                    <Text variant="caption" as="p" className="mt-0.5">
                      {opt.hint}
                    </Text>
                  </div>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-line-muted px-4 py-3">
            <Text variant="caption">{copy.selectedSummary(selectedItems.length)}</Text>
            <Button
              variant="danger"
              size="sm"
              leading={<GlyphIcon d={ICONS.trash} size={13} />}
              disabled={selectedItems.length === 0 || busy}
              loading={busy}
              data-pet-danger-clean
              onClick={() => {
                setUnconfirmed(false);
                setConfirmOpen(true);
              }}
            >
              {deletingPet ? copy.deleteNow : copy.cleanBtn(selectedItems.length)}
            </Button>
          </div>
        </Card>
      </RuledSection>

      <ConfirmModal
        open={confirmOpen}
        tone="danger"
        title={deletingPet ? copy.deleteTitle(state.name) : copy.confirmTitle}
        confirmLabel={deletingPet ? copy.deleteNow : copy.confirmBtn}
        cancelLabel={copy.cancelBtn}
        busy={busy}
        onClose={() => {
          if (!busy) setConfirmOpen(false);
        }}
        onConfirm={() => void runCleanup()}
      >
        <div className="space-y-3">
          <Text variant="label" as="p" style={{ overflowWrap: "anywhere" }} data-pet-cleanup-title>
            {deletingPet ? copy.deleteTitle(state.name) : copy.confirmTitle}
          </Text>
          {unconfirmed && (
            <Notice tone="danger" role="alert">
              {copy.uncertain}
            </Notice>
          )}
          {deletingPet ? (
            <Text variant="small" as="p" className="text-fg-muted">
              {copy.deleteHint}
            </Text>
          ) : (
            <>
              <Text variant="small" as="p" className="text-fg-muted">
                {copy.confirmIntro}
              </Text>
              <ImpactList
                items={selectedItems.map((item) => ({
                  key: item.key,
                  name: item.label,
                  where: item.key === "downloadedModels" && modelsRoot ? modelsRoot : item.hint,
                }))}
                limit={10}
                more={copy.confirmMore}
                pending=""
              />
            </>
          )}
        </div>
      </ConfirmModal>
    </div>
  );
}
