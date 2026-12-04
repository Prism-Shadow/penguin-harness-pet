/**
 * Unified full-page native React pet creation / first-time onboarding view (`PetCreatorForm`).
 * Composes the shared `<ModelPicker mode="create" />` with a focused Name + Chat Agent form
 * (roam area & chatter inherit shared defaults and can be customized later in Settings).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  RuledSection,
  Select,
  Text,
  toastError,
} from "@prismshadow/penguin-ui";
import {
  STATE_API,
  listProjectAgents,
  notifyPetStateUpdated,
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
  petIdOf,
  type StoredPetDoc,
} from "./multi-pet.js";
import type { PetLanguage } from "./types.js";

const COPY = {
  zh: {
    onboardingTitle: "设置你的宠物",
    newPetTitle: "新建宠物",
    back: "返回",
    basicsSection: "基本信息",
    nameLabel: "宠物名称",
    namePlaceholder: "输入宠物名称",
    agentLabel: "对话 Agent",
    agentLoading: "读取中…",
    agentNone: "暂无可用 Agent",
    submitFirst: "完成设置",
    submitNew: "创建宠物",
    creating: "保存中…",
    cancel: "取消",
    errEnterName: "请输入宠物名称",
    defaultPetName: "宠物",
  },
  en: {
    onboardingTitle: "Set up your Pet",
    newPetTitle: "New pet",
    back: "Back",
    basicsSection: "Basics",
    nameLabel: "Pet name",
    namePlaceholder: "Pet name",
    agentLabel: "Chat Agent",
    agentLoading: "Loading…",
    agentNone: "No Agents available",
    submitFirst: "Complete setup",
    submitNew: "Create pet",
    creating: "Saving…",
    cancel: "Cancel",
    errEnterName: "Enter a pet name",
    defaultPetName: "Pet",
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

  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [modelSummary, setModelSummary] = useState("");
  const [pickerBusy, setPickerBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [agentId, setAgentId] = useState(defaultAgentId ?? "");
  const [agentsLoading, setAgentsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const pid = await resolveDefaultProjectId(defaultProjectId);
        if (cancelled) return;
        setProjectId(pid);
        const list = await listProjectAgents(pid);
        if (cancelled) return;
        setAgents(list);
        setAgentId((prev) => {
          if (prev && list.some((a) => a.agentId === prev)) return prev;
          if (defaultAgentId && list.some((a) => a.agentId === defaultAgentId)) {
            return defaultAgentId;
          }
          return list[0]?.agentId ?? "";
        });
      } finally {
        if (!cancelled) setAgentsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultProjectId, defaultAgentId]);

  const handleSelectionChange = useCallback(
    (info: ModelSelectionInfo) => {
      setModelSummary(info.summary);
      if (!nameEdited) setName(info.defaultName);
    },
    [nameEdited],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toastError(copy.errEnterName);
      return;
    }
    setSubmitting(true);
    try {
      const resolved = await pickerRef.current?.resolveFigure();
      if (!resolved) return;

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

  const busy = submitting || pickerBusy;
  const summaryParts = [name.trim() || copy.defaultPetName, modelSummary, agentId || null].filter(
    Boolean,
  );

  return (
    <div
      className="space-y-6"
      data-pet-creator
      data-pet-onboarding-native={mode === "onboarding" ? "" : undefined}
    >
      <PageHeader
        title={mode === "onboarding" ? copy.onboardingTitle : copy.newPetTitle}
        back={onCancel ? { label: copy.back, onClick: onCancel } : undefined}
      />

      <ModelPicker
        ref={pickerRef}
        language={language}
        mode="create"
        projectId={projectId}
        disabled={submitting}
        onBusyChange={setPickerBusy}
        onSelectionChange={handleSelectionChange}
      />

      <RuledSection title={copy.basicsSection}>
        <Card padding="md">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={copy.nameLabel} required>
                <Input
                  size="sm"
                  maxLength={40}
                  value={name}
                  placeholder={copy.namePlaceholder}
                  disabled={busy}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameEdited(e.target.value.trim().length > 0);
                  }}
                />
              </Field>

              <Field label={copy.agentLabel}>
                <Select
                  size="sm"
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
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy}
                loading={submitting}
              >
                {submitting
                  ? copy.creating
                  : mode === "onboarding"
                    ? copy.submitFirst
                    : copy.submitNew}
              </Button>
              {onCancel && (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
                  {copy.cancel}
                </Button>
              )}
              <Text variant="caption">{summaryParts.join(" · ")}</Text>
            </div>
          </form>
        </Card>
      </RuledSection>
    </div>
  );
}
