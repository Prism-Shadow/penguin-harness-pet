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
    dirPlaceholder: "/path/to/coopanion/web",
  },
  cubism: {
    id: "cubism",
    label: "Live2D Cubism 5",
    driver: "@penguinharness/pet-live2d-cubism",
    serverModule: "PetLive2dCubism",
    configGroup: "pet-live2d-cubism",
    dirKey: "modelDir",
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

const I18N = {
  zh: {
    pageTitle: "宠物设置向导",
    heroTitle: "设置你的宠物",
    modelSection: "形象模型",
    refresh: "刷新",
    prevModel: "上一个形象",
    nextModel: "下一个形象",
    loading: "加载中…",
    previewNotDownloaded: "下载后可预览。",
    previewNotLoaded: "加载后可预览。",
    previewNone: "暂无预览。",
    previewNoImg: "暂无预览图。",
    statusDownloading: "下载中…",
    statusReady: "已就绪",
    statusNotDownloaded: "未下载",
    statusNeedsCheck: "待校验",
    statusPending: "待启用",
    statusSetFolder: "请设置目录",
    downloadBtn: "下载",
    officialPreview: "官方预览 ↗",
    engineLabel: "渲染引擎",
    dirLabelCoopanion: "模型目录 (web/)",
    dirLabelCubism: "模型目录",
    browseBtn: "浏览…",
    loadBtn: "校验",
    characterLabel: "角色",
    copyPromptBtn: "复制提示词",
    copied: "已复制",
    selected: "已选中",
    petNameLabel: "宠物名称",
    roamAreaLabel: "漫游范围",
    areas: {
      page: "全屏漫游",
      lower: "下半屏",
      dock: "贴底活动",
      spot: "留在原地",
    },
    chatterLabel: "主动搭话",
    talks: {
      normal: "正常",
      quiet: "静音",
      rare: "偶尔",
      chatty: "话痨",
    },
    completeSetup: "完成设置",
    saveChanges: "保存修改",
    groupBuiltin: "内置可下载模型",
    groupOther: "其他",
    optionCustom: "使用本地模型目录",
    optionBlank: "暂不设置 / 让 Agent 协助",
    optionSelect: "选择形象模型",
    agentPrompt: "请帮我配置 @penguinharness/pet 的 Live2D 模型（Coopanion 或 Live2D Cubism 5）。",
    doneHeading: (name) => `${name} 已就绪！`,
    doneStats: (fullness, food) => `饱食度 ${fullness}/100 · 口粮 ${food} 份`,
    downloadingNotice: (name) => `正在下载 ${name}…`,
    errEnterFolder: "请输入模型目录路径。",
    errEnterName: "请输入宠物名称。",
    errInvalidFolder: "模型目录校验未通过。",
    errSelectModel: "请先选择一个形象模型。",
    errLoadModels: (msg) => `加载模型列表失败：${msg}`,
    errEnableDriver: (label, status, detail) => `无法启用 ${label} (${status})：${detail}`,
    errSaveFolder: (status, detail) => `无法保存模型目录 (${status})：${detail}`,
    errDownloadFailed: (status) => `下载失败 (${status})`,
    errSaveState: (status, detail) => `保存失败 (${status})：${detail}`,
    errOpenFolder: (status) => `无法打开目录 (${status})`,
    pickerTitle: "选择模型目录",
    pickerClose: "关闭",
    pickerUp: "上级",
    pickerUpTitle: "返回上级目录",
    pickerPathAria: "当前目录路径",
    pickerGo: "前往",
    pickerListAria: "目录列表",
    pickerHidden: "显示隐藏文件",
    pickerCancel: "取消",
    pickerSelect: "选择此目录",
    pickerEmpty: "当前目录下没有子文件夹。",
    pickerModelFile: "模型文件",
    pickerHome: "主目录",
    defaultPetName: "宠物",
  },
  en: {
    pageTitle: "Pet Setup",
    heroTitle: "Set up your Pet",
    modelSection: "Model",
    refresh: "Refresh",
    prevModel: "Previous model",
    nextModel: "Next model",
    loading: "Loading…",
    previewNotDownloaded: "Preview is not available until download.",
    previewNotLoaded: "Preview is not available until loaded.",
    previewNone: "No preview.",
    previewNoImg: "No preview image.",
    statusDownloading: "Downloading…",
    statusReady: "Ready",
    statusNotDownloaded: "Not downloaded",
    statusNeedsCheck: "Needs check",
    statusPending: "Pending",
    statusSetFolder: "Set folder",
    downloadBtn: "Download",
    officialPreview: "Official preview ↗",
    engineLabel: "Engine",
    dirLabelCoopanion: "Folder (web/)",
    dirLabelCubism: "Model folder",
    browseBtn: "Browse…",
    loadBtn: "Load",
    characterLabel: "Character",
    copyPromptBtn: "Copy prompt",
    copied: "Copied",
    selected: "Selected",
    petNameLabel: "Pet name",
    roamAreaLabel: "Roam area",
    areas: {
      page: "Whole page",
      lower: "Lower half",
      dock: "Bottom edge",
      spot: "Stay in place",
    },
    chatterLabel: "Chatter",
    talks: {
      normal: "Normal",
      quiet: "Quiet",
      rare: "Rare",
      chatty: "Chatty",
    },
    completeSetup: "Complete setup",
    saveChanges: "Save changes",
    groupBuiltin: "Downloadable models",
    groupOther: "Other",
    optionCustom: "Use my own model",
    optionBlank: "Leave blank / Ask Agent",
    optionSelect: "Select a model",
    agentPrompt: "Help me set up a model for @penguinharness/pet (Coopanion or Live2D Cubism 5).",
    doneHeading: (name) => `${name} is ready!`,
    doneStats: (fullness, food) => `${fullness}/100 · ${food} food`,
    downloadingNotice: (name) => `Downloading ${name}…`,
    errEnterFolder: "Enter a folder path.",
    errEnterName: "Enter a name.",
    errInvalidFolder: "Invalid model folder.",
    errSelectModel: "Select a model.",
    errLoadModels: (msg) => `Failed to load models: ${msg}`,
    errEnableDriver: (label, status, detail) => `Could not enable ${label} (${status}): ${detail}`,
    errSaveFolder: (status, detail) => `Could not save folder (${status}): ${detail}`,
    errDownloadFailed: (status) => `Download failed (${status})`,
    errSaveState: (status, detail) => `Could not save (${status}): ${detail}`,
    errOpenFolder: (status) => `Could not open folder (${status})`,
    pickerTitle: "Choose model folder",
    pickerClose: "Close",
    pickerUp: "Up",
    pickerUpTitle: "Parent folder",
    pickerPathAria: "Current folder path",
    pickerGo: "Go",
    pickerListAria: "Folders",
    pickerHidden: "Show hidden",
    pickerCancel: "Cancel",
    pickerSelect: "Select this folder",
    pickerEmpty: "No subfolders here.",
    pickerModelFile: "Model file",
    pickerHome: "Home",
    defaultPetName: "Pet",
  },
};

const heroTitleEl = document.getElementById("hero-title");
const modelSelectLabelEl = document.getElementById("model-select-label");
const customEngineLabelEl = document.getElementById("custom-engine-label");
const customCharacterLabelEl = document.getElementById("custom-character-label");
const petNameLabelEl = document.getElementById("pet-name-label");
const petAreaLabelEl = document.getElementById("pet-area-label");
const petTalkLabelEl = document.getElementById("pet-talk-label");
const pickerTitleEl = document.getElementById("folder-picker-title");
const pickerHiddenLabelEl = document.getElementById("folder-picker-hidden-label");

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
let loadedShared = null;
let loadedStateDoc = null;
let catalogModels = [];
let downloadingIds = new Set();
let selectedChoice = "blank";
let nameEditedByUser = false;
let isCompleted = false;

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
  const selfLang = (document.documentElement.lang || "").toLowerCase();
  if (selfLang.startsWith("zh")) return true;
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
  if (selfLang.startsWith("en")) return false;
  return (navigator.language || "").toLowerCase().startsWith("zh");
}

function t() {
  return isZhLocale() ? I18N.zh : I18N.en;
}

function applyStaticLocale() {
  const copy = t();
  document.title = copy.pageTitle;
  heroTitleEl.textContent = copy.heroTitle;
  modelSelectLabelEl.textContent = copy.modelSection;
  refreshModelsBtn.textContent = copy.refresh;
  modelPrevBtn.setAttribute("aria-label", copy.prevModel);
  modelPrevBtn.title = copy.prevModel;
  modelNextBtn.setAttribute("aria-label", copy.nextModel);
  modelNextBtn.title = copy.nextModel;
  builtinPreviewLink.textContent = copy.officialPreview;
  customEngineLabelEl.textContent = copy.engineLabel;
  customBrowseBtn.textContent = copy.browseBtn;
  customLoadBtn.textContent = copy.loadBtn;
  customCharacterLabelEl.textContent = copy.characterLabel;
  copyAgentPromptBtn.textContent = copy.copyPromptBtn;
  agentPromptEl.textContent = copy.agentPrompt;
  petNameLabelEl.textContent = copy.petNameLabel;
  petAreaLabelEl.textContent = copy.roamAreaLabel;
  for (const opt of areaSelect.options) {
    if (copy.areas[opt.value]) opt.textContent = copy.areas[opt.value];
  }
  petTalkLabelEl.textContent = copy.chatterLabel;
  for (const opt of talkSelect.options) {
    if (copy.talks[opt.value]) opt.textContent = copy.talks[opt.value];
  }
  saveBtn.textContent = isCompleted ? copy.saveChanges : copy.completeSetup;

  pickerTitleEl.textContent = copy.pickerTitle;
  pickerCloseBtn.setAttribute("aria-label", copy.pickerClose);
  pickerUpBtn.textContent = copy.pickerUp;
  pickerUpBtn.title = copy.pickerUpTitle;
  pickerPathInput.setAttribute("aria-label", copy.pickerPathAria);
  pickerGoBtn.textContent = copy.pickerGo;
  pickerListEl.setAttribute("aria-label", copy.pickerListAria);
  pickerHiddenLabelEl.textContent = copy.pickerHidden;
  pickerCancelBtn.textContent = copy.pickerCancel;
  pickerSelectBtn.textContent = copy.pickerSelect;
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
  const copy = t();
  if (selectedChoice === "blank") {
    setPreviewImage(null, "", copy.previewNone);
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
          modelDisplayName(charInfo) || activePack,
          copy.previewNoImg,
        );
        return;
      }
      setPreviewImage(null, "", copy.previewNoImg);
      return;
    }

    if (customState.engine === "cubism" && customState.valid) {
      setPreviewImage(null, "", copy.previewNoImg);
      return;
    }

    setPreviewImage(null, "", copy.previewNotLoaded);
    return;
  }

  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    setPreviewImage(null, "", copy.previewNone);
    return;
  }

  if (model.installed && model.hasLocalThumb) {
    const qs = new URLSearchParams({ model: model.id });
    setPreviewImage(
      `${PET_MODELS_URL}/preview?${qs.toString()}`,
      modelDisplayName(model),
      copy.previewNoImg,
    );
    return;
  }

  setPreviewImage(
    null,
    "",
    model.installed ? copy.previewNoImg : copy.previewNotDownloaded,
  );
}

function renderBuiltinDetails() {
  const model = findBuiltinModel(selectedChoice);
  if (!model) return;
  const copy = t();

  const isDownloading = downloadingIds.has(model.id);
  builtinNameEl.textContent = modelDisplayName(model);
  applyEngineBadge(builtinEngineBadge, model.engineId, model.engine);
  builtinDescEl.textContent = model.description;
  builtinSourceMeta.textContent = `${model.sourceLabel} · ${model.licenseNote}`;
  builtinPreviewLink.href = model.previewPageUrl || model.sourceUrl;

  if (isDownloading) {
    builtinStatusPill.textContent = copy.statusDownloading;
    builtinStatusPill.setAttribute("data-state", "downloading");
    builtinDownloadBtn.hidden = false;
    builtinDownloadBtn.disabled = true;
    builtinDownloadBtn.textContent = copy.statusDownloading;
  } else if (model.installed) {
    builtinStatusPill.textContent = copy.statusReady;
    builtinStatusPill.setAttribute("data-state", "ready");
    builtinDownloadBtn.hidden = true;
    builtinDownloadBtn.disabled = false;
  } else {
    builtinStatusPill.textContent = copy.statusNotDownloaded;
    builtinStatusPill.setAttribute("data-state", "not-installed");
    builtinDownloadBtn.hidden = false;
    builtinDownloadBtn.disabled = false;
    builtinDownloadBtn.textContent = copy.downloadBtn;
  }
}

function renderCustomPanel() {
  const eng = ENGINES[customState.engine];
  const copy = t();
  customEngineSelect.value = customState.engine;
  customDirLabel.textContent =
    customState.engine === "coopanion" ? copy.dirLabelCoopanion : copy.dirLabelCubism;
  customDirInput.placeholder = eng.dirPlaceholder;
  if (document.activeElement !== customDirInput) {
    customDirInput.value = customState.dir;
  }

  const st = engineStatus[customState.engine];
  const hasDir = customState.dir.trim().length > 0;
  if (st.installed && hasDir && customState.valid) {
    customStatusPill.textContent = copy.statusReady;
    customStatusPill.setAttribute("data-state", "ready");
  } else if (hasDir) {
    customStatusPill.textContent = st.installed ? copy.statusNeedsCheck : copy.statusPending;
    customStatusPill.setAttribute("data-state", "needs-config");
  } else {
    customStatusPill.textContent = copy.statusSetFolder;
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
  const copy = t();
  modelTriggerContent.textContent = "";
  if (selectedChoice === "custom") {
    modelTriggerContent.textContent = copy.optionCustom;
    return;
  }
  if (selectedChoice === "blank") {
    modelTriggerContent.textContent = copy.optionBlank;
    return;
  }
  const model = findBuiltinModel(selectedChoice);
  if (!model) {
    modelTriggerContent.textContent = copy.optionSelect;
    return;
  }
  modelTriggerContent.appendChild(makeBadgeEl("model-option-name", modelDisplayName(model)));
  modelTriggerContent.appendChild(
    makeBadgeEl(`engine-badge engine-badge-${model.engineId}`, model.engine),
  );
  if (downloadingIds.has(model.id)) {
    modelTriggerContent.appendChild(
      makeBadgeEl("status-pill", copy.statusDownloading, { "data-state": "downloading" }),
    );
  } else if (model.installed) {
    modelTriggerContent.appendChild(
      makeBadgeEl("status-pill", copy.statusReady, { "data-state": "ready" }),
    );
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
  const copy = t();
  modelMenu.textContent = "";

  const builtinLabel = document.createElement("div");
  builtinLabel.className = "model-group-label";
  builtinLabel.textContent = copy.groupBuiltin;
  modelMenu.appendChild(builtinLabel);

  for (const model of catalogModels) {
    const isDl = downloadingIds.has(model.id);
    modelMenu.appendChild(
      makeDropdownOption({
        value: model.id,
        label: modelDisplayName(model),
        engineId: model.engineId,
        engineLabel: model.engine,
        statusText: isDl ? copy.statusDownloading : model.installed ? copy.statusReady : "",
        statusState: isDl ? "downloading" : "ready",
      }),
    );
  }

  const divider = document.createElement("div");
  divider.className = "model-group-divider";
  modelMenu.appendChild(divider);

  const otherLabel = document.createElement("div");
  otherLabel.className = "model-group-label";
  otherLabel.textContent = copy.groupOther;
  modelMenu.appendChild(otherLabel);

  modelMenu.appendChild(makeDropdownOption({ value: "custom", label: copy.optionCustom }));
  modelMenu.appendChild(makeDropdownOption({ value: "blank", label: copy.optionBlank }));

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
    /\/projects\/([^/]+)\/agents\/([^/]+)\/workbenches\//,
  );
  if (!match) return { projectId: null, agentId: null };
  return {
    projectId: decodeURIComponent(match[1]),
    agentId: decodeURIComponent(match[2]),
  };
}

function petIdFromScope(scope) {
  if (scope.projectId && scope.agentId) return `${scope.projectId}/${scope.agentId}`;
  if (scope.agentId) return scope.agentId;
  return "default";
}

async function resolveProjectId() {
  const fromPath = parseWorkbenchScope().projectId;
  if (fromPath) return fromPath;
  const fromAttr = document.documentElement.getAttribute("data-project-id");
  if (fromAttr) return fromAttr;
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
  // Prefer POST (this server's own plugin table) so drivers can be uninstalled cleanly from UI.
  const postRes = await fetch(installedUrl, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ specifier: eng.driver }),
  });
  if (!postRes.ok) {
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
      const detail = await putRes.text().catch(() => "");
      throw new Error(t().errEnableDriver(eng.label, putRes.status, detail));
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
    throw new Error(t().errSaveFolder(res.status, detail));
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
  showNotice(t().downloadingNotice(modelDisplayName(model)));
  try {
    const res = await fetch(`${PET_MODELS_URL}/${encodeURIComponent(modelId)}/download`, {
      method: "POST",
      credentials: "same-origin",
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload?.message || t().errDownloadFailed(res.status));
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
    customState.message = t().errEnterFolder;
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
    showError(t().errLoadModels(err instanceof Error ? err.message : String(err)));
  }
}

function showDone(pet) {
  const copy = t();
  isCompleted = true;
  const name =
    typeof pet?.name === "string" && pet.name.trim()
      ? pet.name.trim()
      : defaultNameForChoice();
  const fullness = typeof pet?.fullness === "number" ? pet.fullness : 80;
  const food =
    typeof loadedShared?.food === "number"
      ? loadedShared.food
      : typeof pet?.food === "number"
        ? pet.food
        : 3;
  doneHeading.textContent = copy.doneHeading(name);
  doneStats.textContent = copy.doneStats(fullness, food);
  doneBanner.hidden = false;
  saveBtn.textContent = copy.saveChanges;
}

async function loadInitialState() {
  applyStaticLocale();
  const scope = parseWorkbenchScope();
  const petId = petIdFromScope(scope);
  try {
    const res = await fetch(PET_STATE_URL, { credentials: "same-origin" });
    if (res.ok) {
      const data = await res.json();
      const stateDoc = data?.state ?? {};
      loadedStateDoc = stateDoc;
      loadedShared =
        stateDoc.shared && typeof stateDoc.shared === "object"
          ? stateDoc.shared
          : stateDoc.pet && typeof stateDoc.pet === "object"
            ? {
                food: stateDoc.pet.food,
                coins: stateDoc.pet.coins,
                mined: stateDoc.pet.mined,
                gift: stateDoc.pet.gift,
                checkin: stateDoc.pet.checkin,
                area: stateDoc.pet.area,
                talk: stateDoc.pet.talk,
              }
            : {};
      const petsMap =
        stateDoc.pets && typeof stateDoc.pets === "object" ? stateDoc.pets : null;
      const legacyPet = stateDoc.pet && typeof stateDoc.pet === "object" ? stateDoc.pet : null;
      const legacyMatches =
        legacyPet &&
        (!scope.agentId || !legacyPet.agentId || legacyPet.agentId === scope.agentId);
      const pet = petsMap?.[petId] ?? (legacyMatches ? legacyPet : {}) ?? {};
      loadedPet = pet;
      const initialArea = pet.area ?? loadedShared?.area;
      if (typeof initialArea === "string" && VALID_AREAS.has(initialArea)) {
        areaSelect.value = initialArea;
      }
      const initialTalk = pet.talk ?? loadedShared?.talk;
      if (typeof initialTalk === "string") {
        talkSelect.value = initialTalk === "off" ? "quiet" : initialTalk;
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
    empty.textContent = t().pickerEmpty;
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
    row.appendChild(makeBadgeEl("picker-marker", t().pickerModelFile));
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
  loading.textContent = t().loading;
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
      throw new Error(data?.error?.message || data?.message || t().errOpenFolder(res.status));
    }
    pickerState.path = typeof data.path === "string" ? data.path : requestedPath || "";
    pickerState.parent = typeof data.parent === "string" ? data.parent : null;
    pickerState.platform = typeof data.platform === "string" ? data.platform : "posix";
    pickerState.entries = Array.isArray(data.entries) ? data.entries : [];

    if (withPlaces && !pickerState.placesLoaded) {
      const places = [];
      if (pickerState.path) places.push({ label: t().pickerHome, path: pickerState.path });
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
  const promptText = t().agentPrompt;
  try {
    await navigator.clipboard.writeText(promptText);
    copyFeedbackEl.textContent = t().copied;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(agentPromptEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    copyFeedbackEl.textContent = t().selected;
  }
});

refreshModelsBtn.addEventListener("click", () => void refreshAll(false));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const copy = t();
  const name = nameInput.value.trim();
  if (!name) {
    showError(copy.errEnterName);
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
        showError(customState.message || copy.errInvalidFolder);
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
        showError(copy.errSelectModel);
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
    const resolvedProjectId = scope.projectId || (await resolveProjectId());
    const petId = petIdFromScope({ projectId: resolvedProjectId, agentId: scope.agentId });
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
    const instancePatch = {
      id: petId,
      name,
      figureNames: nextFigureNames,
      area,
      talk,
      visible: true,
      onboarded: true,
      figure,
      projectId: resolvedProjectId,
      ...(scope.agentId ? { agentId: scope.agentId } : {}),
      ...(figureChanged ? { chatSessionId: null, chatFigureKey: null } : {}),
    };
    if (loadedPet?.onboarded !== true) {
      instancePatch.fullness = typeof loadedPet?.fullness === "number" ? loadedPet.fullness : 80;
    }

    const sharedPatch = {};
    if (loadedShared?.gift !== true) {
      sharedPatch.food = typeof loadedShared?.food === "number" ? loadedShared.food : 3;
      sharedPatch.gift = true;
    }
    if (!loadedShared?.area) sharedPatch.area = area;
    if (!loadedShared?.talk) sharedPatch.talk = talk;

    // Keep legacy `pet` mirrored for CLI commands and single-pet callers.
    const legacyPatch = {
      ...instancePatch,
      ...(typeof sharedPatch.food === "number" ? { food: sharedPatch.food } : {}),
      ...(sharedPatch.gift === true ? { gift: true } : {}),
    };

    const res = await fetch(PET_STATE_URL, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pet: legacyPatch,
        activePetId: petId,
        pets: { [petId]: instancePatch },
        ...(Object.keys(sharedPatch).length > 0 ? { shared: sharedPatch } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(copy.errSaveState(res.status, detail));
    }
    const payload = await res.json();
    loadedStateDoc = payload?.state ?? loadedStateDoc;
    loadedShared = payload?.state?.shared ?? { ...loadedShared, ...sharedPatch };
    loadedPet = payload?.state?.pets?.[petId] ?? payload?.state?.pet ?? { ...loadedPet, ...instancePatch };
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

// React live when the host WorkbenchFrame updates <html lang="...">.
new MutationObserver(() => {
  applyStaticLocale();
  renderDropdownOptions();
  setSelectedChoice(selectedChoice);
  if (isCompleted && loadedPet) showDone(loadedPet);
}).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

void loadInitialState();
