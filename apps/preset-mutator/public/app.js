import { mountFree } from "./upgrade.js";
import { buildSurgeScratchPack, surgeScratchOctave, surgeScratchReadings } from "../../preset-engine/surge-scratch.js";
import { writeSurgeProgram } from "../../preset-engine/surge-format.js";
import { scratchCharacter, editCharacter } from "../../preset-engine/character.js";
import { mountCharacter, mountWorkspace, renderResults } from "/preset-workspace.js";
import { generatedParameters, targetPack, targetPreset } from "../../preset-engine/generated.js";
import { PresetMutatorKnob } from "./preset-mutator-knob.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { applySynthTheme, familyLabel, noteName, synthTargetDetails, escapeHtml, createRng, hashString, slugifyFilename } from "./engine/common.js";
import {
  buildScratchFreePack,
  buildScratchProfile,
} from "./engine/scratch-engine.js";
import { createVitalPresetBlob, SEED_BY_FAMILY } from "./engine/vital-export.js";
import { createSerum2PresetBlob } from "./engine/serum2-export.js";
import { createPigmentsPresetBlob } from "./engine/pigments-export.js";
import { bindPresetVariation } from "./variation-settings.js?v=1";

const state = {
  presets: [],
  resultSets: [],
  activeSetIndex: -1,
  variationSeed: 0,
  seedCache: new Map(),
  isGenerating: false,
  lastGenerationMode: "standard",
};

const elements = {
  synthSelect: document.querySelector("#synth-select"),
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
  generateButton: document.querySelector("#generate-button"),
  status: document.querySelector("#status"),
  profileMetrics: document.querySelector("#profile-metrics"),
  presetList: document.querySelector("#preset-list"),
  presetsPanel: document.querySelector("#presets-panel"),
  resultSetToolbar: document.querySelector("#result-set-toolbar"),
  resultSetLabel: document.querySelector("#result-set-label"),
  newSetButton: document.querySelector("#new-set-button"),
  previousSetButton: document.querySelector("#previous-set-button"),
  latestSetButton: document.querySelector("#latest-set-button"),
  exportFormatProof: document.querySelector("#export-format-proof"),
  downloadFormatHint: document.querySelector("#download-format-hint"),
  resultsFormatNote: document.querySelector("#results-format-note"),
};

let settingsChanged = false;
document.querySelector("main").addEventListener("input", (event) => {
  if (event.target.matches("input:not([type=password]), select, textarea")
      && !event.target.closest("[data-mutator-tool], [data-analytics-settings]")) settingsChanged = true;
});
window.mutatorSuite?.confirmBeforeLeaving(() => (state.presets.length || state.isGenerating || settingsChanged)
  ? "Leaving clears this session’s settings and results. Download any presets you want to keep."
  : "");

const ANALYTICS_MODE = "scratch";
const diagnostics = createPresetDiagnostics({ edition: "lite", mode: "scratch", getContext: () => ({ synth: elements.synthSelect.value }) });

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
  const output = synthTargetDetails(synth);
  elements.resultsFormatNote.textContent = synth === "surge-xt"
    ? "Export native .fxp patches built from original Kreativ Sound starting patches."
    : synth === "pigments"
    ? "Each export is an importable `.pgtx` bank built from a Pigments 7 seed with bounded parameter changes."
    : `Each export is a real \`${output.extension}\` preset built from the selected direction and a neutralized ${output.name} seed.`;
  renderResults({
    items: presets, display: preset => targetPreset(preset, synth), synth: synthTargetDetails(synth),
    parameters: preset => preset.synth === "surge-xt" ? surgeScratchReadings(preset)
      : preset.accurate ? generatedParameters(targetPreset(preset, synth), synth) : preset.parameters,
    download: downloadPreset,
    report: (card, preset) => diagnostics.bindResult(card, preset, { synth }),
  });
}

function renderResultSetToolbar() {
  const hasSets = state.resultSets.length > 0;
  elements.resultSetToolbar.hidden = !hasSets;
  if (!hasSets) {
    return;
  }

  const current = state.activeSetIndex + 1;
  const total = state.resultSets.length;
  const isLatest = state.activeSetIndex === total - 1;
  elements.resultSetLabel.textContent = `Set ${current} of ${total} in this browser session`;
  elements.previousSetButton.disabled = state.activeSetIndex <= 0;
  elements.latestSetButton.hidden = isLatest;
}

function storeResultSet(presets, seed, settingsVersion) {
  state.resultSets.push({ seed, presets, settingsVersion, controls: variationSettings.readControls() });
  if (state.resultSets.length > 3) {
    state.resultSets.shift();
  }
  state.activeSetIndex = state.resultSets.length - 1;
  state.presets = presets;
  renderResultSetToolbar();
}

function showResultSet(index) {
  if (index < 0 || index >= state.resultSets.length) {
    return;
  }
  state.activeSetIndex = index;
  state.presets = state.resultSets[index].presets;
  syncSynthTargetUi();
  renderResultSetToolbar();
  updateStatus(`Showing set ${index + 1} of ${state.resultSets.length}.`);
}

function seedUrlForFamily(family) {
  const seedName = SEED_BY_FAMILY[family] || SEED_BY_FAMILY.texture;
  return new URL(`./assets/seeds/vital/raw/${encodeURIComponent(seedName)}`, import.meta.url);
}

function serumSeedUrl() {
  return new URL("./assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset", import.meta.url);
}

function pigmentsSeedUrl() {
  return new URL("./assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset", import.meta.url);
}

async function loadSeedPreset(family) {
  const seedName = SEED_BY_FAMILY[family] || SEED_BY_FAMILY.texture;
  if (state.seedCache.has(seedName)) {
    return structuredClone(state.seedCache.get(seedName));
  }

  const response = await fetch(seedUrlForFamily(family));
  if (!response.ok) {
    throw new Error(`Could not load Vital seed preset: ${seedName}`);
  }

  const preset = await response.json();
  state.seedCache.set(seedName, preset);
  return structuredClone(preset);
}

async function buildVitalPresetBlob(preset) {
  const seed = await loadSeedPreset(preset.familyKey);
  return createVitalPresetBlob(seed, preset);
}

async function loadSerumSeedPreset() {
  const cacheKey = "serum2-base";
  if (state.seedCache.has(cacheKey)) {
    return state.seedCache.get(cacheKey).slice();
  }

  const response = await fetch(serumSeedUrl());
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
  const response = await fetch(pigmentsSeedUrl());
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

function setLoading(isLoading) {
  state.isGenerating = isLoading;
  elements.generateButton.disabled = isLoading;
  elements.generateButton.classList.toggle("is-loading", isLoading);
  variationSettings.sync();
}

function buildResultSet(seed, settingsVersion = 7, restored) {
  const profile = currentProfile();
  const context = { synth: elements.synthSelect.value, seed, profile };
  diagnostics.beginGeneration(context);
  const presets = context.synth === "surge-xt"
    ? buildSurgeScratchPack(profile, seed, {
      settingsVersion, count: 3, rngFor: key => createRng(hashString(key)), nameFile: slugifyFilename,
    })
    : targetPack(buildScratchFreePack, profile, seed, { accurate: settingsVersion >= 3, nativeRecipe: settingsVersion >= 4, settingsVersion }).map(preset => ({ ...preset, synth: context.synth }));
  if (restored ? restored.single : Number(elements.mutationAmount.value) === 0) presets.length = 1;
  diagnostics.capture(presets, context, { buildPreset: buildPresetBlob });
  storeResultSet(presets, seed, settingsVersion);
  renderPresets(presets);
  updateStatus(presets.length === 1 ? "One baseline. Raise intensity to create variations." : "3 variants ready.");
  return presets;
}

function generate() {
  if (state.isGenerating || variationSettings.opening) return;
  setLoading(true);
  state.lastGenerationMode = "standard";
  updateStatus("Building sounds…");
  window.setTimeout(() => {
    try {
      state.variationSeed += 1;
      const presets = buildResultSet(state.variationSeed);
      analyticsEvent("generate", {
        preset_count: presets.length,
        variation_set: state.variationSeed,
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
  elements.exportFormatProof.textContent = `${synth.name} ${synth.extension} files`;
  elements.downloadFormatHint.textContent = `Download individual \`${synth.extension}\` files and finish the best direction inside ${synth.name}.`;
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
    refreshProfile();
  },
});

const variationSettings = bindPresetVariation({
  mode: "scratch",
  fields: {
    family: elements.familySelect, mood: elements.moodSelect, register: elements.registerSelect,
    intent: elements.intentText, amount: elements.mutationAmount, brightness: elements.brightnessRange,
    motion: elements.motionRange, attack: elements.attackRange, width: elements.widthRange, texture: elements.textureRange,
  },
  getSynth: displayedSynth,
  getSet: () => state.resultSets[state.activeSetIndex],
  getSource: () => null,
  isBusy: () => state.isGenerating,
  apply(restored) {
    const { synth, seed, controls, settingsVersion } = restored;
    variationSettings.setControls(controls);
    mutationKnob.update(controls.amount, { immediate: true });
    elements.synthSelect.value = synth;
    state.variationSeed = seed ?? 0;
    state.presets = [];
    state.resultSets = [];
    state.activeSetIndex = -1;
    diagnostics.clear();
    settingsChanged = true;
    refreshProfile();
    syncSynthTargetUi();
    renderResultSetToolbar();
    if (seed !== null) buildResultSet(seed, settingsVersion, restored);
    else updateStatus("Settings opened. Generate 3 variants when ready.");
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

elements.generateButton.addEventListener("click", generate);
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
elements.newSetButton.addEventListener("click", generate);
elements.previousSetButton.addEventListener("click", () => showResultSet(state.activeSetIndex - 1));
elements.latestSetButton.addEventListener("click", () => showResultSet(state.resultSets.length - 1));
document.querySelectorAll("[data-pro-upsell]").forEach((link) => {
  link.addEventListener("click", () => {
    analyticsEvent("pro_upsell_click", { source: link.dataset.proUpsell });
  });
});

refreshProfile();
syncSynthTargetUi();
renderPresets([]);
renderResultSetToolbar();

mountWorkspace({ knob: mutationKnob, settings: variationSettings,
  synthSelect: elements.synthSelect, displayedSynth,
});

mountFree({
  mode: ANALYTICS_MODE, settings: variationSettings, analyticsEvent,
  source: () => null, build: buildPresetBlob,
});
