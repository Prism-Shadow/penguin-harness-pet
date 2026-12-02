const PET_STATE_URL = "/api/plugins/@penguinharness/pet/state";
const CONTRIBUTIONS_URL = "/api/contributions";
const PLUGIN_CONFIG_URL = "/api/admin/plugin-config";
const PROJECTS_URL = "/api/projects";

const DRIVERS = {
  "@penguinharness/pet-live2d-coopanion": {
    id: "@penguinharness/pet-live2d-coopanion",
    label: "Coopanion",
    serverModule: "PetLive2dCoopanion",
    configGroup: "pet-live2d-coopanion",
    dirKey: "packDir",
  },
  "@penguinharness/pet-live2d-cubism": {
    id: "@penguinharness/pet-live2d-cubism",
    label: "Live2D",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
  },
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

const form = document.getElementById("setup-form");
const nameInput = document.getElementById("pet-name");
const areaSelect = document.getElementById("pet-area");
const talkSelect = document.getElementById("pet-talk");
const previewLine = document.getElementById("preview-line");
const saveBtn = document.getElementById("save-btn");
const errorEl = document.getElementById("error");
const driverNoticeEl = document.getElementById("driver-notice");
const refreshDriversBtn = document.getElementById("refresh-drivers-btn");
const doneBanner = document.getElementById("done-banner");
const doneHeading = document.getElementById("done-heading");
const doneStats = document.getElementById("done-stats");
const doneSummary = document.getElementById("done-summary");
const coopanionPackInput = document.getElementById("coopanion-pack-name");

let loadedPet = null;
let selectedDriver = "@penguinharness/pet-live2d-coopanion";
const editingDir = {
  "@penguinharness/pet-live2d-coopanion": false,
  "@penguinharness/pet-live2d-cubism": false,
};
const driverStatus = {
  "@penguinharness/pet-live2d-coopanion": { installed: false, dir: "" },
  "@penguinharness/pet-live2d-cubism": { installed: false, dir: "" },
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

function showDriverNotice(message) {
  if (!message) {
    driverNoticeEl.textContent = "";
    driverNoticeEl.hidden = true;
    return;
  }
  driverNoticeEl.textContent = message;
  driverNoticeEl.hidden = false;
}

function folderBasename(p) {
  const clean = String(p ?? "").replace(/[\\/]+$/, "");
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || clean;
}

function updatePreview() {
  const name = nameInput.value.trim() || "Pingu";
  const driverLabel = DRIVERS[selectedDriver]?.label ?? "Auto";
  previewLine.textContent = `${name} · ${driverLabel}`;
}

function setSelectedDriver(driverId) {
  if (!DRIVERS[driverId]) return;
  selectedDriver = driverId;
  for (const id of Object.keys(DRIVERS)) {
    const card = document.querySelector(`[data-driver-card="${id}"]`);
    const radio = document.querySelector(`[data-driver-radio="${id}"]`);
    if (card) card.setAttribute("data-selected", id === driverId ? "true" : "false");
    if (radio) radio.checked = id === driverId;
  }
  updatePreview();
}

function renderDrivers() {
  let readyCount = 0;
  let installedCount = 0;
  for (const id of Object.keys(DRIVERS)) {
    const st = driverStatus[id];
    const pill = document.querySelector(`[data-driver-status="${id}"]`);
    const installHint = document.querySelector(`[data-driver-install="${id}"]`);
    const readyRow = document.querySelector(`[data-driver-ready="${id}"]`);
    const pathSummary = document.querySelector(`[data-driver-path-summary="${id}"]`);
    const configPanel = document.querySelector(`[data-driver-config="${id}"]`);
    const dirInput = document.querySelector(`[data-driver-dir="${id}"]`);

    if (st.installed) installedCount++;
    const isReady = st.installed && st.dir.trim().length > 0;
    if (isReady) readyCount++;

    if (pill) {
      if (!st.installed) {
        pill.textContent = "Not installed";
        pill.setAttribute("data-state", "not-installed");
      } else if (!isReady) {
        pill.textContent = "Set folder";
        pill.setAttribute("data-state", "needs-config");
      } else {
        pill.textContent = "Ready";
        pill.setAttribute("data-state", "ready");
      }
    }

    if (installHint) installHint.hidden = st.installed;
    if (readyRow) readyRow.hidden = !(isReady && !editingDir[id]);
    if (pathSummary && isReady) pathSummary.textContent = `Folder: ${folderBasename(st.dir)}`;
    if (configPanel) configPanel.hidden = !(st.installed && (!isReady || editingDir[id]));
    if (dirInput && document.activeElement !== dirInput) {
      dirInput.value = st.dir;
    }
  }

  if (installedCount === 0) {
    showDriverNotice("Enable a style below to bring your pet to life.");
  } else if (readyCount === 0) {
    showDriverNotice("Point your enabled style to its local assets folder, then save.");
  } else {
    showDriverNotice("");
  }
}

async function refreshDriverStatus(preferInstalledSelection = false) {
  try {
    const [contribRes, cfgRes] = await Promise.all([
      fetch(CONTRIBUTIONS_URL, { credentials: "same-origin" }),
      fetch(PLUGIN_CONFIG_URL, { credentials: "same-origin" }),
    ]);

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

    for (const [id, meta] of Object.entries(DRIVERS)) {
      const installed = runningModules.has(meta.serverModule);
      const values = configMap.get(meta.configGroup) ?? {};
      const dir = typeof values[meta.dirKey] === "string" ? values[meta.dirKey] : "";
      driverStatus[id] = { installed, dir };
    }

    if (preferInstalledSelection) {
      const savedDriver = loadedPet?.figure?.driver;
      if (typeof savedDriver === "string" && DRIVERS[savedDriver]) {
        setSelectedDriver(savedDriver);
      } else if (driverStatus["@penguinharness/pet-live2d-coopanion"].installed) {
        setSelectedDriver("@penguinharness/pet-live2d-coopanion");
      } else if (driverStatus["@penguinharness/pet-live2d-cubism"].installed) {
        setSelectedDriver("@penguinharness/pet-live2d-cubism");
      } else {
        setSelectedDriver("@penguinharness/pet-live2d-coopanion");
      }
    }

    renderDrivers();
  } catch (err) {
    showError(`Could not check styles: ${err instanceof Error ? err.message : String(err)}`);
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

async function installOrEnableDriver(driverId, btn) {
  clearError();
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Enabling…";
  try {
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
    const nextList = existing.includes(driverId) ? existing : [...existing, driverId];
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
        body: JSON.stringify({ specifier: driverId }),
      });
      if (!postRes.ok) {
        const detail = await postRes.text().catch(() => "");
        throw new Error(`Could not enable ${DRIVERS[driverId].label} (${postRes.status}): ${detail}`);
      }
    }
    setSelectedDriver(driverId);
    await refreshDriverStatus(false);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = prevText;
  }
}

async function saveDriverDir(driverId, btn) {
  clearError();
  const meta = DRIVERS[driverId];
  const dirInput = document.querySelector(`[data-driver-dir="${driverId}"]`);
  const dir = dirInput ? dirInput.value.trim() : "";
  if (!dir) {
    showError(`Please enter the folder path for ${meta.label}.`);
    return;
  }
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Saving…";
  try {
    const res = await fetch(PLUGIN_CONFIG_URL, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: meta.configGroup,
        values: { [meta.dirKey]: dir },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Could not save folder (${res.status}): ${detail}`);
    }
    editingDir[driverId] = false;
    setSelectedDriver(driverId);
    await refreshDriverStatus(false);
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = prevText;
  }
}

function showDone(pet) {
  const name = typeof pet?.name === "string" && pet.name.trim() ? pet.name.trim() : "Pingu";
  const area = AREA_LABELS[pet?.area] ?? AREA_LABELS.page;
  const fullness = typeof pet?.fullness === "number" ? pet.fullness : 80;
  const food = typeof pet?.food === "number" ? pet.food : 3;
  const driverId = typeof pet?.figure?.driver === "string" ? pet.figure.driver : "";
  const driverLabel = DRIVERS[driverId]?.label ?? "Pet";
  doneHeading.textContent = `${name} is ready!`;
  doneStats.textContent = `${fullness}/100 · ${food} food`;
  doneSummary.textContent = `${name} (${driverLabel}) will hang out in "${area}".`;
  doneBanner.hidden = false;
  saveBtn.textContent = "Save changes";
}

async function loadInitialState() {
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
        coopanionPackInput.value = pet.figure.pack.trim();
      }
      if (pet.onboarded === true) {
        showDone(pet);
      }
    }
  } catch {
    nameInput.value = "Pingu";
  }
  await refreshDriverStatus(true);
  updatePreview();
}

for (const id of Object.keys(DRIVERS)) {
  const radio = document.querySelector(`[data-driver-radio="${id}"]`);
  if (radio) radio.addEventListener("change", () => setSelectedDriver(id));
  const installBtn = document.querySelector(`[data-install-driver="${id}"]`);
  if (installBtn) installBtn.addEventListener("click", () => void installOrEnableDriver(id, installBtn));
  const saveDirBtn = document.querySelector(`[data-save-dir="${id}"]`);
  if (saveDirBtn) saveDirBtn.addEventListener("click", () => void saveDriverDir(id, saveDirBtn));
  const editDirBtn = document.querySelector(`[data-edit-dir="${id}"]`);
  if (editDirBtn) {
    editDirBtn.addEventListener("click", () => {
      editingDir[id] = true;
      renderDrivers();
    });
  }
}

refreshDriversBtn.addEventListener("click", () => void refreshDriverStatus(false));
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
  const figure = {
    driver: selectedDriver,
    rev: Date.now(),
  };
  if (selectedDriver === "@penguinharness/pet-live2d-coopanion") {
    const pack = coopanionPackInput.value.trim();
    if (pack) figure.pack = pack;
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

  saveBtn.disabled = true;
  try {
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
      body: JSON.stringify({ name, driver: selectedDriver }),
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
setSelectedDriver("@penguinharness/pet-live2d-coopanion");
void loadInitialState();
