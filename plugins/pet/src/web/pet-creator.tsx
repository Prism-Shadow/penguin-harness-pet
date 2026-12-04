/**
 * Unified native React pet creation / first-time onboarding form (`PetCreatorForm`) and modal
 * (`CreatePetModal`). Replaces the legacy vanilla HTML `pet-onboarding` workbench so first-time
 * setup and "+ New pet" share the exact same `@prismshadow/penguin-ui` controls, theme, and i18n.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  Modal,
  PrefRow,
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
    onboardingTitle: "创建你的第一只宠物",
    modalTitle: "新建宠物",
    appearanceLabel: "形象",
    prev: "上一个",
    next: "下一个",
    customOption: "本地模型目录",
    noneOption: "暂不显示形象",
    ready: "已就绪",
    notInstalled: "未下载",
    downloading: "下载中…",
    download: "下载",
    engine: "引擎",
    folderPlaceholder: "模型目录绝对路径",
    browse: "浏览…",
    load: "校验",
    character: "角色",
    noPreview: "未下载",
    nameLabel: "名称",
    namePlaceholder: "宠物名称",
    agentLabel: "对话 Agent",
    agentLoading: "读取中…",
    agentNone: "暂无可用 Agent",
    submitFirst: "创建宠物",
    submitNew: "创建",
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
    prev: "Previous",
    next: "Next",
    customOption: "Local model folder",
    noneOption: "Hide figure",
    ready: "Ready",
    notInstalled: "Not downloaded",
    downloading: "Downloading…",
    download: "Download",
    engine: "Engine",
    folderPlaceholder: "/path/to/model",
    browse: "Browse…",
    load: "Load",
    character: "Character",
    noPreview: "Not downloaded",
    nameLabel: "Name",
    namePlaceholder: "Pet name",
    agentLabel: "Chat Agent",
    agentLoading: "Loading…",
    agentNone: "No Agents available",
    submitFirst: "Create pet",
    submitNew: "Create",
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
  onCancel,
  onCreated,
}: {
  doc: StoredPetDoc;
  language: PetLanguage;
  mode: "onboarding" | "modal";
  defaultProjectId?: string;
  defaultAgentId?: string;
  onCancel?: () => void;
  onCreated(petId: string, nextDoc: StoredPetDoc): void;
}) {
  const copy = COPY[language] ?? COPY.zh;
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [runningModules, setRunningModules] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState<string>("");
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
      setSelected((prev) => {
        if (prev) return prev;
        const installed = list.find((m) => m.installed);
        return installed?.id ?? list[0]?.id ?? "none";
      });
    } finally {
      setAgentsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on mount / scope change
  }, [defaultProjectId, defaultAgentId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const choices = [...models.map((m) => m.id), "custom", "none"];
  const currentIdx = choices.indexOf(selected);
  const activeBuiltin = models.find((m) => m.id === selected) ?? null;

  useEffect(() => {
    if (nameEdited) return;
    if (activeBuiltin) {
      setName(labelOf(activeBuiltin));
    } else if (selected === "custom") {
      const ch = customChars.find((c) => c.id === customPack);
      setName(ch ? labelOf(ch) : customPack || (customEngine === "cubism" ? "Live2D" : "Coopanion"));
    } else if (selected === "none") {
      setName(copy.defaultPetName);
    }
  }, [activeBuiltin, selected, customChars, customPack, customEngine, nameEdited, labelOf, copy.defaultPetName]);

  const stepChoice = (delta: number) => {
    if (choices.length <= 1) return;
    const nextIdx = ((currentIdx < 0 ? 0 : currentIdx) + delta + choices.length) % choices.length;
    setNameEdited(false);
    setSelected(choices[nextIdx]!);
  };

  const inspectCustom = async (dirOverride?: string): Promise<{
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

  const thumbUrl =
    activeBuiltin && activeBuiltin.installed && activeBuiltin.hasLocalThumb
      ? `${MODELS_API}/preview?model=${encodeURIComponent(activeBuiltin.id)}`
      : null;

  const busy = submitting || downloadingId !== null;

  const formContent = (
    <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)} data-pet-creator>
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-fg-muted">{copy.appearanceLabel}</span>
          {currentIdx >= 0 && choices.length > 0 && (
            <Badge tone="neutral">
              {currentIdx + 1} / {choices.length}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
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
              onChange={(e) => {
                setNameEdited(false);
                setSelected(e.target.value);
              }}
              aria-label={copy.appearanceLabel}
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
            type="button"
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
                <span className="truncate text-xs font-medium text-fg">
                  {labelOf(activeBuiltin)}
                </span>
                <Badge tone={activeBuiltin.installed ? "info" : "neutral"}>
                  {downloadingId === activeBuiltin.id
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
            {!activeBuiltin.installed && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy}
                loading={downloadingId === activeBuiltin.id}
                onClick={() => void downloadBuiltin(activeBuiltin).catch((err) => toastError(err instanceof Error ? err.message : String(err)))}
              >
                {copy.download}
              </Button>
            )}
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
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPickerOpen(true)}
                >
                  {copy.browse}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void inspectCustom()}
                >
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
                    type="button"
                    size="xs"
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
                    ? "var(--ui-success, #15803d)"
                    : "var(--ui-tone-danger-fg, #dc2626)",
                }}
              >
                {customMsg}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="divide-y divide-line-muted border-t border-line-muted">
        <PrefRow label={copy.nameLabel}>
          <div className="w-52">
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
          </div>
        </PrefRow>
        <PrefRow label={copy.agentLabel}>
          <div className="w-52">
            <Select
              size="sm"
              value={agentId}
              disabled={agentsLoading || agents.length === 0 || busy}
              aria-label={copy.agentLabel}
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
        </PrefRow>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-muted pt-3">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
            {copy.cancel}
          </Button>
        )}
        <Button type="submit" variant="primary" size="sm" disabled={busy} loading={submitting}>
          {submitting
            ? copy.creating
            : mode === "onboarding"
              ? copy.submitFirst
              : copy.submitNew}
        </Button>
      </div>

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
      <div className="mx-auto w-full" style={{ maxWidth: "560px" }}>
        <Card padding="md" className="space-y-3" data-pet-onboarding-native>
          <CardHeader title={copy.onboardingTitle} />
          {formContent}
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
  return (
    <Modal open={open} onClose={onClose} title={copy.modalTitle} widthClass="sm:max-w-lg">
      {open && (
        <PetCreatorForm
          doc={doc}
          language={language}
          mode="modal"
          defaultProjectId={defaultProjectId}
          defaultAgentId={defaultAgentId}
          onCancel={onClose}
          onCreated={(petId, nextDoc) => {
            onCreated(petId, nextDoc);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
