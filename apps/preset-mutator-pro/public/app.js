import { mountProBatch } from "./pro-batch.js";
import { PresetMutatorKnob } from "./preset-mutator-knob.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { mountProVariationControls } from "./pro-variation-controls.js";
import { addPresetToZip, applySynthTheme, createGenerationSeed, ensureJsZip, familyLabel, noteName, sanitizeFileName, synthTargetDetails, escapeHtml } from "./engine/common.js";
import {
  buildScratchProfile,
  buildScratchProPack,
  SCRATCH_PRO_PACK_COUNT,
} from "./engine/scratch-engine.js";
import { createVitalPresetBlob, SEED_BY_FAMILY } from "./engine/vital-export.js";
import { createSerum2PresetBlob } from "./engine/serum2-export.js";
import { createPigmentsPresetBlob } from "./engine/pigments-export.js";
import {
  clearLegacyUnlocks,
  clearLicenseToken,
  getStoredLicenseToken,
  hasLegacyUnlock,
  licenseOwnerLabel,
  licenseVerificationMessage,
  saveLicenseToken,
  verifyLicenseToken,
} from "./engine/offline-license.js";

const state = {
  presets: [],
  seedCache: new Map(),
  proUnlocked: false,
  license: null,
  isGenerating: false,
  lastGenerationMode: "pro",
};

let settingsChanged = false;
document.querySelector("main").addEventListener("input", (event) => {
  if (event.target.matches("input:not([type=password]), select, textarea")
      && !event.target.closest("[data-mutator-tool], [data-analytics-settings]")) settingsChanged = true;
});
window.mutatorSuite?.confirmBeforeLeaving(() => (state.presets.length || state.isGenerating || settingsChanged)
  ? "Leaving clears this session’s settings and results. Download any presets you want to keep."
  : "");

const elements = {
  synthSelect: document.querySelector("#synth-select"),
  heroTitle: document.querySelector("#hero-title"),
  heroLede: document.querySelector("#hero-lede"),
  exportFormatProof: document.querySelector("#export-format-proof"),
  downloadFormatHint: document.querySelector("#download-format-hint"),
  familySelect: document.querySelector("#family-select"),
  moodSelect: document.querySelector("#mood-select"),
  registerSelect: document.querySelector("#register-select"),
  intentText: document.querySelector("#intent-text"),
  intentSummaryValue: document.querySelector("#intent-summary-value"),
  brightnessRange: document.querySelector("#brightness-range"),
  motionRange: document.querySelector("#motion-range"),
  attackRange: document.querySelector("#attack-range"),
  widthRange: document.querySelector("#width-range"),
  textureRange: document.querySelector("#texture-range"),
  mutationKnob: document.querySelector("#mutation-knob"),
  mutationAmount: document.querySelector("#mutation-amount"),
  brightnessValue: document.querySelector("#brightness-value"),
  motionValue: document.querySelector("#motion-value"),
  attackValue: document.querySelector("#attack-value"),
  widthValue: document.querySelector("#width-value"),
  textureValue: document.querySelector("#texture-value"),
  generatePack: document.querySelector("#generate-pack"),
  downloadPack: document.querySelector("#download-pack"),
  status: document.querySelector("#status"),
  profileMetrics: document.querySelector("#profile-metrics"),
  presetList: document.querySelector("#preset-list"),
  presetsPanel: document.querySelector("#presets-panel"),
  paidFeaturePanel: document.querySelector("#paid-feature-panel"),
  paidFeatureActions: document.querySelector("#paid-feature-actions"),
  paidFeatureUnlock: document.querySelector("#paid-feature-unlock"),
  paidFeatureKey: document.querySelector("#paid-feature-key"),
  paidFeatureUnlockButton: document.querySelector("#paid-feature-unlock-button"),
  paidFeatureUnlockNote: document.querySelector("#paid-feature-unlock-note"),
  paidFeaturePreview: document.querySelector("#paid-feature-preview"),
};

const PRO_PACK_COUNT = SCRATCH_PRO_PACK_COUNT;
const variationControls = mountProVariationControls();
const ANALYTICS_MODE = "scratch";
const diagnostics = createPresetDiagnostics({ edition: "pro", mode: "scratch", getContext: () => ({ synth: elements.synthSelect.value }) });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("./service-worker.js", import.meta.url).href).catch(() => {
      // Installability should fail quietly rather than affecting the app UI.
    });
  });
}

function updateStatus(message) {
  elements.status.textContent = message;
}

function analyticsEvent(name, params = {}) {
  window.__trackKreativEvent?.(`preset_mutator_${name}`, {
    app_mode: ANALYTICS_MODE,
    ...params,
  });
}

function signedBucket(value, negativeLabel, positiveLabel) {
  const number = Number(value);
  if (number <= -34) {
    return negativeLabel;
  }
  if (number >= 34) {
    return positiveLabel;
  }
  return "neutral";
}

function mutationBucket(value) {
  const number = Number(value);
  if (number <= 30) {
    return "subtle";
  }
  if (number >= 70) {
    return "extreme";
  }
  return "medium";
}

function intentLengthBucket(value) {
  const length = value.trim().length;
  if (length === 0) {
    return "none";
  }
  if (length <= 40) {
    return "short";
  }
  if (length <= 100) {
    return "medium";
  }
  return "long";
}

function currentAnalyticsSelection() {
  return {
    synth_target: elements.synthSelect.value,
    sound_type: elements.familySelect.value,
    mood: elements.moodSelect.value,
    register: elements.registerSelect.value,
    intent_used: elements.intentText.value.trim().length > 0,
    intent_length: intentLengthBucket(elements.intentText.value),
    mutation_amount: Number(elements.mutationAmount.value),
    mutation_bucket: mutationBucket(elements.mutationAmount.value),
    brightness_bucket: signedBucket(elements.brightnessRange.value, "darker", "brighter"),
    motion_bucket: signedBucket(elements.motionRange.value, "steadier", "more_motion"),
    attack_bucket: signedBucket(elements.attackRange.value, "softer", "harder"),
    width_bucket: signedBucket(elements.widthRange.value, "narrower", "wider"),
    dirt_bucket: signedBucket(elements.textureRange.value, "cleaner", "dirtier"),
  };
}

function updateControlLabels() {
  elements.brightnessValue.textContent = `${elements.brightnessRange.value}%`;
  elements.motionValue.textContent = `${elements.motionRange.value}%`;
  elements.attackValue.textContent = `${elements.attackRange.value}%`;
  elements.widthValue.textContent = `${elements.widthRange.value}%`;
  elements.textureValue.textContent = `${elements.textureRange.value}%`;
}

function currentProfile() {
  return buildScratchProfile({
    family: elements.familySelect.value,
    mood: elements.moodSelect.value,
    register: elements.registerSelect.value,
    intent: elements.intentText.value,
    mutationAmount: elements.mutationAmount.value,
    brightness: elements.brightnessRange.value,
    motion: elements.motionRange.value,
    attack: elements.attackRange.value,
    width: elements.widthRange.value,
    texture: elements.textureRange.value,
  });
}

function renderProfile(profile) {
  if (!elements.profileMetrics) {
    return;
  }

  const rows = [
    ["Type", familyLabel(profile.family)],
    ["Mood", elements.moodSelect.options[elements.moodSelect.selectedIndex].text],
    ["Register", noteName(profile.pitchHz)],
    ["Mutation", `${Math.round(profile.mutationAmount * 100)}%`],
    ["Brightness", `${Math.round(profile.brightness * 100)}%`],
    ["Motion", `${Math.round(profile.movement * 100)}%`],
    ["Attack", `${Math.round(profile.attack * 100)}%`],
    ["Width", `${Math.round(profile.width * 100)}%`],
    ["Texture", `${Math.round(profile.noise * 100)}%`],
  ];
  elements.profileMetrics.innerHTML = rows.map(([label, value]) => `
    <div class="metric">
      <span class="metric-label">${escapeHtml(label)}</span>
      <strong class="metric-value">${escapeHtml(value)}</strong>
    </div>
  `).join("");
}

function renderPresets(presets) {
  proBatch.sync();
  elements.presetList.innerHTML = "";
  elements.presetsPanel.classList.toggle("has-results", presets.length > 0);
  elements.presetsPanel.classList.toggle("is-pack", presets.length > 0);
  if (!presets.length) {
    const synth = synthTargetDetails(elements.synthSelect.value);
    const emptyMessage = state.proUnlocked
      ? `Choose your direction, then generate a 32-variant ${synth.name} preset pack.`
      : `Activate Pro, then generate a 32-variant ${synth.name} preset pack from your selected direction.`;
    elements.presetList.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  for (const preset of presets) {
    const synth = synthTargetDetails(elements.synthSelect.value);
    const card = document.createElement("article");
    card.className = "preset-card";
    card.innerHTML = `
      <div class="preset-head">
        <div>
          <p class="preset-role">${escapeHtml(preset.roleLabel)}</p>
          <p class="preset-family">${escapeHtml(preset.family)}</p>
          <h3 class="preset-name">${escapeHtml(preset.name)}</h3>
        </div>
      </div>
      <p class="preset-summary">${escapeHtml(preset.summary)}</p>
      <div class="preset-quality-score">
        <span><strong>Direction</strong> ${escapeHtml(preset.roleLabel)}</span>
        <span><strong>Best use</strong> ${bestUseForPreset(preset)}</span>
      </div>
      <p class="preset-quality">Built from the selected intent profile, then biased toward ${preset.roleLabel.toLowerCase()} behavior.</p>
      <div class="param-list">${preset.parameters.map(([label, value]) => `<div class="param-row"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`).join("")}</div>
      <div class="preset-actions">
        <button class="download-button" type="button">
          <span class="download-badge" aria-hidden="true">${synth.badge}</span>
          <span>Download ${synth.extension}</span>
        </button>
      </div>
    `;
    card.querySelector(".download-button").addEventListener("click", () => downloadPreset(preset));
    proBatch.addSelection(card, preset);
    diagnostics.bindResult(card, preset, { synth: elements.synthSelect.value });
    elements.presetList.appendChild(card);
  }
}

function bestUseForPreset(preset) {
  if (preset.familyKey === "bass") {
    return "Low-end starts and bass sketches";
  }
  if (preset.familyKey === "pluck") {
    return "Keys, pulses, and melodic hooks";
  }
  if (preset.familyKey === "texture") {
    return "Drones, FX beds, and transitions";
  }
  return "Pads, cues, and atmospheric layers";
}

function seedUrlForPreset(preset) {
  const seedName = preset.templateFile || SEED_BY_FAMILY[preset.familyKey] || SEED_BY_FAMILY.texture;
  const directory = preset.templateFile ? "velvet-ruins" : "raw";
  return new URL(`./assets/seeds/vital/${directory}/${encodeURIComponent(seedName)}`, import.meta.url);
}

async function loadSeedPreset(preset) {
  const seedName = preset.templateFile || SEED_BY_FAMILY[preset.familyKey] || SEED_BY_FAMILY.texture;
  if (state.seedCache.has(seedName)) {
    return structuredClone(state.seedCache.get(seedName));
  }

  const response = await fetch(seedUrlForPreset(preset));
  if (!response.ok) {
    throw new Error(`Could not load Vital seed preset: ${seedName}`);
  }

  const seedData = await response.json();
  state.seedCache.set(seedName, seedData);
  return structuredClone(seedData);
}

async function buildVitalPresetBlob(preset) {
  const seed = await loadSeedPreset(preset);
  return createVitalPresetBlob(seed, preset);
}

async function loadSerumSeedPreset() {
  const cacheKey = "serum2-base";
  if (state.seedCache.has(cacheKey)) {
    return state.seedCache.get(cacheKey).slice();
  }
  const response = await fetch(new URL("./assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset", import.meta.url));
  if (!response.ok) {
    throw new Error("Could not load the Serum 2 seed preset.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  state.seedCache.set(cacheKey, bytes);
  return bytes.slice();
}

async function loadPigmentsSeedPreset() {
  const cacheKey = "pigments-base";
  if (state.seedCache.has(cacheKey)) {
    return state.seedCache.get(cacheKey).slice();
  }
  const response = await fetch(new URL("./assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset", import.meta.url));
  if (!response.ok) {
    throw new Error("Could not load the Pigments seed preset.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  state.seedCache.set(cacheKey, bytes);
  return bytes.slice();
}

async function buildPresetBlob(preset, synth = elements.synthSelect.value) {
  if (synth === "serum2") {
    return createSerum2PresetBlob(await loadSerumSeedPreset(), preset);
  }
  if (synth === "pigments") {
    return createPigmentsPresetBlob(await loadPigmentsSeedPreset(), preset);
  }
  return buildVitalPresetBlob(preset);
}

async function downloadPreset(preset) {
  try {
    updateStatus(`Preparing ${preset.name} for download...`);
    const { fileName, blob } = await buildPresetBlob(preset);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    updateStatus(`${preset.name} is ready.`);
    analyticsEvent("download_preset", {
      generation_mode: state.lastGenerationMode,
      preset_role: preset.roleLabel,
      sound_type: preset.familyKey,
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("export");
    updateStatus(error.message || "Could not download preset.");
  }
}

async function downloadPack(selected) {
  if (state.presets.length !== PRO_PACK_COUNT || state.lastGenerationMode !== "pro") {
    return;
  }

  const presets = Array.isArray(selected) ? selected : state.presets;
  const synth = elements.synthSelect.value;
  const label = presets.length === PRO_PACK_COUNT ? "32-pack" : "shortlist";
  try {
    updateStatus(`Preparing the ${label} ZIP…`);
    const JSZip = await ensureJsZip();
    const zip = new JSZip();
    const folderName = sanitizeFileName(elements.intentText.value.trim() || `scratch-${elements.familySelect.value}-${elements.moodSelect.value}`);
    const folder = zip.folder(folderName);
    for (const preset of presets) {
      const { fileName, blob } = await buildPresetBlob(preset, synth);
      addPresetToZip(folder, fileName, blob);
    }
    const zipBlob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${folderName}-${label}.zip`;
    link.click();
    URL.revokeObjectURL(url);
    updateStatus(`${label} ZIP ready.`);
    analyticsEvent("download_pack", {
      generation_mode: "pro",
      preset_count: presets.length,
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("export");
    updateStatus(error.message || "Could not build the 32-pack ZIP.");
  }
}

function setLoading(isLoading) {
  state.isGenerating = isLoading;
  proBatch.sync();
  if (elements.generatePack) {
    elements.generatePack.disabled = isLoading || !state.proUnlocked;
    elements.generatePack.classList.toggle("is-loading", isLoading);
  }
}

function generate() {
  if (!state.proUnlocked || state.isGenerating || proBatch.opening) {
    return;
  }
  const variationOptions = variationControls.read();
  if (Object.values(variationOptions.locks).every(Boolean)) {
    updateStatus("Unlock at least one component before generating.");
    return;
  }
  setLoading(true);
  state.lastGenerationMode = "pro";
  updateStatus("Building 32 Pro variants...");
  window.setTimeout(() => {
    try {
      generateBatch(createGenerationSeed(), variationOptions);
      analyticsEvent("generate_pro", {
        preset_count: state.presets.length,
        ...currentAnalyticsSelection(),
      });
    } catch (error) {
      diagnostics.recordError("generation");
      updateStatus(error.message || "Could not generate variants.");
    } finally {
      setLoading(false);
    }
  }, 300);
}

function generateBatch(seed, variationOptions, restored) {
  const profile = currentProfile();
  diagnostics.beginGeneration({ synth: elements.synthSelect.value, seed, profile, variationOptions });
  state.presets = buildScratchProPack(profile, seed, variationOptions);
  diagnostics.capture(state.presets, { synth: elements.synthSelect.value, seed, profile, variationOptions }, { buildPreset: buildPresetBlob });
  proBatch.capture(seed, variationOptions, restored);
  renderPresets(state.presets);
  elements.downloadPack.disabled = false;
  updateStatus("32 Pro variants ready.");
}

function renderUnlockState() {
  proBatch.sync();
  elements.paidFeaturePanel.classList.toggle("is-unlocked", state.proUnlocked);
  elements.paidFeatureActions.hidden = state.proUnlocked;
  elements.paidFeatureUnlock.hidden = state.proUnlocked;
  elements.paidFeaturePreview.hidden = !state.proUnlocked;
  updateStatus(
    state.proUnlocked
      ? "Pro is active. Generate your 32-variant preset pack when ready."
      : "Set your direction, activate Pro, then generate your 32-variant preset pack.",
  );
  if (elements.generatePack) {
    elements.generatePack.disabled = !state.proUnlocked || state.isGenerating;
  }
}

async function unlockPro() {
  const code = elements.paidFeatureKey.value.trim();
  if (!code) {
    elements.paidFeatureUnlockNote.textContent = "Enter your Gumroad license key to unlock this browser.";
    analyticsEvent("unlock_attempt", { result: "empty" });
    return;
  }
  elements.paidFeatureUnlockButton.disabled = true;
  elements.paidFeatureUnlockNote.textContent = "Checking Gumroad license key...";
  const result = await verifyLicenseToken(code);
  elements.paidFeatureUnlockButton.disabled = false;
  if (!result.valid) {
    elements.paidFeatureUnlockNote.textContent = licenseVerificationMessage(result);
    analyticsEvent("unlock_attempt", { result: result.reason === "network" ? "network" : "invalid" });
    return;
  }
  state.proUnlocked = true;
  state.license = result.payload;
  saveLicenseToken(code);
  renderUnlockState();
  renderPresets(state.presets);
  updateStatus(`Preset Mutator Pro is active for ${licenseOwnerLabel(result.payload)}.`);
  analyticsEvent("unlock_attempt", { result: "success" });
}

async function restoreLicense() {
  const storedLicense = getStoredLicenseToken();
  if (storedLicense) {
    elements.paidFeatureUnlockButton.disabled = true;
    elements.paidFeatureUnlockNote.textContent = "Checking saved Gumroad license key...";
    const result = await verifyLicenseToken(storedLicense);
    elements.paidFeatureUnlockButton.disabled = false;
    if (result.valid) {
      state.proUnlocked = true;
      state.license = result.payload;
      return;
    }
    if (result.reason === "network") {
      elements.paidFeatureKey.value = storedLicense;
      elements.paidFeatureUnlockNote.textContent = licenseVerificationMessage(result);
    } else {
      clearLicenseToken();
      elements.paidFeatureUnlockNote.textContent = licenseVerificationMessage(result);
    }
  }
  if (hasLegacyUnlock()) {
    clearLegacyUnlocks();
  }
}

function refreshProfile() {
  updateControlLabels();
  renderProfile(currentProfile());
  syncIntentKeywords();
  syncIntentSummary();
}

function syncSynthTargetUi(announce = false) {
  const synth = synthTargetDetails(elements.synthSelect.value);
  applySynthTheme(elements.synthSelect.value);
  document.querySelectorAll("[data-synth-target]").forEach((button) => {
    const isActive = button.dataset.synthTarget === elements.synthSelect.value;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  const article = elements.synthSelect.value === "pigments" ? "an" : "a";
  elements.heroTitle.textContent = `Create ${article} ${synth.name} preset from intent`;
  elements.heroLede.textContent = `Choose a direction, shape the feel, and export playable ${synth.name} starting points.`;
  elements.exportFormatProof.textContent = `${synth.name} ${synth.extension} files`;
  elements.downloadFormatHint.textContent = `Generate 32 presets and export the complete ${synth.name} ZIP pack.`;
  renderPresets(state.presets);
  if (announce) {
    updateStatus(synth.beta ? `${synth.name} beta target selected.` : "Vital target selected.");
  }
}

function syncIntentKeywords() {
  const value = elements.intentText.value.toLowerCase();
  document.querySelectorAll("[data-intent-keyword]").forEach((button) => {
    const keyword = button.dataset.intentKeyword;
    button.setAttribute("aria-pressed", String(new RegExp(`\\b${keyword}\\b`, "i").test(value)));
  });
}

function syncIntentSummary() {
  const parts = [
    elements.familySelect.options[elements.familySelect.selectedIndex].text,
    elements.moodSelect.options[elements.moodSelect.selectedIndex].text,
    elements.registerSelect.options[elements.registerSelect.selectedIndex].text,
  ];
  const direction = elements.intentText.value.trim().replace(/\s+/g, " ");
  if (direction) {
    parts.push(direction);
  }
  elements.intentSummaryValue.textContent = parts.join(" · ");
}

function toggleIntentKeyword(keyword) {
  const expression = new RegExp(`\\b${keyword}\\b`, "ig");
  const current = elements.intentText.value.trim();
  const next = expression.test(current)
    ? current.replace(expression, "").replace(/\s{2,}/g, " ").trim()
    : `${current}${current ? " " : ""}${keyword}`;
  elements.intentText.value = next;
  refreshProfile();
}

const mutationKnob = new PresetMutatorKnob(elements.mutationKnob, {
  value: Number(elements.mutationAmount.value),
  min: 0,
  max: 100,
  onChange(value) {
    elements.mutationAmount.value = String(value);
    refreshProfile();
  },
});

for (const element of [
  elements.familySelect,
  elements.moodSelect,
  elements.registerSelect,
  elements.intentText,
  elements.brightnessRange,
  elements.motionRange,
  elements.attackRange,
  elements.widthRange,
  elements.textureRange,
]) {
  element.addEventListener("input", refreshProfile);
  element.addEventListener("change", refreshProfile);
}

elements.synthSelect.addEventListener("change", () => syncSynthTargetUi(true));
document.querySelectorAll("[data-synth-target]").forEach((button) => {
  button.addEventListener("click", () => {
    if (elements.synthSelect.value === button.dataset.synthTarget) {
      return;
    }
    elements.synthSelect.value = button.dataset.synthTarget;
    elements.synthSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
});
document.querySelectorAll("[data-intent-keyword]").forEach((button) => {
  button.addEventListener("click", () => toggleIntentKeyword(button.dataset.intentKeyword));
});

elements.generatePack?.addEventListener("click", generate);
elements.downloadPack?.addEventListener("click", downloadPack);
elements.paidFeatureUnlockButton?.addEventListener("click", () => {
  unlockPro();
});
elements.paidFeatureActions?.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) {
    return;
  }
  analyticsEvent("pro_cta_click", {
    checkout: link.href.includes("paypal.com") ? "paypal" : "gumroad",
  });
});

const proBatch = mountProBatch({
  mode: "scratch",
  fields: {
    family: elements.familySelect, mood: elements.moodSelect, register: elements.registerSelect,
    intent: elements.intentText, amount: elements.mutationAmount, brightness: elements.brightnessRange,
    motion: elements.motionRange, attack: elements.attackRange, width: elements.widthRange, texture: elements.textureRange,
  },
  canUse: () => state.proUnlocked,
  isBusy: () => state.isGenerating,
  getResults: () => state.presets,
  getSynth: () => elements.synthSelect.value,
  apply(settings) {
    elements.synthSelect.value = settings.synth;
    variationControls.write(settings);
    mutationKnob.update(settings.controls.amount, { immediate: true });
    syncSynthTargetUi();
    refreshProfile();
    generateBatch(settings.seed, settings, settings);
  },
  exportSelected: downloadPack,
});

syncSynthTargetUi();
refreshProfile();
renderPresets([]);
renderUnlockState();
void restoreLicense().then(renderUnlockState);
