const PET_STATE_URL = "/api/plugins/@penguinharness/pet/state";
const PET_MODELS_URL = "/api/plugins/@penguinharness/pet/models";
const CONTRIBUTIONS_URL = "/api/contributions";
const PLUGIN_CONFIG_URL = "/api/admin/plugin-config";
const PROJECTS_URL = "/api/projects";

const ENGINES = {
  coopanion: {
    id: "coopanion",
    label: "Coopanion",
    driver: "@penguinharness/pet-live2d-coopanion",
    serverModule: "PetLive2dCoopanion",
    configGroup: "pet-live2d-coopanion",
    dirKey: "packDir",
    dirLabel: "Folder (web/)",
    dirPlaceholder: "/path/to/coopanion/web",
  },
  cubism: {
    id: "cubism",
    label: "Live2D Cubism 5",
    driver: "@penguinharness/pet-live2d-cubism",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
    dirLabel: "Model folder",
    dirPlaceholder: "/path/to/model",
  },
};

const DRIVER_TO_ENGINE = {
  "@penguinharness/pet-live2d-coopanion": "coopanion",
  "@penguinharness/pet-live2d-cubism": "cubism",
};

const VALID_AREAS = new Set(["page", "lower", "dock", "spot"]);

const TALK_VALUES = {
  quiet: "off",
  off: "off",
  rare: "rare",
  normal: "normal",
  chatty: "chatty",
};

const AGENT_SETUP_PROMPT =
  "Help me set up a model for @penguinharness/pet (Coopanion or Live2D Cubism 5).";

const form = document.getElementById("setup-form");
const nameInput = document.getElementById("pet-name");
const areaSelect = document.getElementById("pet-area");
const talkSelect = document.getElementById("pet-talk");
const saveBtn = document.getElementById("save-btn");
const errorEl = document.getElementById("error");
const modelNoticeEl = document.getElementById("model-notice");
const refreshModelsBtn = document.getElementById("refresh-models-btn");
const modelDropdown = document.getElementById("model-dropdown");
const modelTrigger = document.getElementById("model-trigger");
const modelTriggerContent = document.getElementById("model-trigger-content");
const modelMenu = document.getElementById("model-menu");
const modelPrevBtn = document.getElementById("model-prev-btn");
const modelNextBtn = document.getElementById("model-next-btn");
const modelCounterEl = document.getElementById("model-counter");
const doneBanner = document.getElementById("done-banner");
const doneHeading = document.getElementById("done-heading");
const doneStats = document.getElementById("done-stats");

const previewImg = document.getElementById("preview-img");
const previewPlaceholder = document.getElementById("preview-placeholder");
const placeholderCaption = document.getElementById("placeholder-caption");

const builtinDetailPanel = document.getElementById("builtin-detail-panel");
const builtinNameEl = document.getElementById("builtin-name");
const builtinEngineBadge = document.getElementById("builtin-engine-badge");
const builtinStatusPill = document.getElementById("builtin-status-pill");
const builtinDescEl = document.getElementById("builtin-desc");
const builtinSourceMeta = document.getElementById("builtin-source-meta");
const builtinDownloadBtn = document.getElementById("builtin-download-btn");
const builtinPreviewLink = document.getElementById("builtin-preview-link");

const customPanel = document.getElementById("custom-model-panel");
const customEngineSelect = document.getElementById("custom-engine");
const customDirLabel = document.getElementById("custom-dir-label");
const customDirInput = document.getElementById("custom-dir");
const customBrowseBtn = document.getElementById("custom-browse-btn");
const customLoadBtn = document.getElementById("custom-load-btn");
const customStatusPill = document.getElementById("custom-status-pill");
const customInspectMsg = document.getElementById("custom-inspect-msg");
const customCharSection = document.getElementById("custom-character-section");
const customCharList = document.getElementById("custom-character-list");
const customPackInput = document.getElementById("custom-pack-input");

const pickerBackdrop = document.getElementById("folder-picker-backdrop");
const pickerCloseBtn = document.getElementById("folder-picker-close");
const pickerCancelBtn = document.getElementById("folder-picker-cancel");
const pickerSelectBtn = document.getElementById("folder-picker-select");
const pickerUpBtn = document.getElementById("folder-picker-up");
const pickerGoBtn = document.getElementById("folder-picker-go");
const pickerPathInput = document.getElementById("folder-picker-path");
const pickerPlacesEl = document.getElementById("folder-picker-places");
const pickerListEl = document.getElementById("folder-picker-list");
const pickerErrorEl = document.getElementById("folder-picker-error");
const pickerShowHiddenEl = document.getElementById("folder-picker-show-hidden");

const blankPanel = document.getElementById("blank-agent-panel");
const agentPromptEl = document.getElementById("agent-prompt-text");
const copyAgentPromptBtn = document.getElementById("copy-agent-prompt-btn");
const copyFeedbackEl = document.getElementById("copy-feedback");

let loadedPet = null;
let catalogModels = [];
let downloadingIds = new Set();
let selectedChoice = "blank";
let nameEditedByUser = false;

const engineStatus = {
  coopanion: { installed: false, dir: "" },
  cubism: { installed: false, dir: "" },
};

const customState = {
  engine: "coopanion",
  dir: "",
  pack: "",
  modelName: "",
  characters: [],
  valid: false,
  message: "",
};

function notifyHostPetUpdated() {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "pet:state-updated" }, window.location.origin);
    }
  } catch {
    // ignore cross-origin framing
  }
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function clearError() {
  errorEl.textContent = "";
  errorEl.hidden = true;
}

function showNotice(message) {
  if (!message) {
    modelNoticeEl.textContent = "";
    modelNoticeEl.hidden = true;
    return;
  }
  modelNoticeEl.textContent = message;
  modelNoticeEl.hidden = false;
}

function isZhLocale() {
  try {
    const parentLang = window.parent?.document?.documentElement?.lang?.toLowerCase() ?? "";
    if (parentLang.startsWith("zh")) return true;
    if (parentLang.startsWith("en")) return false;
  } catch {
    // ignore cross-origin
  }
  const stored = localStorage.getItem("penguin.lang")?.toLowerCase() ?? "";
  if (stored.startsWith("zh")) return true;
  if (stored.startsWith("en")) return false;
  return (navigator.language || "").toLowerCase().startsWith("zh");
}

function modelDisplayName(item) {
  if (!item) return "";
  return isZhLocale() ? item.nameZh || item.name : item.name;
}

function findBuiltinModel(id) {
  return catalogModels.find((m) => m.id === id) ?? null;
}

function applyEngineBadge(el, engineId, label) {
  el.textContent = label;
  el.className = `engine-badge engine-badge-${engineId}`;
  el.setAttribute("data-engine-badge", engineId);
}

function setPreviewImage(url, altText, fallbackCaption) {
  if (url) {
    previewImg.alt = altText;
    previewImg.onerror = () => {
      previewImg.hidden = true;
      previewPlaceholder.hidden = false;
      placeholderCaption.textContent = fallbackCaption;
    };
    previewImg.onload = () => {
      previewImg.hidden = false;
      previewPlaceholder.hidden = true;
    };
    if (previewImg.getAttribute("src") !== url) {
      previewImg.setAttribute("src", url);
    } else if (previewImg.complete && previewImg.naturalWidth > 0) {
      previewImg.hidden = false;
      previewPlaceholder.hidden = true;
    }
    return;
  }

  previewImg.removeAttribute("src");
  previewImg.hidden = true;
  previewPlaceholder.hidden = false;
  placeholderCaption.textContent = fallbackCaption;
}

function renderPreviewBox() {
  if (selectedChoice === "blank") {
    setPreviewImage(null, "", "No preview.");
    return;
  }

  if (selectedChoice === "custom") {
    if (customState.engine === "coopanion" && customState.valid && customState.dir) {
      const activePack = customPackInput.value.trim() || customState.pack;
      const charInfo = customState.characters.find((c) => c.id === activePack);
      if (charInfo?.hasLocalThumb) {
        const qs = new URLSearchParams({ dir: customState.dir, pack: activePack });
        setPreviewImage(
          `${PET_MODELS_URL}/preview?${qs.toString()}`,
          charInfo.name || activePack,
          "No preview image.",
        );
        return;
      }
      setPreviewImage(null, "", "No preview image.");
      return;
    }

    if (customState.engine === "cubism" && customState.valid) {
      setPreviewImage(null, "", "No preview image.");
      return;
    }

    setPreviewImage(null, "", "Preview is not available until loaded.");
    return;
  }

  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    setPreviewImage(null, "", "No preview.");
    return;
  }

  if (model.installed && model.hasLocalThumb) {
    const qs = new URLSearchParams({ model: model.id });
    setPreviewImage(
      `${PET_MODELS_URL}/preview?${qs.toString()}`,
      model.name,
      "No preview image.",
    );
    return;
  }

  setPreviewImage(
    null,
    "",
    model.installed ? "No preview image." : "Preview is not available until download.",
  );
}

function renderBuiltinDetails() {
  const model = findBuiltinModel(selectedChoice);
  if (!model) return;

  const isDownloading = downloadingIds.has(model.id);
  builtinNameEl.textContent = modelDisplayName(model);
  applyEngineBadge(builtinEngineBadge, model.engineId, model.engine);
  builtinDescEl.textContent = model.description;
  builtinSourceMeta.textContent = `${model.sourceLabel} · ${model.licenseNote}`;
  builtinPreviewLink.href = model.previewPageUrl || model.sourceUrl;

  if (isDownloading) {
    builtinStatusPill.textContent = "Downloading…";
    builtinStatusPill.setAttribute("data-state", "downloading");
    builtinDownloadBtn.hidden = false;
    builtinDownloadBtn.disabled = true;
    builtinDownloadBtn.textContent = "Downloading…";
  } else if (model.installed) {
    builtinStatusPill.textContent = "Ready";
    builtinStatusPill.setAttribute("data-state", "ready");
    builtinDownloadBtn.hidden = true;
    builtinDownloadBtn.disabled = false;
  } else {
    builtinStatusPill.textContent = "Not downloaded";
    builtinStatusPill.setAttribute("data-state", "not-installed");
    builtinDownloadBtn.hidden = false;
    builtinDownloadBtn.disabled = false;
    builtinDownloadBtn.textContent = "Download";
  }
}

function renderCustomPanel() {
  const eng = ENGINES[customState.engine];
  customEngineSelect.value = customState.engine;
  customDirLabel.textContent = eng.dirLabel;
  customDirInput.placeholder = eng.dirPlaceholder;
  if (document.activeElement !== customDirInput) {
    customDirInput.value = customState.dir;
  }

  const st = engineStatus[customState.engine];
  const hasDir = customState.dir.trim().length > 0;
  if (st.installed && hasDir && customState.valid) {
    customStatusPill.textContent = "Ready";
    customStatusPill.setAttribute("data-state", "ready");
  } else if (hasDir) {
    customStatusPill.textContent = st.installed ? "Needs check" : "Pending";
    customStatusPill.setAttribute("data-state", "needs-config");
  } else {
    customStatusPill.textContent = "Set folder";
    customStatusPill.setAttribute("data-state", "not-installed");
  }

  if (customState.message) {
    customInspectMsg.textContent = customState.message;
    customInspectMsg.setAttribute("data-valid", customState.valid ? "true" : "false");
    customInspectMsg.hidden = false;
  } else {
    customInspectMsg.textContent = "";
    customInspectMsg.hidden = true;
  }

  const isCoop = customState.engine === "coopanion";
  customCharSection.hidden = !isCoop;
  if (isCoop) {
    customCharList.textContent = "";
    for (const ch of customState.characters) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "char-pill";
      btn.setAttribute("data-character-option", ch.id);
      const active = (customPackInput.value.trim() || customState.pack) === ch.id;
      btn.setAttribute("data-active", active ? "true" : "false");
      btn.textContent =
        ch.name && ch.name !== ch.id ? `${ch.name} (${ch.id || "root"})` : ch.id || "default";
      btn.addEventListener("click", () => {
        customState.pack = ch.id;
        customPackInput.value = ch.id;
        nameEditedByUser = false;
        syncDefaultNameForChoice();
        renderCustomPanel();
        renderPreviewBox();
      });
      customCharList.appendChild(btn);
    }
    if (document.activeElement !== customPackInput && customState.pack) {
      customPackInput.value = customState.pack;
    }
  }
}

function setDropdownOpen(open) {
  modelDropdown.setAttribute("data-open", open ? "true" : "false");
  modelTrigger.setAttribute("aria-expanded", open ? "true" : "false");
  modelMenu.hidden = !open;
}

function makeBadgeEl(className, text, attrs = {}) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  for (const [k, v] of Object.entries(attrs)) span.setAttribute(k, v);
  return span;
}

function renderTriggerLabel() {
  modelTriggerContent.textContent = "";
  if (selectedChoice === "custom") {
    modelTriggerContent.textContent = "Use my own model";
    return;
  }
  if (selectedChoice === "blank") {
    modelTriggerContent.textContent = "Leave blank / Ask Agent";
    return;
  }
  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    modelTriggerContent.textContent = "Select a model";
    return;
  }
  modelTriggerContent.appendChild(makeBadgeEl("model-option-name", modelDisplayName(model)));
  modelTriggerContent.appendChild(
    makeBadgeEl(`engine-badge engine-badge-${model.engineId}`, model.engine),
  );
  if (downloadingIds.has(model.id)) {
    modelTriggerContent.appendChild(
      makeBadgeEl("status-pill", "Downloading…", { "data-state": "downloading" }),
    );
  } else if (model.installed) {
    modelTriggerContent.appendChild(makeBadgeEl("status-pill", "Ready", { "data-state": "ready" }));
  }
}

function makeDropdownOption({ value, label, engineId, engineLabel, statusText, statusState }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "model-option";
  btn.setAttribute("role", "option");
  btn.setAttribute("data-model-option", value);
  btn.setAttribute("aria-selected", value === selectedChoice ? "true" : "false");

  const main = document.createElement("span");
  main.className = "model-option-main";
  main.appendChild(makeBadgeEl("model-option-name", label));
  if (engineLabel) {
    main.appendChild(makeBadgeEl(`engine-badge engine-badge-${engineId}`, engineLabel));
  }
  btn.appendChild(main);

  const right = document.createElement("span");
  right.className = "model-option-right";
  if (statusText) {
    right.appendChild(makeBadgeEl("status-pill", statusText, { "data-state": statusState }));
  }
  const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  check.setAttribute("viewBox", "0 0 16 16");
  check.setAttribute("class", "model-option-check");
  check.setAttribute("fill", "none");
  check.setAttribute("stroke", "currentColor");
  check.setAttribute("stroke-width", "2");
  check.setAttribute("stroke-linecap", "round");
  check.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M3.5 8.5l3 3 6-6.5");
  check.appendChild(path);
  right.appendChild(check);
  btn.appendChild(right);

  btn.addEventListener("click", () => {
    clearError();
    setSelectedChoice(value);
    setDropdownOpen(false);
    modelTrigger.focus();
  });
  return btn;
}

function renderDropdownOptions() {
  modelMenu.textContent = "";

  const builtinLabel = document.createElement("div");
  builtinLabel.className = "model-group-label";
  builtinLabel.textContent = "Downloadable models";
  modelMenu.appendChild(builtinLabel);

  for (const model of catalogModels) {
    const isDl = downloadingIds.has(model.id);
    modelMenu.appendChild(
      makeDropdownOption({
        value: model.id,
        label: modelDisplayName(model),
        engineId: model.engineId,
        engineLabel: model.engine,
        statusText: isDl ? "Downloading…" : model.installed ? "Ready" : "",
        statusState: isDl ? "downloading" : "ready",
      }),
    );
  }

  const divider = document.createElement("div");
  divider.className = "model-group-divider";
  modelMenu.appendChild(divider);

  const otherLabel = document.createElement("div");
  otherLabel.className = "model-group-label";
  otherLabel.textContent = "Other";
  modelMenu.appendChild(otherLabel);

  modelMenu.appendChild(makeDropdownOption({ value: "custom", label: "Use my own model" }));
  modelMenu.appendChild(makeDropdownOption({ value: "blank", label: "Leave blank / Ask Agent" }));

  renderTriggerLabel();
}

function orderedChoices() {
  return [...catalogModels.map((m) => m.id), "custom", "blank"];
}

function renderStepControls() {
  const choices = orderedChoices();
  const idx = choices.indexOf(selectedChoice);
  const multi = choices.length > 1;
  modelPrevBtn.disabled = !multi;
  modelNextBtn.disabled = !multi;
  if (idx >= 0 && choices.length > 0) {
    modelCounterEl.textContent = `${idx + 1} / ${choices.length}`;
    modelCounterEl.hidden = false;
  } else {
    modelCounterEl.hidden = true;
  }
}

function stepSelectedChoice(delta) {
  const choices = orderedChoices();
  if (choices.length <= 1) return;
  const idx = choices.indexOf(selectedChoice);
  const nextIdx = ((idx < 0 ? 0 : idx) + delta + choices.length) % choices.length;
  clearError();
  setDropdownOpen(false);
  setSelectedChoice(choices[nextIdx]);
}

function choiceNameKey(choice = selectedChoice) {
  if (choice === "blank") return "none";
  if (choice === "custom") {
    const eng = ENGINES[customState.engine];
    const pack = customState.engine === "coopanion" ? customPackInput.value.trim() || customState.pack : "";
    return pack ? `${eng.driver}:${pack}` : eng.driver;
  }
  return choice;
}

function defaultNameForChoice(choice = selectedChoice) {
  if (choice === "blank") return isZhLocale() ? "宠物" : "Pet";
  if (choice === "custom") {
    if (customState.engine === "coopanion") {
      const pack = customPackInput.value.trim() || customState.pack;
      const ch = customState.characters.find((c) => c.id === pack);
      if (ch) return modelDisplayName(ch) || pack;
      if (pack) return pack;
      return "Coopanion";
    }
    return customState.modelName || "Live2D";
  }
  const model = findBuiltinModel(choice);
  return modelDisplayName(model) || (isZhLocale() ? "宠物" : "Pet");
}

function syncDefaultNameForChoice() {
  const key = choiceNameKey();
  const saved = loadedPet?.figureNames?.[key];
  const suggested =
    typeof saved === "string" && saved.trim() ? saved.trim() : defaultNameForChoice();
  nameInput.placeholder = suggested;
  if (!nameEditedByUser) {
    nameInput.value = suggested;
  }
}

function setSelectedChoice(choice) {
  const changed = selectedChoice !== choice;
  selectedChoice = choice;
  if (changed) nameEditedByUser = false;
  for (const opt of modelMenu.querySelectorAll("[data-model-option]")) {
    opt.setAttribute(
      "aria-selected",
      opt.getAttribute("data-model-option") === choice ? "true" : "false",
    );
  }
  renderTriggerLabel();
  renderStepControls();

  builtinDetailPanel.hidden = choice === "custom" || choice === "blank";
  customPanel.hidden = choice !== "custom";
  blankPanel.hidden = choice !== "blank";

  if (!builtinDetailPanel.hidden) renderBuiltinDetails();
  if (!customPanel.hidden) renderCustomPanel();
  renderPreviewBox();
  syncDefaultNameForChoice();
}

function parseWorkbenchScope() {
  const match = window.location.pathname.match(
    /\/api\/projects\/([^/]+)\/agents\/([^/]+)\/workbenches\//,
  );
  if (!match) return { projectId: null, agentId: null };
  return {
    projectId: decodeURIComponent(match[1]),
    agentId: decodeURIComponent(match[2]),
  };
}

async function resolveProjectId() {
  const fromPath = parseWorkbenchScope().projectId;
  if (fromPath) return fromPath;
  const res = await fetch(PROJECTS_URL, { credentials: "same-origin" });
  if (!res.ok) return "default_project";
  const body = await res.json();
  const projects = Array.isArray(body?.projects) ? body.projects : [];
  const first = projects[0];
  return (
    (typeof first?.projectId === "string" && first.projectId) ||
    (typeof first?.id === "string" && first.id) ||
    "default_project"
  );
}

async function ensureDriverEnabled(engineId) {
  const eng = ENGINES[engineId];
  if (!eng) return;
  if (engineStatus[engineId].installed) return;

  const projectId = await resolveProjectId();
  const installedUrl = `/api/projects/${encodeURIComponent(projectId)}/plugins/installed`;
  const getRes = await fetch(installedUrl, { credentials: "same-origin" });
  let existing = [];
  if (getRes.ok) {
    const data = await getRes.json();
    const rows = Array.isArray(data?.plugins) ? data.plugins : [];
    existing = rows
      .filter((p) => p && typeof p.specifier === "string" && p.everywhere === true)
      .map((p) => p.specifier);
  }
  const nextList = existing.includes(eng.driver) ? existing : [...existing, eng.driver];
  const putRes = await fetch(installedUrl, {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ plugins: nextList }),
  });
  if (!putRes.ok) {
    const postRes = await fetch(installedUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ specifier: eng.driver }),
    });
    if (!postRes.ok) {
      const detail = await postRes.text().catch(() => "");
      throw new Error(`Could not enable ${eng.label} (${postRes.status}): ${detail}`);
    }
  }
  engineStatus[engineId].installed = true;
}

async function saveEngineDir(engineId, dir) {
  const eng = ENGINES[engineId];
  const res = await fetch(PLUGIN_CONFIG_URL, {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: eng.configGroup,
      values: { [eng.dirKey]: dir },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Could not save folder (${res.status}): ${detail}`);
  }
  engineStatus[engineId].dir = dir;
}

async function downloadSelectedModel(modelId) {
  clearError();
  const model = findBuiltinModel(modelId);
  if (!model) return;
  downloadingIds.add(modelId);
  renderDropdownOptions();
  renderBuiltinDetails();
  showNotice(`Downloading ${model.name}…`);
  try {
    const res = await fetch(`${PET_MODELS_URL}/${encodeURIComponent(modelId)}/download`, {
      method: "POST",
      credentials: "same-origin",
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload?.message || `Download failed (${res.status})`);
    }
    await ensureDriverEnabled(model.engineId);
    if (typeof payload.localDir === "string" && payload.localDir) {
      await saveEngineDir(model.engineId, payload.localDir);
    }
    showNotice("");
    await refreshAll(false);
    setSelectedChoice(modelId);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
    showNotice("");
  } finally {
    downloadingIds.delete(modelId);
    renderDropdownOptions();
    setSelectedChoice(selectedChoice);
  }
}

async function inspectCustomFolder(saveOnValid) {
  clearError();
  const engineId = customEngineSelect.value === "cubism" ? "cubism" : "coopanion";
  const dir = customDirInput.value.trim();
  customState.engine = engineId;
  customState.dir = dir;

  if (!dir) {
    customState.valid = false;
    customState.characters = [];
    customState.message = "Enter a folder path.";
    renderCustomPanel();
    renderPreviewBox();
    return false;
  }

  customLoadBtn.disabled = true;
  const prevText = customLoadBtn.textContent;
  customLoadBtn.textContent = "…";
  try {
    const res = await fetch(`${PET_MODELS_URL}/inspect`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dir, engine: engineId }),
    });
    const data = await res.json().catch(() => ({}));
    customState.valid = Boolean(data.valid);
    customState.message = typeof data.message === "string" ? data.message : "";
    if (typeof data.dir === "string" && data.dir) {
      customState.dir = data.dir;
      customDirInput.value = data.dir;
    }
    if (engineId === "coopanion") {
      customState.modelName = "";
      customState.characters = Array.isArray(data.characters) ? data.characters : [];
      const currentPack = customPackInput.value.trim();
      if (
        customState.characters.length > 0 &&
        !customState.characters.some((c) => c.id === currentPack)
      ) {
        const preferred =
          customState.characters.find((c) => c.id === "whale") ??
          customState.characters.find((c) => c.hasLocalThumb) ??
          customState.characters[0];
        customState.pack = preferred.id;
        customPackInput.value = customState.pack;
      }
    } else {
      customState.characters = [];
      customState.pack = "";
      customState.modelName = typeof data.modelName === "string" ? data.modelName.trim() : "";
    }

    if (customState.valid && saveOnValid) {
      await ensureDriverEnabled(engineId);
      await saveEngineDir(engineId, customState.dir);
    }
    renderCustomPanel();
    renderPreviewBox();
    syncDefaultNameForChoice();
    return customState.valid;
  } catch (err) {
    customState.valid = false;
    customState.message = err instanceof Error ? err.message : String(err);
    renderCustomPanel();
    renderPreviewBox();
    return false;
  } finally {
    customLoadBtn.disabled = false;
    customLoadBtn.textContent = prevText;
  }
}

async function refreshAll(pickInitialChoice = false) {
  try {
    const [modelsRes, contribRes, cfgRes] = await Promise.all([
      fetch(PET_MODELS_URL, { credentials: "same-origin" }),
      fetch(CONTRIBUTIONS_URL, { credentials: "same-origin" }),
      fetch(PLUGIN_CONFIG_URL, { credentials: "same-origin" }),
    ]);

    if (modelsRes.ok) {
      const data = await modelsRes.json();
      catalogModels = Array.isArray(data?.models) ? data.models : [];
    }

    const runningModules = new Set();
    if (contribRes.ok) {
      const contrib = await contribRes.json();
      if (Array.isArray(contrib?.modules)) {
        for (const m of contrib.modules) runningModules.add(String(m));
      }
    }

    const configMap = new Map();
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      const list = Array.isArray(cfg?.plugins) ? cfg.plugins : [];
      for (const group of list) {
        if (group && typeof group.name === "string") {
          configMap.set(group.name, group.values ?? {});
        }
      }
    }

    for (const [engineId, meta] of Object.entries(ENGINES)) {
      const installed = runningModules.has(meta.serverModule);
      const values = configMap.get(meta.configGroup) ?? {};
      const dir = typeof values[meta.dirKey] === "string" ? values[meta.dirKey] : "";
      engineStatus[engineId] = { installed, dir };
    }

    renderDropdownOptions();

    if (pickInitialChoice) {
      const fig = loadedPet?.figure ?? {};
      const savedDriver = typeof fig.driver === "string" ? fig.driver : "";
      const savedModelId = typeof fig.modelId === "string" ? fig.modelId : "";
      const savedPack = typeof fig.pack === "string" ? fig.pack.trim() : "";

      if (savedDriver === "none" || (loadedPet?.onboarded === true && savedDriver === "")) {
        setSelectedChoice("blank");
      } else if (savedModelId && findBuiltinModel(savedModelId)) {
        setSelectedChoice(savedModelId);
      } else if (savedDriver && DRIVER_TO_ENGINE[savedDriver]) {
        const engId = DRIVER_TO_ENGINE[savedDriver];
        customState.engine = engId;
        customState.dir = engineStatus[engId].dir;
        customState.pack = savedPack;
        if (customState.dir) {
          setSelectedChoice("custom");
          await inspectCustomFolder(false);
        } else {
          const matchingInstalled = catalogModels.find(
            (m) => m.driver === savedDriver && m.installed,
          );
          setSelectedChoice(matchingInstalled ? matchingInstalled.id : "custom");
        }
      } else {
        const readyBuiltin = catalogModels.find((m) => m.installed);
        if (readyBuiltin) {
          setSelectedChoice(readyBuiltin.id);
        } else if (engineStatus.coopanion.dir) {
          customState.engine = "coopanion";
          customState.dir = engineStatus.coopanion.dir;
          setSelectedChoice("custom");
          await inspectCustomFolder(false);
        } else if (engineStatus.cubism.dir) {
          customState.engine = "cubism";
          customState.dir = engineStatus.cubism.dir;
          setSelectedChoice("custom");
          await inspectCustomFolder(false);
        } else if (catalogModels.length > 0) {
          setSelectedChoice(catalogModels[0].id);
        } else {
          setSelectedChoice("blank");
        }
      }
    } else {
      setSelectedChoice(selectedChoice);
    }
  } catch (err) {
    showError(`Failed to load models: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function showDone(pet) {
  const name =
    typeof pet?.name === "string" && pet.name.trim()
      ? pet.name.trim()
      : defaultNameForChoice();
  const fullness = typeof pet?.fullness === "number" ? pet.fullness : 80;
  const food = typeof pet?.food === "number" ? pet.food : 3;
  doneHeading.textContent = `${name} is ready!`;
  doneStats.textContent = `${fullness}/100 · ${food} food`;
  doneBanner.hidden = false;
  saveBtn.textContent = "Save changes";
}

async function loadInitialState() {
  agentPromptEl.textContent = AGENT_SETUP_PROMPT;
  try {
    const res = await fetch(PET_STATE_URL, { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      const pet = data?.state?.pet ?? {};
      loadedPet = pet;
      if (typeof pet.area === "string" && VALID_AREAS.has(pet.area)) {
        areaSelect.value = pet.area;
      }
      if (typeof pet.talk === "string") {
        talkSelect.value = pet.talk === "off" ? "quiet" : pet.talk;
      }
      if (typeof pet.figure?.pack === "string" && pet.figure.pack.trim()) {
        customState.pack = pet.figure.pack.trim();
        customPackInput.value = customState.pack;
      }
    }
  } catch {
    loadedPet = null;
  }

  await refreshAll(true);
  const existingName =
    typeof loadedPet?.name === "string" && loadedPet.name.trim() ? loadedPet.name.trim() : "";
  if (existingName && existingName !== "Pingu") {
    nameInput.value = existingName;
  } else {
    nameEditedByUser = false;
    syncDefaultNameForChoice();
  }
  if (loadedPet?.onboarded === true) {
    showDone(loadedPet);
  }
}

modelTrigger.addEventListener("click", () => {
  setDropdownOpen(modelMenu.hidden);
});

modelTrigger.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
    if (modelMenu.hidden) {
      event.preventDefault();
      setDropdownOpen(true);
      const active =
        modelMenu.querySelector('[aria-selected="true"]') ??
        modelMenu.querySelector("[data-model-option]");
      active?.focus();
    }
  } else if (event.key === "Escape") {
    setDropdownOpen(false);
  }
});

modelMenu.addEventListener("keydown", (event) => {
  const items = [...modelMenu.querySelectorAll("[data-model-option]")];
  const idx = items.indexOf(document.activeElement);
  if (event.key === "ArrowDown") {
    event.preventDefault();
    items[(idx + 1) % items.length]?.focus();
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    items[(idx - 1 + items.length) % items.length]?.focus();
  } else if (event.key === "Escape") {
    event.preventDefault();
    setDropdownOpen(false);
    modelTrigger.focus();
  }
});

document.addEventListener("click", (event) => {
  if (!modelMenu.hidden && !modelDropdown.contains(event.target)) {
    setDropdownOpen(false);
  }
});

builtinDownloadBtn.addEventListener("click", () => {
  if (selectedChoice !== "custom" && selectedChoice !== "blank") {
    void downloadSelectedModel(selectedChoice);
  }
});

customEngineSelect.addEventListener("change", () => {
  const nextEngine = customEngineSelect.value === "cubism" ? "cubism" : "coopanion";
  customState.engine = nextEngine;
  customState.dir = engineStatus[nextEngine].dir;
  customState.characters = [];
  customState.valid = false;
  customState.message = "";
  renderCustomPanel();
  renderPreviewBox();
});

const pickerState = {
  projectId: "",
  path: "",
  parent: null,
  platform: "posix",
  entries: [],
  places: [],
  placesLoaded: false,
};

function joinServerPath(base, name, platform) {
  const sep = platform === "win32" ? "\\" : "/";
  if (!base) return name;
  return base.endsWith("/") || base.endsWith("\\") ? `${base}${name}` : `${base}${sep}${name}`;
}

function setPickerError(message) {
  pickerErrorEl.textContent = message || "";
  pickerErrorEl.hidden = !message;
}

function renderPickerPlaces() {
  pickerPlacesEl.textContent = "";
  if (pickerState.places.length === 0) {
    pickerPlacesEl.hidden = true;
    return;
  }
  pickerPlacesEl.hidden = false;
  for (const place of pickerState.places) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "picker-place-btn";
    btn.textContent = place.label;
    btn.title = place.path;
    btn.addEventListener("click", () => void loadPickerDir(place.path));
    pickerPlacesEl.appendChild(btn);
  }
}

function renderPickerEntries() {
  pickerListEl.textContent = "";
  const showHidden = pickerShowHiddenEl.checked;
  const visible = pickerState.entries.filter(
    (entry) => showHidden || (!entry.hidden && !entry.name.startsWith(".")),
  );
  const dirs = visible.filter((e) => e.kind === "dir");
  const modelFiles = visible.filter(
    (e) =>
      e.kind === "file" &&
      (e.name === "figure.json" || e.name.toLowerCase().endsWith(".model3.json")),
  );

  if (dirs.length === 0 && modelFiles.length === 0) {
    const empty = document.createElement("div");
    empty.className = "picker-empty";
    empty.textContent = "No subfolders here.";
    pickerListEl.appendChild(empty);
    return;
  }

  for (const file of modelFiles) {
    const row = document.createElement("div");
    row.className = "picker-row";
    row.setAttribute("data-kind", "file");
    const main = document.createElement("span");
    main.className = "picker-row-main";
    main.appendChild(makeBadgeEl("picker-row-name", file.name));
    row.appendChild(main);
    row.appendChild(makeBadgeEl("picker-marker", "Model file"));
    pickerListEl.appendChild(row);
  }

  for (const dir of dirs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "picker-row";
    btn.setAttribute("role", "option");
    btn.setAttribute("data-kind", "dir");
    btn.setAttribute("data-dir-name", dir.name);
    const main = document.createElement("span");
    main.className = "picker-row-main";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "1.5");
    icon.setAttribute("stroke-linejoin", "round");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", "M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.3 1.5h4.7A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5v-7Z");
    icon.appendChild(p);
    main.appendChild(icon);
    main.appendChild(makeBadgeEl("picker-row-name", dir.name));
    btn.appendChild(main);
    btn.addEventListener("click", () => {
      const nextPath = joinServerPath(pickerState.path, dir.name, pickerState.platform);
      void loadPickerDir(nextPath);
    });
    pickerListEl.appendChild(btn);
  }
}

async function loadPickerDir(requestedPath, withPlaces = false) {
  setPickerError("");
  pickerListEl.textContent = "";
  const loading = document.createElement("div");
  loading.className = "picker-empty";
  loading.textContent = "Loading…";
  pickerListEl.appendChild(loading);

  try {
    if (!pickerState.projectId) {
      pickerState.projectId = await resolveProjectId();
    }
    const qs = new URLSearchParams();
    if (requestedPath) qs.set("path", requestedPath);
    if (withPlaces && !requestedPath) qs.set("places", "1");
    const url = `/api/projects/${encodeURIComponent(pickerState.projectId)}/dirs?${qs.toString()}`;
    const res = await fetch(url, { credentials: "same-origin" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || data?.message || `Could not open folder (${res.status})`);
    }
    pickerState.path = typeof data.path === "string" ? data.path : requestedPath || "";
    pickerState.parent = typeof data.parent === "string" ? data.parent : null;
    pickerState.platform = typeof data.platform === "string" ? data.platform : "posix";
    pickerState.entries = Array.isArray(data.entries) ? data.entries : [];

    if (withPlaces && !pickerState.placesLoaded) {
      const places = [];
      if (pickerState.path) places.push({ label: "Home", path: pickerState.path });
      if (Array.isArray(data.standardFolders)) {
        for (const f of data.standardFolders) {
          if (f && typeof f.path === "string" && typeof f.name === "string") {
            places.push({ label: f.name, path: f.path });
          }
        }
      }
      if (Array.isArray(data.locations)) {
        for (const loc of data.locations) {
          if (loc && typeof loc.path === "string") {
            places.push({ label: loc.label || loc.path, path: loc.path });
          }
        }
      }
      const seen = new Set();
      pickerState.places = places.filter((p) => {
        if (seen.has(p.path)) return false;
        seen.add(p.path);
        return true;
      });
      pickerState.placesLoaded = true;
      renderPickerPlaces();
    }

    pickerPathInput.value = pickerState.path;
    pickerUpBtn.disabled = !pickerState.parent;
    pickerSelectBtn.disabled = !pickerState.path;
    renderPickerEntries();
  } catch (err) {
    pickerListEl.textContent = "";
    setPickerError(err instanceof Error ? err.message : String(err));
  }
}

async function openFolderPicker() {
  pickerBackdrop.hidden = false;
  const startPath = customDirInput.value.trim();
  if (!pickerState.placesLoaded) {
    await loadPickerDir("", true);
    if (startPath) {
      await loadPickerDir(startPath, false);
    }
  } else {
    await loadPickerDir(startPath || pickerState.path, false);
  }
  pickerPathInput.focus();
}

function closeFolderPicker() {
  pickerBackdrop.hidden = true;
  customBrowseBtn.focus();
}

modelPrevBtn.addEventListener("click", () => stepSelectedChoice(-1));
modelNextBtn.addEventListener("click", () => stepSelectedChoice(1));

customBrowseBtn.addEventListener("click", () => void openFolderPicker());
pickerCloseBtn.addEventListener("click", closeFolderPicker);
pickerCancelBtn.addEventListener("click", closeFolderPicker);
pickerBackdrop.addEventListener("click", (event) => {
  if (event.target === pickerBackdrop) closeFolderPicker();
});
pickerUpBtn.addEventListener("click", () => {
  if (pickerState.parent) void loadPickerDir(pickerState.parent);
});
pickerGoBtn.addEventListener("click", () => {
  const next = pickerPathInput.value.trim();
  if (next) void loadPickerDir(next);
});
pickerPathInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    const next = pickerPathInput.value.trim();
    if (next) void loadPickerDir(next);
  }
});
pickerShowHiddenEl.addEventListener("change", renderPickerEntries);
pickerSelectBtn.addEventListener("click", () => {
  if (!pickerState.path) return;
  customDirInput.value = pickerState.path;
  customState.dir = pickerState.path;
  closeFolderPicker();
  void inspectCustomFolder(true);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !pickerBackdrop.hidden) {
    event.preventDefault();
    closeFolderPicker();
  }
});

customLoadBtn.addEventListener("click", () => void inspectCustomFolder(true));
customPackInput.addEventListener("input", () => {
  customState.pack = customPackInput.value.trim();
  renderPreviewBox();
});

copyAgentPromptBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(AGENT_SETUP_PROMPT);
    copyFeedbackEl.textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents(agentPromptEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    copyFeedbackEl.textContent = "Selected";
  }
});

refreshModelsBtn.addEventListener("click", () => void refreshAll(false));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const name = nameInput.value.trim();
  if (!name) {
    showError("Enter a name.");
    return;
  }
  const area = areaSelect.value || "page";
  const talk = TALK_VALUES[talkSelect.value] ?? "normal";

  saveBtn.disabled = true;
  try {
    let figure;
    if (selectedChoice === "blank") {
      figure = { driver: "none", rev: Date.now() };
    } else if (selectedChoice === "custom") {
      const ok = await inspectCustomFolder(true);
      if (!ok) {
        showError(customState.message || "Invalid model folder.");
        return;
      }
      const eng = ENGINES[customState.engine];
      const pack = customState.engine === "coopanion" ? customPackInput.value.trim() : "";
      const activeChar =
        customState.engine === "coopanion"
          ? customState.characters.find((c) => c.id === pack) ?? null
          : null;
      const characterName = activeChar?.name || customState.modelName || pack || undefined;
      const characterNameZh = activeChar?.nameZh || undefined;
      figure = {
        driver: eng.driver,
        rev: Date.now(),
        ...(pack ? { pack } : {}),
        ...(characterName ? { characterName } : {}),
        ...(characterNameZh ? { characterNameZh } : {}),
        ...(activeChar?.description ? { characterAbout: activeChar.description } : {}),
      };
    } else {
      const model = findBuiltinModel(selectedChoice);
      if (!model) {
        showError("Select a model.");
        return;
      }
      if (!model.installed) {
        await downloadSelectedModel(model.id);
        const refreshed = findBuiltinModel(model.id);
        if (!refreshed?.installed) {
          return;
        }
      } else {
        await ensureDriverEnabled(model.engineId);
        await saveEngineDir(model.engineId, model.localDir);
      }
      figure = {
        driver: model.driver,
        modelId: model.id,
        characterName: model.name,
        ...(model.nameZh ? { characterNameZh: model.nameZh } : {}),
        characterAbout: model.description,
        rev: Date.now(),
        ...(model.pack ? { pack: model.pack } : {}),
      };
    }

    const scope = parseWorkbenchScope();
    const prevFig = loadedPet?.figure ?? {};
    const figureChanged =
      prevFig.driver !== figure.driver ||
      prevFig.modelId !== figure.modelId ||
      prevFig.pack !== figure.pack ||
      loadedPet?.name !== name;
    const figureKey = choiceNameKey();
    const nextFigureNames = {
      ...(loadedPet?.figureNames && typeof loadedPet.figureNames === "object"
        ? loadedPet.figureNames
        : {}),
      [figureKey]: name,
    };
    const petPatch = {
      name,
      figureNames: nextFigureNames,
      area,
      talk,
      onboarded: true,
      figure,
      ...(scope.projectId ? { projectId: scope.projectId } : {}),
      ...(scope.agentId ? { agentId: scope.agentId } : {}),
      ...(figureChanged ? { chatSessionId: null, chatFigureKey: null } : {}),
    };
    if (loadedPet?.onboarded !== true) {
      petPatch.fullness = typeof loadedPet?.fullness === "number" ? loadedPet.fullness : 80;
      petPatch.food = typeof loadedPet?.food === "number" ? loadedPet.food : 3;
      petPatch.gift = true;
    }

    const res = await fetch(PET_STATE_URL, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pet: petPatch }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Could not save (${res.status}): ${detail}`);
    }
    const payload = await res.json();
    loadedPet = payload?.state?.pet ?? { ...loadedPet, ...petPatch };
    await fetch("../api/complete", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, driver: figure.driver }),
    }).catch(() => undefined);
    showDone(loadedPet);
    notifyHostPetUpdated();
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    saveBtn.disabled = false;
  }
});

nameInput.addEventListener("input", () => {
  nameEditedByUser = nameInput.value.trim().length > 0;
});

void loadInitialState();
