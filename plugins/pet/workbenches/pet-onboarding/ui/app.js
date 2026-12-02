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
    dirLabel: "Coopanion web/ folder",
    dirPlaceholder: "Path to Coopanion web folder (contains kit/ and characters)",
  },
  cubism: {
    id: "cubism",
    label: "Live2D Cubism 5",
    driver: "@penguinharness/pet-live2d-cubism",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
    dirLabel: "Live2D model folder",
    dirPlaceholder: "Path to Live2D model folder (contains *.model3.json)",
  },
};

const DRIVER_TO_ENGINE = {
  "@penguinharness/pet-live2d-coopanion": "coopanion",
  "@penguinharness/pet-live2d-cubism": "cubism",
};

const AREA_LABELS = {
  page: "Whole page",
  lower: "Lower half",
  dock: "Bottom edge",
  spot: "Stay in place",
};

const TALK_VALUES = {
  quiet: "off",
  off: "off",
  rare: "rare",
  normal: "normal",
  chatty: "chatty",
};

const AGENT_SETUP_PROMPT =
  "Please help me set up a desktop pet model for @penguinharness/pet. " +
  "List available built-in models from GET /api/plugins/@penguinharness/pet/models " +
  "(or help me point to my own Coopanion / Live2D Cubism 5 folder), download or configure the model, " +
  "enable the matching driver plugin, and update my pet figure state.";

const form = document.getElementById("setup-form");
const nameInput = document.getElementById("pet-name");
const areaSelect = document.getElementById("pet-area");
const talkSelect = document.getElementById("pet-talk");
const previewLine = document.getElementById("preview-line");
const saveBtn = document.getElementById("save-btn");
const errorEl = document.getElementById("error");
const modelNoticeEl = document.getElementById("model-notice");
const refreshModelsBtn = document.getElementById("refresh-models-btn");
const builtinModelGrid = document.getElementById("builtin-model-grid");
const doneBanner = document.getElementById("done-banner");
const doneHeading = document.getElementById("done-heading");
const doneStats = document.getElementById("done-stats");
const doneSummary = document.getElementById("done-summary");

const customPanel = document.getElementById("custom-model-panel");
const customEngineSelect = document.getElementById("custom-engine");
const customDirLabel = document.getElementById("custom-dir-label");
const customDirInput = document.getElementById("custom-dir");
const customLoadBtn = document.getElementById("custom-load-btn");
const customStatusPill = document.getElementById("custom-status-pill");
const customInspectMsg = document.getElementById("custom-inspect-msg");
const customCharSection = document.getElementById("custom-character-section");
const customCharList = document.getElementById("custom-character-list");
const customPackInput = document.getElementById("custom-pack-input");

const blankPanel = document.getElementById("blank-agent-panel");
const agentPromptEl = document.getElementById("agent-prompt-text");
const copyAgentPromptBtn = document.getElementById("copy-agent-prompt-btn");
const copyFeedbackEl = document.getElementById("copy-feedback");

let loadedPet = null;
let catalogModels = [];
let downloadingIds = new Set();
/** Either a built-in model id (e.g. "coopanion-whale"), "custom", or "blank". */
let selectedChoice = "blank";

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

function findBuiltinModel(id) {
  return catalogModels.find((m) => m.id === id) ?? null;
}

function selectionSummaryText() {
  if (selectedChoice === "blank") {
    return "No model yet (Agent can configure later)";
  }
  if (selectedChoice === "custom") {
    const eng = ENGINES[customState.engine];
    const pack = customState.engine === "coopanion" ? customPackInput.value.trim() : "";
    return pack ? `Custom · ${pack} (${eng.label})` : `Custom (${eng.label})`;
  }
  const model = findBuiltinModel(selectedChoice);
  if (model) {
    return `${model.name} (${model.engine})`;
  }
  return "Select a model";
}

function updatePreview() {
  const name = nameInput.value.trim() || "Pingu";
  previewLine.textContent = `${name} · ${selectionSummaryText()}`;
}

function setSelectedChoice(choice) {
  selectedChoice = choice;

  for (const card of builtinModelGrid.querySelectorAll("[data-model-card]")) {
    const id = card.getAttribute("data-model-card");
    const active = id === choice;
    card.setAttribute("data-selected", active ? "true" : "false");
    const radio = card.querySelector('input[type="radio"]');
    if (radio) radio.checked = active;
  }

  for (const mode of ["custom", "blank"]) {
    const card = document.querySelector(`[data-mode-card="${mode}"]`);
    const radio = document.querySelector(`[data-mode-radio="${mode}"]`);
    const active = choice === mode;
    if (card) card.setAttribute("data-selected", active ? "true" : "false");
    if (radio) radio.checked = active;
  }

  customPanel.hidden = choice !== "custom";
  blankPanel.hidden = choice !== "blank";
  updatePreview();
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
    customStatusPill.textContent = st.installed ? "Needs check" : "Will enable engine";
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
      btn.textContent = ch.name && ch.name !== ch.id ? `${ch.name} (${ch.id || "root"})` : ch.id || "default";
      btn.addEventListener("click", () => {
        customState.pack = ch.id;
        customPackInput.value = ch.id;
        renderCustomPanel();
        updatePreview();
      });
      customCharList.appendChild(btn);
    }
    if (document.activeElement !== customPackInput && customState.pack) {
      customPackInput.value = customState.pack;
    }
  }
}

function renderCatalog() {
  builtinModelGrid.textContent = "";
  if (catalogModels.length === 0) {
    const empty = document.createElement("p");
    empty.className = "wb-muted";
    empty.textContent = "No built-in model recipes available.";
    builtinModelGrid.appendChild(empty);
    return;
  }

  for (const model of catalogModels) {
    const article = document.createElement("article");
    article.className = "model-card";
    article.setAttribute("data-model-card", model.id);
    article.setAttribute("data-model-engine", model.engineId);
    article.setAttribute("data-selected", selectedChoice === model.id ? "true" : "false");
    article.title = model.licenseNote;

    const top = document.createElement("div");
    top.className = "card-top";

    const label = document.createElement("label");
    label.className = "choice-label";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "petModelChoice";
    radio.value = model.id;
    radio.checked = selectedChoice === model.id;
    radio.setAttribute("data-model-radio", model.id);
    radio.addEventListener("change", () => setSelectedChoice(model.id));

    const title = document.createElement("span");
    title.className = "card-title";
    title.textContent = model.name;

    label.append(radio, title);

    const badge = document.createElement("span");
    badge.className = `engine-badge engine-badge-${model.engineId}`;
    badge.setAttribute("data-engine-badge", model.engineId);
    badge.textContent = model.engine;

    top.append(label, badge);

    const desc = document.createElement("p");
    desc.className = "wb-muted card-desc";
    desc.textContent = model.description;

    const footer = document.createElement("div");
    footer.className = "card-footer";

    const isDownloading = downloadingIds.has(model.id);
    const statusPill = document.createElement("span");
    statusPill.className = "status-pill";
    statusPill.setAttribute("data-model-status", model.id);
    if (isDownloading) {
      statusPill.textContent = "Downloading…";
      statusPill.setAttribute("data-state", "downloading");
    } else if (model.installed) {
      statusPill.textContent = "Ready";
      statusPill.setAttribute("data-state", "ready");
    } else {
      statusPill.textContent = "Not downloaded";
      statusPill.setAttribute("data-state", "not-installed");
    }

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "wb-secondary mini-btn";
    actionBtn.setAttribute("data-download-model", model.id);
    actionBtn.disabled = isDownloading;
    actionBtn.textContent = isDownloading
      ? "Downloading…"
      : model.installed
        ? "Select"
        : "Download";
    actionBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (model.installed) {
        setSelectedChoice(model.id);
      } else {
        void downloadAndSelectModel(model.id);
      }
    });

    footer.append(statusPill, actionBtn);
    article.append(top, desc, footer);

    article.addEventListener("click", (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest("button,input,label")) return;
      setSelectedChoice(model.id);
    });

    builtinModelGrid.appendChild(article);
  }
}

async function resolveProjectId() {
  const res = await fetch(PROJECTS_URL, { credentials: "same-origin" });
  if (!res.ok) return "default_project";
  const body = await res.json();
  const projects = Array.isArray(body?.projects) ? body.projects : [];
  const first = projects[0];
  return typeof first?.id === "string" && first.id ? first.id : "default_project";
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
      throw new Error(`Could not enable ${eng.label} engine (${postRes.status}): ${detail}`);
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
    throw new Error(`Could not save folder for ${eng.label} (${res.status}): ${detail}`);
  }
  engineStatus[engineId].dir = dir;
}

async function downloadAndSelectModel(modelId) {
  clearError();
  const model = findBuiltinModel(modelId);
  if (!model) return;
  downloadingIds.add(modelId);
  setSelectedChoice(modelId);
  renderCatalog();
  showNotice(`Downloading ${model.name} from ${model.sourceLabel}…`);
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
    showNotice(`${model.name} (${model.engine}) is downloaded and ready!`);
    await refreshAll(false);
    setSelectedChoice(modelId);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
    showNotice("");
  } finally {
    downloadingIds.delete(modelId);
    renderCatalog();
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
    customState.message = "Please enter an absolute folder path.";
    renderCustomPanel();
    return false;
  }

  customLoadBtn.disabled = true;
  const prevText = customLoadBtn.textContent;
  customLoadBtn.textContent = "Checking…";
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
      const currentPack = customPackInput.value.trim();
      if (
        customState.characters.length > 0 &&
        !customState.characters.some((c) => c.id === currentPack)
      ) {
        customState.pack = customState.characters[0].id;
        customPackInput.value = customState.pack;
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
    updatePreview();
    return customState.valid;
  } catch (err) {
    customState.valid = false;
    customState.message = err instanceof Error ? err.message : String(err);
    renderCustomPanel();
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
        // Default on first open: prefer an already-downloaded built-in model, else an
        // already-configured custom folder, else the first built-in model card.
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
    }

    renderCatalog();
    renderCustomPanel();
    updatePreview();
  } catch (err) {
    showError(`Could not load model catalog: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function showDone(pet) {
  const name = typeof pet?.name === "string" && pet.name.trim() ? pet.name.trim() : "Pingu";
  const area = AREA_LABELS[pet?.area] ?? AREA_LABELS.page;
  const fullness = typeof pet?.fullness === "number" ? pet.fullness : 80;
  const food = typeof pet?.food === "number" ? pet.food : 3;
  const driverId = typeof pet?.figure?.driver === "string" ? pet.figure.driver : "";
  const modelId = typeof pet?.figure?.modelId === "string" ? pet.figure.modelId : "";
  const pack = typeof pet?.figure?.pack === "string" ? pet.figure.pack.trim() : "";

  let modelSummary = "No model yet";
  if (driverId && driverId !== "none") {
    const builtin = findBuiltinModel(modelId);
    if (builtin) {
      modelSummary = `${builtin.name} · ${builtin.engine}`;
    } else {
      const eng = ENGINES[DRIVER_TO_ENGINE[driverId]];
      modelSummary = pack && eng ? `${pack} · ${eng.label}` : eng?.label ?? "Custom model";
    }
  }

  doneHeading.textContent = `${name} is ready!`;
  doneStats.textContent = `${fullness}/100 · ${food} food`;
  doneSummary.textContent =
    driverId === "none" || driverId === ""
      ? `${name} is saved without a model yet. Pick one here or ask your Agent anytime.`
      : `${name} (${modelSummary}) will hang out in "${area}".`;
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
      nameInput.value = typeof pet.name === "string" && pet.name.trim() ? pet.name.trim() : "Pingu";
      if (typeof pet.area === "string" && AREA_LABELS[pet.area]) {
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
    nameInput.value = "Pingu";
  }

  await refreshAll(true);
  if (loadedPet?.onboarded === true) {
    showDone(loadedPet);
  }
}

for (const mode of ["custom", "blank"]) {
  const card = document.querySelector(`[data-mode-card="${mode}"]`);
  const radio = document.querySelector(`[data-mode-radio="${mode}"]`);
  if (radio) radio.addEventListener("change", () => setSelectedChoice(mode));
  if (card) {
    card.addEventListener("click", (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest("input,label,button")) return;
      setSelectedChoice(mode);
    });
  }
}

customEngineSelect.addEventListener("change", () => {
  const nextEngine = customEngineSelect.value === "cubism" ? "cubism" : "coopanion";
  customState.engine = nextEngine;
  customState.dir = engineStatus[nextEngine].dir;
  customState.characters = [];
  customState.valid = false;
  customState.message = "";
  renderCustomPanel();
  updatePreview();
});

customLoadBtn.addEventListener("click", () => void inspectCustomFolder(true));
customPackInput.addEventListener("input", () => {
  customState.pack = customPackInput.value.trim();
  updatePreview();
});

copyAgentPromptBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(AGENT_SETUP_PROMPT);
    copyFeedbackEl.textContent = "Copied! Paste this into your Agent chat.";
  } catch {
    const range = document.createRange();
    range.selectNodeContents(agentPromptEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    copyFeedbackEl.textContent = "Prompt selected — press Ctrl+C / Cmd+C to copy.";
  }
});

refreshModelsBtn.addEventListener("click", () => void refreshAll(false));
nameInput.addEventListener("input", updatePreview);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const name = nameInput.value.trim();
  if (!name) {
    showError("Please enter a name for your pet.");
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
        showError(customState.message || "Please choose a valid local model folder first.");
        return;
      }
      const eng = ENGINES[customState.engine];
      figure = {
        driver: eng.driver,
        rev: Date.now(),
      };
      if (customState.engine === "coopanion") {
        const pack = customPackInput.value.trim();
        if (pack) figure.pack = pack;
      }
    } else {
      const model = findBuiltinModel(selectedChoice);
      if (!model) {
        showError("Please pick a character model, use your own, or leave blank.");
        return;
      }
      if (!model.installed) {
        await downloadAndSelectModel(model.id);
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
        rev: Date.now(),
        ...(model.pack ? { pack: model.pack } : {}),
      };
    }

    const petPatch = {
      name,
      area,
      talk,
      onboarded: true,
      figure,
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
      throw new Error(`Could not save pet setup (${res.status}): ${detail}`);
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

nameInput.value = "Pingu";
void loadInitialState();
