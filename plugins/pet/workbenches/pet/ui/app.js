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
const TALK_VALUES = { quiet: "off", off: "off", rare: "rare", normal: "normal", chatty: "chatty" };

const pageTitle = document.getElementById("page-title");
const heroAgentPill = document.getElementById("hero-agent-pill");
const heroStatsPill = document.getElementById("hero-stats-pill");
const errorEl = document.getElementById("error");
const statusBannerEl = document.getElementById("status-banner");
const modelNoticeEl = document.getElementById("model-notice");
const refreshModelsBtn = document.getElementById("refresh-models-btn");

const modelDropdown = document.getElementById("model-dropdown");
const modelTrigger = document.getElementById("model-trigger");
const modelTriggerContent = document.getElementById("model-trigger-content");
const modelMenu = document.getElementById("model-menu");
const modelPrevBtn = document.getElementById("model-prev-btn");
const modelNextBtn = document.getElementById("model-next-btn");
const modelCounterEl = document.getElementById("model-counter");

const previewImg = document.getElementById("preview-img");
const previewPlaceholder = document.getElementById("preview-placeholder");
const placeholderCaption = document.getElementById("placeholder-caption");

const builtinDetailPanel = document.getElementById("builtin-detail-panel");
const builtinNameEl = document.getElementById("builtin-name");
const builtinEngineBadge = document.getElementById("builtin-engine-badge");
const builtinStatusPill = document.getElementById("builtin-status-pill");
const builtinDescEl = document.getElementById("builtin-desc");
const builtinSourceMeta = document.getElementById("builtin-source-meta");
const builtinApplyBtn = document.getElementById("builtin-apply-btn");
const builtinPreviewLink = document.getElementById("builtin-preview-link");

const customPanel = document.getElementById("custom-model-panel");
const customEngineSelect = document.getElementById("custom-engine");
const customDirLabel = document.getElementById("custom-dir-label");
const customDirInput = document.getElementById("custom-dir");
const customBrowseBtn = document.getElementById("custom-browse-btn");
const customLoadBtn = document.getElementById("custom-load-btn");
const customApplyBtn = document.getElementById("custom-apply-btn");
const customStatusPill = document.getElementById("custom-status-pill");
const customInspectMsg = document.getElementById("custom-inspect-msg");
const customCharSection = document.getElementById("custom-character-section");
const customCharList = document.getElementById("custom-character-list");
const customPackInput = document.getElementById("custom-pack-input");

const nonePanel = document.getElementById("none-model-panel");
const noneApplyBtn = document.getElementById("none-apply-btn");

const agentSelect = document.getElementById("pet-agent-select");
const agentBadge = document.getElementById("agent-active-badge");
const agentSaveBtn = document.getElementById("agent-save-btn");

const statFullnessEl = document.getElementById("stat-fullness");
const statFoodEl = document.getElementById("stat-food");
const statCoinsEl = document.getElementById("stat-coins");
const careStreakEl = document.getElementById("care-streak");
const careFeedBtn = document.getElementById("care-feed-btn");
const careCheckinBtn = document.getElementById("care-checkin-btn");
const careBuyBtn = document.getElementById("care-buy-btn");

const form = document.getElementById("settings-form");
const nameInput = document.getElementById("pet-name");
const areaSelect = document.getElementById("pet-area");
const talkSelect = document.getElementById("pet-talk");
const saveBtn = document.getElementById("save-btn");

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

let loadedPet = {};
let catalogModels = [];
let downloadingIds = new Set();
let selectedChoice = "none";
let activeProjectId = "default_project";
let availableAgents = [];

const engineStatus = {
  coopanion: { installed: false, dir: "" },
  cubism: { installed: false, dir: "" },
};

const customState = {
  engine: "coopanion",
  dir: "",
  pack: "",
  characters: [],
  valid: false,
  message: "",
};

function localDay(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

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

function showStatus(message) {
  if (!message) {
    statusBannerEl.textContent = "";
    statusBannerEl.hidden = true;
    return;
  }
  statusBannerEl.textContent = message;
  statusBannerEl.hidden = false;
}

function showModelNotice(message) {
  if (!message) {
    modelNoticeEl.textContent = "";
    modelNoticeEl.hidden = true;
    return;
  }
  modelNoticeEl.textContent = message;
  modelNoticeEl.hidden = false;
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

function makeBadgeEl(className, text, attrs = {}) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  for (const [k, v] of Object.entries(attrs)) span.setAttribute(k, v);
  return span;
}

function findBuiltinModel(id) {
  return catalogModels.find((m) => m.id === id) ?? null;
}

function orderedChoices() {
  return [...catalogModels.map((m) => m.id), "custom", "none"];
}

function setDropdownOpen(open) {
  modelDropdown.setAttribute("data-open", open ? "true" : "false");
  modelTrigger.setAttribute("aria-expanded", open ? "true" : "false");
  modelMenu.hidden = !open;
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
  if (selectedChoice === "none") {
    setPreviewImage(null, "", "Figure hidden.");
    return;
  }
  if (selectedChoice === "custom") {
    if (customState.engine === "coopanion" && customState.valid && customState.dir) {
      const activePack = customPackInput.value.trim() || customState.pack;
      const ch = customState.characters.find((c) => c.id === activePack);
      if (ch?.hasLocalThumb) {
        const qs = new URLSearchParams({ dir: customState.dir, pack: activePack });
        setPreviewImage(`${PET_MODELS_URL}/preview?${qs.toString()}`, ch.name || activePack, "No preview image.");
        return;
      }
    }
    setPreviewImage(null, "", customState.valid ? "No preview image." : "Preview is not available until loaded.");
    return;
  }
  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    setPreviewImage(null, "", "No preview.");
    return;
  }
  if (model.installed && model.hasLocalThumb) {
    const qs = new URLSearchParams({ model: model.id });
    setPreviewImage(`${PET_MODELS_URL}/preview?${qs.toString()}`, model.name, "No preview image.");
    return;
  }
  setPreviewImage(null, "", model.installed ? "No preview image." : "Preview is not available until download.");
}

function isModelActive(model) {
  const fig = loadedPet?.figure ?? {};
  return (
    fig.driver === model.driver &&
    (fig.modelId === model.id || (model.pack && fig.pack === model.pack))
  );
}

function renderBuiltinDetails() {
  const model = findBuiltinModel(selectedChoice);
  if (!model) return;
  const isDownloading = downloadingIds.has(model.id);
  const active = isModelActive(model);
  builtinNameEl.textContent = model.name;
  builtinEngineBadge.textContent = model.engine;
  builtinEngineBadge.className = `engine-badge engine-badge-${model.engineId}`;
  builtinDescEl.textContent = model.description;
  builtinSourceMeta.textContent = `${model.sourceLabel} · ${model.licenseNote}`;
  builtinPreviewLink.href = model.previewPageUrl || model.sourceUrl;

  if (isDownloading) {
    builtinStatusPill.textContent = "Downloading…";
    builtinStatusPill.setAttribute("data-state", "downloading");
    builtinApplyBtn.disabled = true;
    builtinApplyBtn.textContent = "Downloading…";
  } else if (active) {
    builtinStatusPill.textContent = "Active";
    builtinStatusPill.setAttribute("data-state", "ready");
    builtinApplyBtn.disabled = true;
    builtinApplyBtn.textContent = "Active";
  } else if (model.installed) {
    builtinStatusPill.textContent = "Ready";
    builtinStatusPill.setAttribute("data-state", "ready");
    builtinApplyBtn.disabled = false;
    builtinApplyBtn.textContent = "Apply model";
  } else {
    builtinStatusPill.textContent = "Not downloaded";
    builtinStatusPill.setAttribute("data-state", "not-installed");
    builtinApplyBtn.disabled = false;
    builtinApplyBtn.textContent = "Download & apply";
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
  const hasDir = customState.dir.trim().length > 0;
  if (customState.valid && hasDir) {
    customStatusPill.textContent = "Ready";
    customStatusPill.setAttribute("data-state", "ready");
  } else if (hasDir) {
    customStatusPill.textContent = "Needs check";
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
      const active = (customPackInput.value.trim() || customState.pack) === ch.id;
      btn.setAttribute("data-active", active ? "true" : "false");
      btn.textContent = ch.name && ch.name !== ch.id ? `${ch.name} (${ch.id})` : ch.id;
      btn.addEventListener("click", () => {
        customState.pack = ch.id;
        customPackInput.value = ch.id;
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

function renderTriggerLabel() {
  modelTriggerContent.textContent = "";
  if (selectedChoice === "custom") {
    modelTriggerContent.textContent = "Use local model folder";
    return;
  }
  if (selectedChoice === "none") {
    modelTriggerContent.textContent = "Hide figure";
    return;
  }
  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    modelTriggerContent.textContent = "Select a model";
    return;
  }
  modelTriggerContent.appendChild(makeBadgeEl("model-option-name", model.name));
  modelTriggerContent.appendChild(makeBadgeEl(`engine-badge engine-badge-${model.engineId}`, model.engine));
  if (isModelActive(model)) {
    modelTriggerContent.appendChild(makeBadgeEl("status-pill", "Active", { "data-state": "ready" }));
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
  const label1 = document.createElement("div");
  label1.className = "model-group-label";
  label1.textContent = "Built-in models";
  modelMenu.appendChild(label1);

  for (const model of catalogModels) {
    const isDl = downloadingIds.has(model.id);
    const active = isModelActive(model);
    modelMenu.appendChild(
      makeDropdownOption({
        value: model.id,
        label: model.name,
        engineId: model.engineId,
        engineLabel: model.engine,
        statusText: isDl ? "Downloading…" : active ? "Active" : model.installed ? "Ready" : "",
        statusState: isDl ? "downloading" : "ready",
      }),
    );
  }

  const div = document.createElement("div");
  div.className = "model-group-divider";
  modelMenu.appendChild(div);

  const label2 = document.createElement("div");
  label2.className = "model-group-label";
  label2.textContent = "Other";
  modelMenu.appendChild(label2);

  modelMenu.appendChild(makeDropdownOption({ value: "custom", label: "Use local model folder" }));
  modelMenu.appendChild(makeDropdownOption({ value: "none", label: "Hide figure" }));
  renderTriggerLabel();
}

function setSelectedChoice(choice) {
  selectedChoice = choice;
  for (const opt of modelMenu.querySelectorAll("[data-model-option]")) {
    opt.setAttribute("aria-selected", opt.getAttribute("data-model-option") === choice ? "true" : "false");
  }
  renderTriggerLabel();
  renderStepControls();

  builtinDetailPanel.hidden = choice === "custom" || choice === "none";
  customPanel.hidden = choice !== "custom";
  nonePanel.hidden = choice !== "none";

  if (!builtinDetailPanel.hidden) renderBuiltinDetails();
  if (!customPanel.hidden) renderCustomPanel();
  renderPreviewBox();
}

function renderCareAndHero() {
  const pet = loadedPet ?? {};
  const name = typeof pet.name === "string" && pet.name.trim() ? pet.name.trim() : "Pingu";
  const fullness = typeof pet.fullness === "number" ? Math.round(pet.fullness) : 80;
  const food = typeof pet.food === "number" ? Math.round(pet.food) : 3;
  const coins = typeof pet.coins === "number" ? Number(pet.coins.toFixed(2)) : 0;
  const today = localDay();
  const checkedInToday = pet.checkin?.last === today;
  const streak = typeof pet.checkin?.streak === "number" ? pet.checkin.streak : 0;

  pageTitle.textContent = `${name} · Settings`;
  heroStatsPill.textContent = `${fullness}/100 · ${food} treats · ${coins.toFixed(2)} coins`;
  statFullnessEl.textContent = `${fullness} / 100`;
  statFoodEl.textContent = `${food}`;
  statCoinsEl.textContent = coins.toFixed(2);
  careStreakEl.textContent = streak > 0 ? `${streak}-day streak` : "";
  careFeedBtn.disabled = food < 1 || fullness >= 100;
  careCheckinBtn.disabled = checkedInToday;
  careCheckinBtn.textContent = checkedInToday ? "Checked in today" : "Daily check-in (+1)";
  careBuyBtn.disabled = coins < 1;

  const activeAgentId = resolveCurrentAgentId();
  const ag = availableAgents.find((a) => a.agentId === activeAgentId);
  const label = ag && ag.name !== ag.agentId ? `${ag.name} (${ag.agentId})` : activeAgentId || "—";
  heroAgentPill.textContent = `Agent: ${label}`;
  agentBadge.textContent = label;
}

function resolveCurrentAgentId() {
  if (typeof loadedPet?.agentId === "string" && loadedPet.agentId.trim()) {
    return loadedPet.agentId.trim();
  }
  const scope = parseWorkbenchScope();
  if (scope.agentId) return scope.agentId;
  const petAgent =
    availableAgents.find((a) => a.agentId === "pet") ??
    availableAgents.find((a) => a.agentId === "default_agent") ??
    availableAgents[0];
  return petAgent?.agentId ?? "default_agent";
}

async function patchPet(petPatch, statusText) {
  clearError();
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
  renderCareAndHero();
  renderDropdownOptions();
  if (!builtinDetailPanel.hidden) renderBuiltinDetails();
  notifyHostPetUpdated();
  if (statusText) showStatus(statusText);
}

async function ensureDriverEnabled(engineId) {
  const eng = ENGINES[engineId];
  if (!eng || engineStatus[engineId].installed) return;
  const installedUrl = `${PROJECTS_URL}/${encodeURIComponent(activeProjectId)}/plugins/installed`;
  let existing = [];
  const getRes = await fetch(installedUrl, { credentials: "same-origin" });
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
    await fetch(installedUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ specifier: eng.driver }),
    });
  }
  engineStatus[engineId].installed = true;
}

async function saveEngineDir(engineId, dir) {
  const eng = ENGINES[engineId];
  const res = await fetch(PLUGIN_CONFIG_URL, {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: eng.configGroup, values: { [eng.dirKey]: dir } }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Could not save folder (${res.status}): ${detail}`);
  }
  engineStatus[engineId].dir = dir;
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
      customState.characters = Array.isArray(data.characters) ? data.characters : [];
      const curPack = customPackInput.value.trim();
      if (customState.characters.length > 0 && !customState.characters.some((c) => c.id === curPack)) {
        const preferred =
          customState.characters.find((c) => c.id === "whale") ?? customState.characters[0];
        customState.pack = preferred.id;
        customPackInput.value = preferred.id;
      }
    } else {
      customState.characters = [];
      customState.pack = "";
    }
    if (customState.valid && saveOnValid) {
      await ensureDriverEnabled(engineId);
      await saveEngineDir(engineId, customState.dir);
    }
    renderCustomPanel();
    renderPreviewBox();
    return customState.valid;
  } catch (err) {
    customState.valid = false;
    customState.message = err instanceof Error ? err.message : String(err);
    renderCustomPanel();
    renderPreviewBox();
    return false;
  } finally {
    customLoadBtn.disabled = false;
  }
}

async function applyBuiltinModel(modelId) {
  clearError();
  const model = findBuiltinModel(modelId);
  if (!model) return;
  downloadingIds.add(modelId);
  renderDropdownOptions();
  renderBuiltinDetails();
  try {
    let targetDir = model.localDir;
    if (!model.installed) {
      showModelNotice(`Downloading ${model.name}…`);
      const res = await fetch(`${PET_MODELS_URL}/${encodeURIComponent(modelId)}/download`, {
        method: "POST",
        credentials: "same-origin",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.message || `Download failed (${res.status})`);
      if (typeof payload.localDir === "string" && payload.localDir) targetDir = payload.localDir;
    }
    await ensureDriverEnabled(model.engineId);
    await saveEngineDir(model.engineId, targetDir);
    await patchPet(
      {
        figure: {
          driver: model.driver,
          modelId: model.id,
          characterName: model.name,
          characterAbout: model.description,
          rev: Date.now(),
          ...(model.pack ? { pack: model.pack } : {}),
        },
        chatSessionId: null,
        chatFigureKey: null,
      },
      `Switched appearance to ${model.name}.`,
    );
    showModelNotice("");
    await refreshCatalog(false);
    setSelectedChoice(modelId);
  } catch (err) {
    showModelNotice("");
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    downloadingIds.delete(modelId);
    renderDropdownOptions();
    setSelectedChoice(selectedChoice);
  }
}

async function loadAgents() {
  const scope = parseWorkbenchScope();
  if (scope.projectId) {
    activeProjectId = scope.projectId;
  } else {
    try {
      const res = await fetch(PROJECTS_URL, { credentials: "same-origin" });
      if (res.ok) {
        const body = await res.json();
        const first = Array.isArray(body?.projects) ? body.projects[0] : null;
        if (first?.projectId || first?.id) activeProjectId = first.projectId || first.id;
      }
    } catch {
      // keep default_project
    }
  }

  try {
    const res = await fetch(`${PROJECTS_URL}/${encodeURIComponent(activeProjectId)}/agents`, {
      credentials: "same-origin",
    });
    if (res.ok) {
      const body = await res.json();
      availableAgents = (Array.isArray(body?.agents) ? body.agents : [])
        .filter((a) => a && typeof a.agentId === "string" && a.agentId !== "system_agent" && !a.system)
        .map((a) => ({
          agentId: a.agentId,
          name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : a.agentId,
        }));
    }
  } catch {
    availableAgents = [];
  }

  const currentId = resolveCurrentAgentId();
  agentSelect.textContent = "";
  const list =
    availableAgents.length > 0 ? availableAgents : [{ agentId: currentId, name: currentId }];
  for (const ag of list) {
    const opt = document.createElement("option");
    opt.value = ag.agentId;
    opt.textContent = ag.name !== ag.agentId ? `${ag.name} (${ag.agentId})` : ag.agentId;
    agentSelect.appendChild(opt);
  }
  agentSelect.value = currentId;
  renderCareAndHero();
}

async function refreshCatalog(pickInitial = false) {
  const [modelsRes, contribRes, cfgRes] = await Promise.all([
    fetch(PET_MODELS_URL, { credentials: "same-origin" }),
    fetch(CONTRIBUTIONS_URL, { credentials: "same-origin" }),
    fetch(PLUGIN_CONFIG_URL, { credentials: "same-origin" }),
  ]);
  if (modelsRes.ok) {
    const data = await modelsRes.json();
    catalogModels = Array.isArray(data?.models) ? data.models : [];
  }
  const running = new Set();
  if (contribRes.ok) {
    const contrib = await contribRes.json();
    for (const m of contrib?.modules ?? []) running.add(String(m));
  }
  const cfgMap = new Map();
  if (cfgRes.ok) {
    const cfg = await cfgRes.json();
    for (const group of cfg?.plugins ?? []) {
      if (group?.name) cfgMap.set(group.name, group.values ?? {});
    }
  }
  for (const [id, meta] of Object.entries(ENGINES)) {
    const values = cfgMap.get(meta.configGroup) ?? {};
    engineStatus[id] = {
      installed: running.has(meta.serverModule),
      dir: typeof values[meta.dirKey] === "string" ? values[meta.dirKey] : "",
    };
  }
  renderDropdownOptions();

  if (pickInitial) {
    const fig = loadedPet?.figure ?? {};
    if (fig.driver === "none") {
      setSelectedChoice("none");
    } else if (fig.modelId && findBuiltinModel(fig.modelId)) {
      setSelectedChoice(fig.modelId);
    } else if (fig.driver && DRIVER_TO_ENGINE[fig.driver]) {
      const engId = DRIVER_TO_ENGINE[fig.driver];
      const byPack = fig.pack ? catalogModels.find((m) => m.driver === fig.driver && m.pack === fig.pack) : null;
      if (byPack) {
        setSelectedChoice(byPack.id);
      } else {
        customState.engine = engId;
        customState.dir = engineStatus[engId].dir;
        customState.pack = typeof fig.pack === "string" ? fig.pack : "";
        setSelectedChoice("custom");
        if (customState.dir) await inspectCustomFolder(false);
      }
    } else if (catalogModels.length > 0) {
      setSelectedChoice(catalogModels[0].id);
    } else {
      setSelectedChoice("none");
    }
  } else {
    setSelectedChoice(selectedChoice);
  }
}

/* ---------- Folder picker ---------- */

const pickerState = {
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

function renderPickerPlaces() {
  pickerPlacesEl.textContent = "";
  pickerPlacesEl.hidden = pickerState.places.length === 0;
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
    (e) => showHidden || (!e.hidden && !e.name.startsWith(".")),
  );
  const dirs = visible.filter((e) => e.kind === "dir");
  const modelFiles = visible.filter(
    (e) => e.kind === "file" && (e.name === "figure.json" || e.name.toLowerCase().endsWith(".model3.json")),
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
    const main = document.createElement("span");
    main.className = "picker-row-main";
    main.appendChild(makeBadgeEl("picker-row-name", dir.name));
    btn.appendChild(main);
    btn.addEventListener("click", () => {
      void loadPickerDir(joinServerPath(pickerState.path, dir.name, pickerState.platform));
    });
    pickerListEl.appendChild(btn);
  }
}

async function loadPickerDir(requestedPath, withPlaces = false) {
  pickerErrorEl.hidden = true;
  pickerListEl.textContent = "";
  try {
    const qs = new URLSearchParams();
    if (requestedPath) qs.set("path", requestedPath);
    if (withPlaces && !requestedPath) qs.set("places", "1");
    const res = await fetch(
      `${PROJECTS_URL}/${encodeURIComponent(activeProjectId)}/dirs?${qs.toString()}`,
      { credentials: "same-origin" },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Could not open folder (${res.status})`);
    pickerState.path = typeof data.path === "string" ? data.path : requestedPath || "";
    pickerState.parent = typeof data.parent === "string" ? data.parent : null;
    pickerState.platform = typeof data.platform === "string" ? data.platform : "posix";
    pickerState.entries = Array.isArray(data.entries) ? data.entries : [];

    if (withPlaces && !pickerState.placesLoaded) {
      const places = [];
      if (pickerState.path) places.push({ label: "Home", path: pickerState.path });
      for (const f of data.standardFolders ?? []) {
        if (f?.path && f?.name) places.push({ label: f.name, path: f.path });
      }
      for (const loc of data.locations ?? []) {
        if (loc?.path) places.push({ label: loc.label || loc.path, path: loc.path });
      }
      const seen = new Set();
      pickerState.places = places.filter((p) => (seen.has(p.path) ? false : (seen.add(p.path), true)));
      pickerState.placesLoaded = true;
      renderPickerPlaces();
    }
    pickerPathInput.value = pickerState.path;
    pickerUpBtn.disabled = !pickerState.parent;
    pickerSelectBtn.disabled = !pickerState.path;
    renderPickerEntries();
  } catch (err) {
    pickerErrorEl.textContent = err instanceof Error ? err.message : String(err);
    pickerErrorEl.hidden = false;
  }
}

async function openFolderPicker() {
  pickerBackdrop.hidden = false;
  const startPath = customDirInput.value.trim();
  if (!pickerState.placesLoaded) {
    await loadPickerDir("", true);
    if (startPath) await loadPickerDir(startPath, false);
  } else {
    await loadPickerDir(startPath || pickerState.path, false);
  }
  pickerPathInput.focus();
}

function closeFolderPicker() {
  pickerBackdrop.hidden = true;
  customBrowseBtn.focus();
}

/* ---------- Events ---------- */

modelPrevBtn.addEventListener("click", () => stepSelectedChoice(-1));
modelNextBtn.addEventListener("click", () => stepSelectedChoice(1));
modelTrigger.addEventListener("click", () => setDropdownOpen(modelMenu.hidden));
document.addEventListener("click", (e) => {
  if (!modelMenu.hidden && !modelDropdown.contains(e.target)) setDropdownOpen(false);
});
refreshModelsBtn.addEventListener("click", () => void refreshCatalog(false));

builtinApplyBtn.addEventListener("click", () => {
  if (selectedChoice !== "custom" && selectedChoice !== "none") {
    void applyBuiltinModel(selectedChoice);
  }
});

customEngineSelect.addEventListener("change", () => {
  const next = customEngineSelect.value === "cubism" ? "cubism" : "coopanion";
  customState.engine = next;
  customState.dir = engineStatus[next].dir;
  customState.characters = [];
  customState.valid = false;
  customState.message = "";
  renderCustomPanel();
  renderPreviewBox();
});
customLoadBtn.addEventListener("click", () => void inspectCustomFolder(true));
customPackInput.addEventListener("input", () => {
  customState.pack = customPackInput.value.trim();
  renderPreviewBox();
});
customApplyBtn.addEventListener("click", async () => {
  const ok = await inspectCustomFolder(true);
  if (!ok) {
    showError(customState.message || "Invalid model folder.");
    return;
  }
  const eng = ENGINES[customState.engine];
  const pack = customState.engine === "coopanion" ? customPackInput.value.trim() : "";
  const ch = customState.characters.find((c) => c.id === pack);
  try {
    await patchPet(
      {
        figure: {
          driver: eng.driver,
          rev: Date.now(),
          ...(pack ? { pack } : {}),
          ...(ch?.name ? { characterName: ch.name } : {}),
          ...(ch?.description ? { characterAbout: ch.description } : {}),
        },
        chatSessionId: null,
        chatFigureKey: null,
      },
      "Applied local model.",
    );
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});
noneApplyBtn.addEventListener("click", async () => {
  try {
    await patchPet({ figure: { driver: "none", rev: Date.now() } }, "Pet figure hidden.");
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});

agentSaveBtn.addEventListener("click", async () => {
  const nextId = agentSelect.value;
  if (!nextId) return;
  try {
    await patchPet(
      { projectId: activeProjectId, agentId: nextId, chatSessionId: null, chatFigureKey: null },
      `Pet conversation now uses agent "${nextId}".`,
    );
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});

careFeedBtn.addEventListener("click", async () => {
  const food = typeof loadedPet.food === "number" ? loadedPet.food : 3;
  const fullness = typeof loadedPet.fullness === "number" ? loadedPet.fullness : 80;
  if (food < 1 || fullness >= 100) return;
  try {
    await patchPet({ fullness: Math.min(100, fullness + 20), food: food - 1 }, "Fed +20 fullness.");
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});
careCheckinBtn.addEventListener("click", async () => {
  const today = localDay();
  if (loadedPet.checkin?.last === today) return;
  const prevStreak = typeof loadedPet.checkin?.streak === "number" ? loadedPet.checkin.streak : 0;
  const food = typeof loadedPet.food === "number" ? loadedPet.food : 0;
  try {
    await patchPet(
      { food: food + 1, checkin: { last: today, streak: prevStreak + 1 } },
      "Checked in (+1 treat).",
    );
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});
careBuyBtn.addEventListener("click", async () => {
  const coins = typeof loadedPet.coins === "number" ? loadedPet.coins : 0;
  const food = typeof loadedPet.food === "number" ? loadedPet.food : 0;
  if (coins < 1) return;
  try {
    await patchPet(
      { coins: Math.max(0, Math.round((coins - 1) * 100) / 100), food: food + 2 },
      "Bought 2 treats.",
    );
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = nameInput.value.trim();
  if (!name) {
    showError("Enter a name.");
    return;
  }
  saveBtn.disabled = true;
  try {
    const area = areaSelect.value || "page";
    const talk = TALK_VALUES[talkSelect.value] ?? "normal";
    const nameChanged = loadedPet?.name !== name;
    await patchPet(
      {
        name,
        area,
        talk,
        ...(nameChanged ? { chatSessionId: null, chatFigureKey: null } : {}),
      },
      "Saved settings.",
    );
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    saveBtn.disabled = false;
  }
});

customBrowseBtn.addEventListener("click", () => void openFolderPicker());
pickerCloseBtn.addEventListener("click", closeFolderPicker);
pickerCancelBtn.addEventListener("click", closeFolderPicker);
pickerBackdrop.addEventListener("click", (e) => {
  if (e.target === pickerBackdrop) closeFolderPicker();
});
pickerUpBtn.addEventListener("click", () => {
  if (pickerState.parent) void loadPickerDir(pickerState.parent);
});
pickerGoBtn.addEventListener("click", () => {
  const next = pickerPathInput.value.trim();
  if (next) void loadPickerDir(next);
});
pickerPathInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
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
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !pickerBackdrop.hidden) {
    e.preventDefault();
    closeFolderPicker();
  }
});

async function init() {
  try {
    const res = await fetch(PET_STATE_URL, { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      loadedPet = data?.state?.pet ?? {};
    }
  } catch {
    loadedPet = {};
  }
  nameInput.value =
    typeof loadedPet.name === "string" && loadedPet.name.trim() ? loadedPet.name.trim() : "Pingu";
  if (typeof loadedPet.area === "string" && VALID_AREAS.has(loadedPet.area)) {
    areaSelect.value = loadedPet.area;
  }
  if (typeof loadedPet.talk === "string") {
    talkSelect.value = loadedPet.talk === "off" ? "quiet" : loadedPet.talk;
  }
  await loadAgents();
  await refreshCatalog(true);
}

void init();
