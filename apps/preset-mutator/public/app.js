import { PresetMutatorKnob } from "./preset-mutator-knob.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { applySynthTheme, familyLabel, noteName, synthTargetDetails, escapeHtml } from "./engine/common.js";
import {
  buildScratchFreePack,
  buildScratchProfile,
  SCRATCH_FREE_VARIANT_LIMIT,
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

const FREE_VARIANT_LIMIT = SCRATCH_FREE_VARIANT_LIMIT;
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
  elements.presetList.innerHTML = "";
  elements.presetsPanel.classList.toggle("has-results", presets.length > 0);
  elements.presetsPanel.classList.toggle("is-pack", presets.length > FREE_VARIANT_LIMIT);
  if (!presets.length) {
    const synth = synthTargetDetails(elements.synthSelect.value);
    elements.presetList.innerHTML = `<p class="empty-state">Click <strong>Generate 3 Variants</strong> to create from-scratch ${synth.name} starting points.</p>`;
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
    diagnostics.bindResult(card, preset, { synth: elements.synthSelect.value });
    elements.presetList.appendChild(card);
  }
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

function storeResultSet(presets, seed = state.variationSeed) {
  state.resultSets.push({ seed, presets, controls: variationSettings.readControls() });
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
  renderPresets(state.presets);
  renderResultSetToolbar();
  updateStatus(`Showing set ${index + 1} of ${state.resultSets.length}.`);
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

function setLoading(isLoading) {
  state.isGenerating = isLoading;
  elements.generateButton.disabled = isLoading;
  elements.generateButton.classList.toggle("is-loading", isLoading);
  variationSettings.sync();
}

function buildResultSet(seed) {
  const profile = currentProfile();
  const context = { synth: elements.synthSelect.value, seed, profile };
  diagnostics.beginGeneration(context);
  const presets = buildScratchFreePack(profile, seed);
  diagnostics.capture(presets, context, { buildPreset: buildPresetBlob });
  storeResultSet(presets, seed);
  renderPresets(presets);
  updateStatus("3 variants ready.");
  return presets;
}

function generate() {
  if (state.isGenerating || variationSettings.opening) return;
  setLoading(true);
  state.lastGenerationMode = "standard";
  updateStatus("Building 3 variants...");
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
  elements.exportFormatProof.textContent = `${synth.name} ${synth.extension} files`;
  elements.downloadFormatHint.textContent = `Download individual \`${synth.extension}\` files and finish the best direction inside ${synth.name}.`;
  elements.resultsFormatNote.textContent = elements.synthSelect.value === "pigments"
    ? "Each export is an importable `.pgtx` bank built from a Pigments 7 seed with bounded parameter changes."
    : `Each export is a real \`${synth.extension}\` preset built from the selected direction and a neutralized ${synth.name} seed.`;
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

const variationSettings = bindPresetVariation({
  mode: "scratch",
  fields: {
    family: elements.familySelect, mood: elements.moodSelect, register: elements.registerSelect,
    intent: elements.intentText, amount: elements.mutationAmount, brightness: elements.brightnessRange,
    motion: elements.motionRange, attack: elements.attackRange, width: elements.widthRange, texture: elements.textureRange,
  },
  getSynth: () => elements.synthSelect.value,
  getSet: () => state.resultSets[state.activeSetIndex],
  getSource: () => null,
  isBusy: () => state.isGenerating,
  apply({ synth, seed, controls }) {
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
    if (seed !== null) buildResultSet(seed);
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
document.querySelectorAll("[data-intent-keyword]").forEach((button) => {
  button.addEventListener("click", () => toggleIntentKeyword(button.dataset.intentKeyword));
});
document.querySelectorAll("[data-pro-upsell]").forEach((link) => {
  link.addEventListener("click", () => {
    analyticsEvent("pro_upsell_click", { source: link.dataset.proUpsell });
  });
});

refreshProfile();
syncSynthTargetUi();
renderPresets([]);
renderResultSetToolbar();
