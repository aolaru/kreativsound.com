import { soundRecipe, unavailableGenerated } from "./engine/sound-direction.js";
import { mountPro } from "./upgrade.js";
import { directionScale } from "./engine/variation-controls.js";
import { buildSurgeScratchPack, surgeScratchOctave, surgeScratchReadings } from "../../preset-engine/surge-scratch.js";
import { writeSurgeProgram } from "../../preset-engine/surge-format.js";
import { scratchCharacter, editCharacter } from "../../preset-engine/character.js";
import { mountCharacter, mountWorkspace, renderResults } from "/preset-workspace.js";
import { generatedParameters, targetPack, targetPreset } from "../../preset-engine/generated.js";
import { mountProBatch } from "./pro-batch.js";
import { PresetMutatorKnob } from "./preset-mutator-knob.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { mountProVariationControls } from "./pro-variation-controls.js";
import { addPresetToZip, applySynthTheme, createGenerationSeed, ensureJsZip, familyLabel, noteName, sanitizeFileName, synthTargetDetails, escapeHtml, createRng, hashString } from "./engine/common.js";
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
    ["Register", elements.synthSelect.value === "surge-xt"
      ? profile.register + " (" + surgeScratchOctave(profile) * 12 + " st)" : noteName(profile.pitchHz)],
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

// Existing generated models can be exported to Vital, Serum 2 or Pigments.
// A Surge set is native and keeps its output target in the results and recipe.
function displayedSynth() {
  const target = elements.synthSelect.value;
  if (!state.presets.length) return target;
  if (state.presets[0].synth === "surge-xt") return "surge-xt";
  return target === "surge-xt" ? state.presets[0].synth : target;
}

function renderPresets(presets) {
  const synth = displayedSynth();
  renderResults({
    batch: proBatch,
    items: presets, display: preset => targetPreset(preset, synth), synth: synthTargetDetails(synth),
    parameters: preset => preset.synth === "surge-xt" ? surgeScratchReadings(preset)
      : preset.accurate ? generatedParameters(targetPreset(preset, synth), synth) : preset.parameters,
    download: downloadPreset,
    report: (card, preset) => diagnostics.bindResult(card, preset, { synth }),
  });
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

async function buildPresetBlob(preset, synth = displayedSynth()) {
  if (preset.synth === "surge-xt") {
    return { fileName: preset.downloadName, blob: new Blob([writeSurgeProgram(preset)], { type: "application/octet-stream" }) };
  }
  preset = targetPreset(preset, synth);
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
  const synth = displayedSynth();
  const label = presets.length === PRO_PACK_COUNT ? "32-pack" : "shortlist";
  const { intent, family, mood } = proBatch.getSet().controls;
  try {
    updateStatus(`Preparing the ${label} ZIP…`);
    const JSZip = await ensureJsZip();
    const zip = new JSZip();
    const folderName = sanitizeFileName(intent.trim() || `scratch-${family}-${mood}`);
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
  if (!variationControls.refresh()) {
    updateStatus("Choose an available sound direction before generating.");
    return;
  }
  if (!proBatch.confirmReplace()) return;
  setLoading(true);
  state.lastGenerationMode = "pro";
  updateStatus("Building sounds…");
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
  const synth = elements.synthSelect.value;
  state.presets = synth === "surge-xt"
    ? buildSurgeScratchPack(profile, seed, {
      count: PRO_PACK_COUNT, rngFor: key => createRng(hashString(key)), nameFile: sanitizeFileName,
      soundRecipe: index => soundRecipe(variationOptions.sound, index),
      scale: directionScale(variationOptions), locks: variationOptions.locks,
      settingsVersion: restored?.settingsVersion ?? 10,
    })
    : targetPack(buildScratchProPack, profile, seed, { ...variationOptions, accurate: restored?.settingsVersion !== 1, nativeRecipe: !restored || restored.settingsVersion >= 4, settingsVersion: restored?.settingsVersion ?? 10 }).map(preset => ({ ...preset, synth }));
  if (restored ? restored.single : Number(elements.mutationAmount.value) === 0) state.presets.length = 1;
  diagnostics.capture(state.presets, { synth: elements.synthSelect.value, seed, profile, variationOptions }, { buildPreset: buildPresetBlob });
  proBatch.capture(seed, variationOptions, restored);
  renderPresets(state.presets);
  elements.downloadPack.disabled = state.presets.length !== PRO_PACK_COUNT;
  updateStatus(state.presets.length === 1 ? "One baseline. Raise intensity to create variations." : "32 Pro variants ready.");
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
  elements.paidFeatureKey.value = "";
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
  syncCharacter();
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
  renderProfile(currentProfile());
  renderPresets(state.presets);
  if (announce) {
    updateStatus(`${synth.name}${synth.beta ? " beta" : ""} target selected.`);
  }
}

const syncCharacter = mountCharacter(elements.intentText, scratchCharacter, editCharacter);

const mutationKnob = new PresetMutatorKnob(elements.mutationKnob, {
  value: Number(elements.mutationAmount.value),
  min: 0,
  max: 100,
  onChange(value) {
    elements.mutationAmount.value = String(value);
    variationControls.refresh();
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
  analyticsEvent("pro_compare_click");
});

const proBatch = mountProBatch({
  buildNative: buildPresetBlob,
  mode: "scratch",
  fields: {
    family: elements.familySelect, mood: elements.moodSelect, register: elements.registerSelect,
    intent: elements.intentText, amount: elements.mutationAmount, brightness: elements.brightnessRange,
    motion: elements.motionRange, attack: elements.attackRange, width: elements.widthRange, texture: elements.textureRange,
  },
  canUse: () => state.proUnlocked,
  isBusy: () => state.isGenerating,
  getResults: () => state.presets,
  getSynth: displayedSynth,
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

variationControls.setAvailability(options => Number(elements.mutationAmount.value)
  ? unavailableGenerated(options, elements.synthSelect.value, elements.familySelect.value) : new Set());
elements.synthSelect.addEventListener("change", variationControls.refresh);
elements.familySelect.addEventListener("change", variationControls.refresh);
mountWorkspace({ knob: mutationKnob, settings: proBatch, variationControls,
  synthSelect: elements.synthSelect, displayedSynth,
});

mountPro({
  mode: ANALYTICS_MODE, fields: proBatch.fields, analyticsEvent, forget: clearLicenseToken,
  async apply(project) {
    mutationKnob.update(project.controls.amount, { immediate: true });
    elements.synthSelect.value = project.synth;
    syncSynthTargetUi();
    refreshProfile();
  },
});
