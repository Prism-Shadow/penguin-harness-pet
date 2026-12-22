/** Shared first-run and new-pet form. Roaming and chatter inherit the shared defaults. */
import { useEffect, useRef, useState } from "react";
import { Button, Input, Notice, PageHeader, Select, Text } from "@prismshadow/penguin-ui";
import {
  listProjectAgents,
  notifyPetStateUpdated,
  patchPetDoc,
  resolveDefaultProjectId,
  type AgentOption,
} from "./model-client.js";
import { ModelPicker, type ModelPickerHandle, type ModelSelectionInfo } from "./model-picker.js";
import {
  STARTER_FOOD,
  buildMultiPetPatch,
  createPetId,
  defaultSlotX,
  normalizeMultiPet,
  type StoredPetDoc,
} from "./multi-pet.js";
import type { PetLanguage } from "./types.js";

const COPY = {
  zh: {
    onboardingTitle: "设置你的宠物",
    newPetTitle: "新建宠物",
    back: "返回",
    nameLabel: "宠物名称",
    namePlaceholder: "输入宠物名称",
    agentLabel: "对话 Agent",
    agentLoading: "正在查找 Agent…",
    agentNone: "稍后在设置中选择",
    retry: "重试",
    submitFirst: "完成设置",
    submitNew: "创建宠物",
    download: "下载并创建",
    creating: "正在创建…",
    cancel: "取消",
    errEnterName: "请输入宠物名称",
    saveError: "未能确认宠物已保存。请刷新页面查看，再决定是否重试。",
    hint: "以后可以在设置中更改名称、形象和对话 Agent。",
  },
  en: {
    onboardingTitle: "Set up your pet",
    newPetTitle: "New pet",
    back: "Back",
    nameLabel: "Pet name",
    namePlaceholder: "Pet name",
    agentLabel: "Chat Agent",
    agentLoading: "Finding Agents…",
    agentNone: "Choose later in Settings",
    retry: "Retry",
    submitFirst: "Complete setup",
    submitNew: "Create pet",
    download: "Download & create",
    creating: "Creating…",
    cancel: "Cancel",
    errEnterName: "Enter a pet name",
    saveError: "Couldn’t confirm the save. Refresh to check for your pet before trying again.",
    hint: "You can change the name, appearance and chat Agent in Settings.",
  },
} as const;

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
  const pickerRef = useRef<ModelPickerHandle>(null);
  const [selection, setSelection] = useState<ModelSelectionInfo>();
  const [editedName, setEditedName] = useState<string>();
  const name = editedName ?? selection?.defaultName ?? "";
  const [pickerBusy, setPickerBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [agentId, setAgentId] = useState(defaultAgentId ?? "");
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setAgentsLoading(true);
    setAgentId(defaultAgentId ?? "");
    setProjectId(defaultProjectId ?? "");
    void (async () => {
      const pid = await resolveDefaultProjectId(defaultProjectId);
      if (cancelled) return;
      setProjectId(pid);
      const list = await listProjectAgents(pid);
      if (cancelled) return;
      setAgents(list);
      const preferred = list.find((agent) => agent.agentId === defaultAgentId);
      setAgentId(preferred?.agentId ?? list[0]?.agentId ?? "");
      setAgentsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultProjectId, defaultAgentId, retry]);

  const busy = submitting || pickerBusy;
  const canSubmit = !busy && selection?.canResolve && !!name.trim();
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const trimmedName = name.trim();
    setSubmitting(true);
    setSaveFailed(false);
    try {
      const resolved = await pickerRef.current?.resolveFigure();
      if (!resolved) return;

      const pool = normalizeMultiPet(doc);
      const existingIds = new Set(pool.pets.map((p) => p.id));
      // Multiple pets can share an Agent, so always allocate an independent ID.
      const newPetId = createPetId(existingIds);
      const slotX = Math.round(defaultSlotX(pool.pets.length, pool.pets.length + 1) * 1000) / 1000;

      const sharedPatch: Record<string, unknown> = {};
      if (!pool.shared.gift) {
        sharedPatch.gift = true;
        sharedPatch.food = pool.shared.food || STARTER_FOOD;
      }

      const patch = buildMultiPetPatch(newPetId, {
        pet: {
          id: newPetId,
          name: trimmedName,
          figureNames: { [resolved.figureKey]: trimmedName },
          fullness: 80,
          visible: true,
          onboarded: true,
          slotX,
          figure: resolved.figure,
          ...(projectId ? { projectId } : {}),
          ...(agentId ? { agentId } : {}),
        },
        ...(Object.keys(sharedPatch).length > 0 ? { shared: sharedPatch } : {}),
        makeActive: true,
      });

      const nextDoc = await patchPetDoc(patch);
      const saved = nextDoc?.pets?.[newPetId];
      if (
        !nextDoc ||
        saved?.name !== trimmedName ||
        saved.figure?.driver !== resolved.figure.driver ||
        saved.figure?.modelId !== resolved.figure.modelId ||
        saved.figure?.pack !== resolved.figure.pack
      ) {
        setSaveFailed(true);
        return;
      }
      notifyPetStateUpdated();
      onCreated(newPetId, nextDoc);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{ display: "grid", gap: 16, minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)" }}
      data-pet-creator
      data-pet-onboarding-native={mode === "onboarding" ? "" : undefined}
    >
      <PageHeader
        title={mode === "onboarding" ? copy.onboardingTitle : copy.newPetTitle}
        back={onCancel && !busy ? { label: copy.back, onClick: onCancel } : undefined}
      />

      <ModelPicker
        ref={pickerRef}
        language={language}
        mode="create"
        projectId={projectId}
        disabled={submitting}
        onBusyChange={setPickerBusy}
        onSelectionChange={setSelection}
      >
        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: "grid", gap: 16 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 14rem), 1fr))",
              gap: 12,
              alignItems: "start",
            }}
          >
            <Input
              label={copy.nameLabel}
              required
              size="sm"
              maxLength={40}
              value={name}
              placeholder={copy.namePlaceholder}
              disabled={submitting}
              error={editedName !== undefined && !name.trim() ? copy.errEnterName : undefined}
              onChange={(e) => setEditedName(e.target.value)}
            />
            <div style={{ display: "flex", gap: 6, alignItems: "end", minWidth: 0 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Select
                  label={copy.agentLabel}
                  size="sm"
                  value={agentId}
                  disabled={agentsLoading || agents.length === 0 || submitting}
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
              {!agentsLoading && !agents.length && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  onClick={() => setRetry((n) => n + 1)}
                >
                  {copy.retry}
                </Button>
              )}
            </div>
          </div>

          {saveFailed && <Notice tone="danger">{copy.saveError}</Notice>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!canSubmit}
              loading={submitting}
            >
              {submitting
                ? copy.creating
                : selection?.needsDownload
                  ? copy.download
                  : mode === "onboarding"
                    ? copy.submitFirst
                    : copy.submitNew}
            </Button>
            {onCancel && (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
                {copy.cancel}
              </Button>
            )}
            <Text variant="caption" style={{ flex: "1 1 14rem" }}>
              {copy.hint}
            </Text>
          </div>
        </form>
      </ModelPicker>
    </div>
  );
}
