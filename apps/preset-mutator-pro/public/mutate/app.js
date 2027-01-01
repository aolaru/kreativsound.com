import { controlGoal, eligibleControls } from "../../../preset-engine/native-variation.js";
import { serumControls } from "../../../preset-engine/serum.js";
import { pigmentControls, pigmentFields } from "../../../preset-engine/pigments.js";
import { SOUND_DIRECTIONS, focusedRoles } from "../engine/sound-direction.js";
import { mountPro, chooseEntry } from "../upgrade.js";
import { directionScale, mutationParameterAllowed } from "../engine/variation-controls.js";
import { createSurgeVariantBlob, generateSurgeVariants, MAX_SURGE_FILE_BYTES, parseSurgePatch } from "../../../preset-engine/surge-format.js";
import { mountWorkspace, renderResults } from "/preset-workspace.js";
import { directedValue, mutateVital, vitalResultRole, summarizeVariantFocus } from "../../../preset-engine/mutation.js";
import { mountProBatch, batchSourceIdentity } from "../pro-batch.js";
import { PresetMutatorKnob } from "../preset-mutator-knob.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { mountProVariationControls } from "../pro-variation-controls.js";
import { createRng, hashString, addPresetToZip, applySynthTheme, createGenerationSeed, ensureJsZip, slugifyFilename, synthTargetDetails, escapeHtml } from "../engine/common.js";
import {
  buildPresetMutateStrategy,
  generatePresetVariants as createPresetVariants,
  PRESET_MUTATE_PRO_PACK_COUNT,
  presetSummary as summarizeVitalPreset,
  PRO_PACK_ROLES, parameterConfigForKey,
} from "../engine/preset-mutate-engine.js";
import { generateSerum2PresetVariants, summarizeSerum2Preset } from "../engine/serum2-format.js";
import { createSerum2VariantBlob, parseSerum2Preset } from "../engine/serum2-export.js";
import { generatePigmentsPresetVariants, readPigmentsParameter } from "../engine/pigments-format.js";
import { createPigmentsVariantBlob, parsePigmentsBank } from "../engine/pigments-export.js";
import {
  clearLegacyUnlocks,
  clearLicenseToken,
  getStoredLicenseToken,
  hasLegacyUnlock,
  licenseOwnerLabel,
  licenseVerificationMessage,
  saveLicenseToken,
  verifyLicenseToken,
} from "../engine/offline-license.js";

const variationControls = mountProVariationControls();

const state = {
  sourcePreset: null,
  sourceFile: null,
  sourceFormat: null,
  sourceIdentity: null,
  loadingSource: false,
  generatedVariants: [],
  isGenerating: false,
  suiteUnlocked: false,
  license: null,
  lastGenerationMode: "pro",
};

window.mutatorSuite?.confirmBeforeLeaving(() => (state.sourcePreset || state.isGenerating)
  ? "Leaving clears the loaded source and any results. Download any presets you want to keep."
  : "");

const elements = {
  fileInput: document.querySelector("#file-input"),
  uploadMessage: document.querySelector("#upload-message"),
  presetDropZone: document.querySelector("#preset-drop-zone"),
  presetName: document.querySelector("#preset-name"),
  presetAuthor: document.querySelector("#preset-author"),
  presetSample: document.querySelector("#preset-sample"),
  presetModulations: document.querySelector("#preset-modulations"),
  presetWavetables: document.querySelector("#preset-wavetables"),
  presetFile: document.querySelector("#preset-file"),
  presetSummary: document.querySelector("#preset-summary"),
  mutationKnob: document.querySelector("#mutation-knob"),
  amountRange: document.querySelector("#amount-range"),
  surgePitch: document.querySelector("#surge-pitch-note"),
  preservePitch: document.querySelector("#preserve-pitch"),
  brightnessRange: document.querySelector("#brightness-range"),
  brightnessValue: document.querySelector("#brightness-value"),
  motionRange: document.querySelector("#motion-range"),
  motionValue: document.querySelector("#motion-value"),
  attackRange: document.querySelector("#attack-range"),
  attackValue: document.querySelector("#attack-value"),
  widthRange: document.querySelector("#width-range"),
  widthValue: document.querySelector("#width-value"),
  dirtRange: document.querySelector("#dirt-range"),
  dirtValue: document.querySelector("#dirt-value"),
  status: document.querySelector("#status"),
  paidFeaturePanel: document.querySelector("#paid-feature-panel"),
  paidFeatureActions: document.querySelector("#paid-feature-actions"),
  paidFeatureUnlock: document.querySelector("#paid-feature-unlock"),
  paidFeatureKey: document.querySelector("#paid-feature-key"),
  paidFeatureUnlockButton: document.querySelector("#paid-feature-unlock-button"),
  paidFeatureUnlockNote: document.querySelector("#paid-feature-unlock-note"),
  paidFeaturePreview: document.querySelector("#paid-feature-preview"),
  generatePack: document.querySelector("#generate-pack"),
  downloadPack: document.querySelector("#download-pack"),
  sourceMetrics: document.querySelector("#source-metrics"),
  strategyMetrics: document.querySelector("#strategy-metrics"),
  analysisShell: document.querySelector("#analysis-shell"),
  analysisToggle: document.querySelector("#analysis-toggle"),
  analysisContent: document.querySelector("#analysis-content"),
  presetList: document.querySelector("#preset-list"),
};

const PRO_PACK_COUNT = PRESET_MUTATE_PRO_PACK_COUNT;
const ANALYTICS_MODE = "preset";
const diagnostics = createPresetDiagnostics({ edition: "pro", mode: "mutate", getContext: () => ({ synth: state.sourceFormat }) });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("../service-worker.js", import.meta.url).href).catch(() => {
      // Installability should fail quietly rather than affecting the app UI.
    });
  });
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

function amountBucket(value) {
  const number = Number(value);
  if (number <= 30) {
    return "subtle";
  }
  if (number >= 70) {
    return "extreme";
  }
  return "medium";
}

function countBucket(count) {
  if (count <= 8) {
    return "small";
  }
  if (count <= 24) {
    return "medium";
  }
  return "large";
}

function currentAnalyticsSelection() {
  return {
    synth_target: state.sourceFormat || "none",
    mutation_amount: Number(elements.amountRange.value),
    mutation_bucket: amountBucket(elements.amountRange.value),
    brightness_bucket: signedBucket(elements.brightnessRange.value, "darker", "brighter"),
    motion_bucket: signedBucket(elements.motionRange.value, "steadier", "more_motion"),
    attack_bucket: signedBucket(elements.attackRange.value, "softer", "harder"),
    width_bucket: signedBucket(elements.widthRange.value, "narrower", "wider"),
    dirt_bucket: signedBucket(elements.dirtRange.value, "cleaner", "dirtier"),
    source_wavetables_bucket: countBucket(state.sourcePreset?.summary?.wavetableCount || 0),
    source_modulations_bucket: countBucket(state.sourcePreset?.summary?.modulationCount || 0),
    safe_parameter_bucket: countBucket(state.sourcePreset?.summary?.scalarKeys?.length || 0),
  };
}

function toPercent(value) {
  const normalized = Number(value);
  return `${normalized > 0 ? "+" : ""}${normalized}%`;
}

function amountLabel(value) {
  const numeric = Number(value);
  if (numeric < 28) {
    return "Subtle";
  }
  if (numeric < 62) {
    return "Medium";
  }
  return "Extreme";
}

function updateControlLabels() {
  elements.brightnessValue.textContent = toPercent(elements.brightnessRange.value);
  elements.motionValue.textContent = toPercent(elements.motionRange.value);
  elements.attackValue.textContent = toPercent(elements.attackRange.value);
  elements.widthValue.textContent = toPercent(elements.widthRange.value);
  elements.dirtValue.textContent = toPercent(elements.dirtRange.value);
}

function setUploadMessage(message = "") {
  if (!message) {
    elements.uploadMessage.hidden = true;
    elements.uploadMessage.textContent = "";
    return;
  }

  elements.uploadMessage.hidden = false;
  elements.uploadMessage.textContent = message;
}

function renderSourceMetrics() {
  if (!state.sourcePreset) {
    elements.sourceMetrics.innerHTML = `<p class="empty-state">Load a preset to inspect its structure.</p>`;
    return;
  }

  const summary = state.sourcePreset.summary;
  const metrics = [
    ["Format", synthTargetDetails(state.sourceFormat).name],
    ["Author", summary.author],
    ["Sample", summary.sampleName],
    ["Wavetables", String(summary.wavetableCount)],
    ["Modulations", String(summary.modulationCount)],
    ["Safe Params", String(summary.scalarKeys.length)],
    ["Macros", String(summary.macroCount)],
  ];

  elements.sourceMetrics.innerHTML = metrics
    .map(
      ([label, value]) => `
        <div class="metric">
          <span class="metric-label">${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
        </div>
      `,
    )
    .join("");
}

function renderStrategyMetrics() {
  if (!state.sourcePreset) {
    elements.strategyMetrics.innerHTML = `<p class="empty-state">Controls will summarize here once a preset is loaded.</p>`;
    return;
  }

  const metrics = [
    ["Amount", amountLabel(elements.amountRange.value)],
    ["Tone", toPercent(elements.brightnessRange.value)],
    ["Motion", toPercent(elements.motionRange.value)],
    ["Attack", toPercent(elements.attackRange.value)],
    ["Space", toPercent(elements.widthRange.value)],
    ["Dirt", toPercent(elements.dirtRange.value)],
  ];

  elements.strategyMetrics.innerHTML = metrics
    .map(
      ([label, value]) => `
        <div class="metric">
          <span class="metric-label">${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
        </div>
      `,
    )
    .join("");
}

// Inspect safe controls once per imported patch. Vital and Surge have
// route-specific rules, so probe one scalar-only candidate using their mapper.
const nativeControls = new WeakMap();
function unavailableDirections(options) {
  const source = state.sourcePreset;
  const unavailable = new Set();
  if (!source || !Number(elements.amountRange.value)) return unavailable;
  const { locks, direction } = options;
  const strategy = { amount: .6 };
  const scale = directionScale(options);
  const keys = source.summary.scalarKeys.filter(key =>
    mutationParameterAllowed(key, parameterConfigForKey(key)?.zone, options));
  if (!nativeControls.has(source)) {
    if (source.format === "serum2") nativeControls.set(source, serumControls(source.data));
    if (source.format === "pigments") nativeControls.set(source, pigmentControls(pigmentFields(source.presetText)));
  }
  const controls = eligibleControls(nativeControls.get(source) ?? [], options);
  for (const sound of Object.keys(SOUND_DIRECTIONS)) {
    if (sound === "mixed") continue;
    const roles = focusedRoles([0, 1, 2, 3], sound, 10);
    const available = roles.some(role => {
      if (source.format === "vital") {
        const changes = mutateVital({ settingsVersion: 10, settings: { ...source.data.settings },
          keys, configFor: parameterConfigForKey, role, strategy, rng: createRng(17),
          scale, locks, stayClose: direction === "stay-close", preservePitch: elements.preservePitch.checked });
        return vitalResultRole(role, 0, changes, strategy.amount) === role;
      }
      if (source.format === "surge-xt") {
        try {
          const [probe] = generateSurgeVariants({ source, roles: [role], strategy, seed: 1,
            rngFor: () => createRng(17), nameFile: slugifyFilename, directedValue,
            settingsVersion: 10, direction, scale, locks });
          return !probe.directionUnavailable;
        } catch { return false; }
      }
      return controls.some(c => {
        const goal = controlGoal(role.goals, c);
        return (goal > 0 && c.value < c.high) || (goal < 0 && c.value > c.low);
      });
    });
    if (!available) unavailable.add(sound);
  }
  return unavailable;
}

function updateSourceUi() {
  variationControls.refresh();
  elements.preservePitch.closest("label").hidden = state.sourceFormat !== "vital";
  elements.surgePitch.hidden = state.sourceFormat !== "surge-xt";
  if (!state.sourcePreset) {
    applySynthTheme("vital");
    elements.presetDropZone.classList.remove("has-preset");
    elements.presetName.textContent = "No preset loaded";
    elements.presetAuthor.textContent = "-";
    elements.presetSample.textContent = "-";
    elements.presetModulations.textContent = "-";
    elements.presetWavetables.textContent = "-";
    elements.presetFile.textContent = "No file loaded";
    elements.presetSummary.hidden = true;
    elements.analysisShell.hidden = true;
    setAnalysisVisible(false);
    if (elements.generatePack) {
      elements.generatePack.disabled = true;
    }
    if (elements.downloadPack) {
      elements.downloadPack.disabled = true;
    }
    renderSourceMetrics();
    renderStrategyMetrics();
    return;
  }

  const summary = state.sourcePreset.summary;
  applySynthTheme(state.sourceFormat);
  elements.presetDropZone.classList.add("has-preset");
  elements.presetName.textContent = summary.name;
  elements.presetAuthor.textContent = summary.author;
  elements.presetSample.textContent = summary.sampleName;
  elements.presetModulations.textContent = String(summary.modulationCount);
  elements.presetWavetables.textContent = String(summary.wavetableCount);
  elements.presetFile.textContent = state.sourceFile.name + (state.sourcePreset.entryCount > 1
    ? " · Entry " + (state.sourcePreset.entryIndex + 1) + " of " + state.sourcePreset.entryCount : "");
  elements.presetSummary.hidden = false;
  elements.analysisShell.hidden = false;
  if (elements.generatePack) {
    elements.generatePack.disabled = !state.suiteUnlocked || state.isGenerating;
  }
  if (elements.downloadPack) {
    elements.downloadPack.disabled = state.isGenerating || state.lastGenerationMode !== "pro" || state.generatedVariants.length !== PRO_PACK_COUNT;
  }
  renderSourceMetrics();
  renderStrategyMetrics();
}

function buildStrategyWeights() {
  return buildPresetMutateStrategy({
    tone: elements.brightnessRange.value,
    motion: elements.motionRange.value,
    attack: elements.attackRange.value,
    space: elements.widthRange.value,
    dirt: elements.dirtRange.value,
    amount: elements.amountRange.value,
  });
}

function generateVariants(variationOptions, generationSeed, accurate, settingsVersion, presetName) {
  const controls = {
    amount: elements.amountRange.value,
    tone: elements.brightnessRange.value,
    motion: elements.motionRange.value,
    attack: elements.attackRange.value,
    space: elements.widthRange.value,
    dirt: elements.dirtRange.value,
  };
  state.diagnosticGenerationSeed = generationSeed;
  diagnostics.beginGeneration({ synth: state.sourceFormat, seed: generationSeed, controls: buildStrategyWeights(), variationOptions }, { sourceFile: state.sourceFile });
  if (state.sourceFormat === "surge-xt") {
    return generateSurgeVariants({
      source: state.sourcePreset,
      roles: focusedRoles(PRO_PACK_ROLES, variationOptions.sound, settingsVersion),
      strategy: buildStrategyWeights(),
      seed: generationSeed,
      rngFor: key => createRng(hashString(key)),
      nameFile: slugifyFilename,
      directedValue, settingsVersion,
      direction: variationOptions.direction,
      scale: directionScale(variationOptions),
      locks: variationOptions.locks,
    });
  }
  if (state.sourceFormat === "pigments") {
    return generatePigmentsPresetVariants({
      accurate, nativeRecipe: settingsVersion >= 4, settingsVersion, variationOptions,
      sourcePreset: state.sourcePreset,
      strategy: buildStrategyWeights(),
      variationSeed: generationSeed,
    });
  }
  if (state.sourceFormat === "serum2") {
    return generateSerum2PresetVariants({
      accurate, nativeRecipe: settingsVersion >= 4, settingsVersion, variationOptions,
      sourcePreset: state.sourcePreset,
      strategy: buildStrategyWeights(),
      controls,
      variationSeed: generationSeed,
    });
  }
  return createPresetVariants({
    preservePitch: elements.preservePitch.checked, settingsVersion, presetName,
    accurate, variationOptions,
    sourcePreset: state.sourcePreset,
    strategy: buildStrategyWeights(),
    mode: "pro",
    controls,
    generationSeed,
  });
}

async function buildVariantBlob(variant, format = state.sourceFormat) {
  if (format === "surge-xt") return createSurgeVariantBlob(variant);
  if (format === "serum2") return createSerum2VariantBlob(variant);
  if (format === "pigments") return createPigmentsVariantBlob(variant);
  return { fileName: variant.downloadName, blob: new Blob([JSON.stringify(variant.data)], { type: "application/json" }) };
}

async function downloadVariant(variant) {
  try {
  const payload = await buildVariantBlob(variant);
  const blob = payload.blob;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = payload.fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  analyticsEvent("download_preset", {
    generation_mode: state.lastGenerationMode,
    preset_role: variant.role.label,
    preset_group: variant.groupKey,
    changed_parameters_bucket: countBucket(variant.changedParameters.length),
    ...currentAnalyticsSelection(),
  });
  } catch (error) {
    diagnostics.recordError("export");
    elements.status.textContent = error.message || "Could not download the preset variant.";
  }
}

async function downloadVariantPack(selected) {
  if (state.generatedVariants.length !== PRO_PACK_COUNT) return;

  const variants = Array.isArray(selected) ? selected : state.generatedVariants;
  const format = state.sourceFormat;
  const sourceName = state.sourcePreset?.summary?.name || "Preset Mutator Pack";
  const label = variants.length === PRO_PACK_COUNT ? "32 Preset Pack" : "Shortlist";
  try {
    elements.status.textContent = "Preparing the preset ZIP…";
    const JSZip = await ensureJsZip();
    const zip = new JSZip();
    for (const variant of variants) {
      const payload = await buildVariantBlob(variant, format);
      addPresetToZip(zip, payload.fileName, payload.blob);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugifyFilename(sourceName)} - ${label}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    elements.status.textContent = "Preset ZIP ready.";
    analyticsEvent("download_pack", {
      generation_mode: "pro",
      preset_count: variants.length,
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("export");
    elements.status.textContent = error.message || "Could not build the 32-pack ZIP.";
  }
}

function updateSourceStatus() {
  if (!state.sourcePreset) {
    elements.status.textContent = "Pro is active. Load a preset to begin.";
    return;
  }
  const { name } = state.sourcePreset.summary;
  elements.status.textContent = state.suiteUnlocked
    ? `Loaded ${name}. Generate your 32-variant Pro pack.`
    : `Loaded ${name}. Enter your Gumroad license key to unlock generation.`;
}

function renderVariants() {
  renderResults({
    batch: proBatch,
    items: state.generatedVariants, synth: synthTargetDetails(state.sourceFormat),
    source: state.sourcePreset, readPigmentsParameter,
    focus: summarizeVariantFocus, download: downloadVariant,
    report: (card, variant) => diagnostics.bindResult(card, variant),
  });
}

async function loadPreset(file, entryIndex) {
  if (!file || state.loadingSource || state.isGenerating || proBatch.opening) return;

  const lowerName = file.name.toLowerCase();
  const isVital = lowerName.endsWith(".vital");
  const isSerum = lowerName.endsWith(".serumpreset");
  const isPigments = lowerName.endsWith(".pgtx");
  const isSurge = lowerName.endsWith(".fxp");
  if (!isVital && !isSerum && !isPigments && !isSurge) {
    setUploadMessage("Unsupported file type. Choose a .vital, .SerumPreset, .pgtx, or Surge XT .fxp file.");
    updateSourceUi();
    renderVariants();
    return;
  }

  state.loadingSource = true;
  syncBatchAvailability();
  try {
    const format = isSurge ? "surge-xt" : isPigments ? "pigments" : isSerum ? "serum2" : "vital";
    if (isSurge && file.size > MAX_SURGE_FILE_BYTES) throw new Error("Choose a Surge XT patch of 16 MB or less.");
    const bytes = await file.arrayBuffer();
    const identity = await batchSourceIdentity(bytes, "preset");
    if (!proBatch.verifySource(identity, format)) return;
    let sourcePreset;
    let summary;
    if (isSurge) {
      sourcePreset = parseSurgePatch(bytes, file.name, { filterMotion: true });
      summary = sourcePreset.summary;
    } else if (isPigments) {
      sourcePreset = await parsePigmentsBank(bytes, file.name, proBatch.pendingEntry ?? entryIndex ?? chooseEntry);
      if (!sourcePreset) { elements.status.textContent = "Bank selection cancelled."; return; }
      if (identity && sourcePreset.entryIndex) identity.entryIndex = sourcePreset.entryIndex;
      summary = sourcePreset.summary;
    } else if (isSerum) {
      const document = await parseSerum2Preset(bytes);
      summary = summarizeSerum2Preset(document);
      sourcePreset = { ...document, summary, fileName: file.name, format: "serum2" };
    } else {
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!data || typeof data !== "object" || typeof data.settings !== "object" || Array.isArray(data.settings)) {
        throw new Error("Vital preset is missing a valid settings object.");
      }
      summary = summarizeVitalPreset(data);
      sourcePreset = { data, summary, fileName: file.name, format: "vital" };
    }
    if (!summary.scalarKeys.length && !isPigments && !isSerum) {
      throw new Error("No safe parameters were found in this preset.");
    }

    if (!proBatch.confirmReplace()) return;
    diagnostics.clear();
    if (identity) sourcePreset.variationSourceKey = identity.sha256;
    state.sourcePreset = sourcePreset;
    state.sourceIdentity = identity;
    state.sourceFile = file;
    state.sourceFormat = format;
    state.generatedVariants = [];
    state.lastGenerationMode = "pro";
    setUploadMessage("");
    updateSourceUi();
    renderVariants();
    analyticsEvent("source_loaded", {
      source_type: isSurge ? "surge_xt_patch" : isPigments ? "pigments_bank" : isSerum ? "serum2_preset" : "vital_preset",
      source_wavetables_bucket: countBucket(summary.wavetableCount),
      source_modulations_bucket: countBucket(summary.modulationCount),
      safe_parameter_bucket: countBucket(summary.scalarKeys.length),
      macro_count: summary.macroCount,
    });
    updateSourceStatus();
    proBatch.sourceLoaded();
  } catch (error) {
    diagnostics.recordError("source-import");
    setUploadMessage(error.message || "Unsupported or unreadable preset file.");
  } finally {
    state.loadingSource = false;
    elements.fileInput.value = "";
    syncBatchAvailability();
  }
}

function setGenerationLoadingState(isLoading) {
  state.isGenerating = isLoading;
  proBatch.sync();
  if (elements.generatePack) {
    elements.generatePack.disabled = isLoading || !state.sourcePreset || !state.suiteUnlocked || state.loadingSource || proBatch.awaitingSource;
    elements.generatePack.classList.toggle("is-loading", isLoading);
  }
  if (elements.downloadPack) {
    elements.downloadPack.disabled = isLoading || state.lastGenerationMode !== "pro" || state.generatedVariants.length !== PRO_PACK_COUNT;
  }
}

async function handleGenerate() {
  if (!state.sourcePreset || state.isGenerating || !state.suiteUnlocked || state.loadingSource ||
      proBatch.awaitingSource || proBatch.opening) {
    return;
  }
  const variationOptions = variationControls.read();
  if (Object.values(variationOptions.locks).every(Boolean)) {
    elements.status.textContent = "Unlock at least one component before generating.";
    return;
  }
  if (!variationControls.refresh()) {
    elements.status.textContent = "Choose an available sound direction before generating.";
    return;
  }
  if (!proBatch.confirmReplace()) return;

  setGenerationLoadingState(true);
  elements.status.textContent = "Preparing the source preset...";

  try {
    await new Promise((resolve) => window.setTimeout(resolve, 520));
    generateBatch(createGenerationSeed(), variationOptions);
    analyticsEvent("generate_pro", {
      preset_count: state.generatedVariants.length,
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("generation");
    state.generatedVariants = [];
    renderVariants();
    elements.status.textContent = error.message || "Could not generate this pack.";
  } finally {
    setGenerationLoadingState(false);
  }
}

function generateBatch(seed, variationOptions, restored) {
  state.generatedVariants = generateVariants(variationOptions, seed, restored?.settingsVersion !== 1, restored?.settingsVersion ?? 10, restored?.presetName);
  if (restored ? restored.single : Number(elements.amountRange.value) === 0) state.generatedVariants.length = 1;
  diagnostics.capture(state.generatedVariants, { synth: state.sourceFormat, seed, controls: buildStrategyWeights(), variationOptions }, { sourceFile: state.sourceFile, buildPreset: buildVariantBlob });
  state.lastGenerationMode = "pro";
  proBatch.capture(seed, variationOptions, restored);
  renderVariants();
  elements.status.textContent = state.generatedVariants.length === 1 ? "One baseline. Raise intensity to create variations." : "32 Pro variants ready. Shortlist your favorites or download the full ZIP.";
}

function syncBatchAvailability() {
  setGenerationLoadingState(state.isGenerating);
}

function bindDropZone() {
  const zone = elements.presetDropZone;
  const prevent = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  ["dragenter", "dragover"].forEach((eventName) => {
    zone.addEventListener(eventName, (event) => {
      prevent(event);
      zone.classList.add("is-drop-active");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    zone.addEventListener(eventName, (event) => {
      prevent(event);
      zone.classList.remove("is-drop-active");
    });
  });

  zone.addEventListener("drop", (event) => {
    const [file] = event.dataTransfer?.files || [];
    if (file) {
      loadPreset(file);
    }
  });
}

function renderPaidFeatureState() {
  proBatch.sync();
  elements.paidFeaturePanel.classList.toggle("is-unlocked", state.suiteUnlocked);
  elements.paidFeatureActions.hidden = state.suiteUnlocked;
  elements.paidFeatureUnlock.hidden = state.suiteUnlocked;
  elements.paidFeaturePreview.hidden = !state.suiteUnlocked;
  if (elements.generatePack) {
    elements.generatePack.disabled = !state.suiteUnlocked || !state.sourcePreset || state.isGenerating;
  }
  if (elements.downloadPack) {
    elements.downloadPack.disabled = state.isGenerating || state.lastGenerationMode !== "pro" || state.generatedVariants.length !== PRO_PACK_COUNT;
  }
}

function setAnalysisVisible(visible) {
  elements.analysisContent.hidden = !visible;
  elements.analysisToggle.setAttribute("aria-expanded", String(visible));
  elements.analysisToggle.textContent = visible ? "Hide analysis" : "Show analysis";
  elements.analysisShell.classList.toggle("is-open", visible);
}

async function handlePaidFeatureUnlock() {
  const key = elements.paidFeatureKey.value.trim();
  if (!key) {
    elements.paidFeatureUnlockNote.textContent = "Enter your Gumroad license key to unlock this browser.";
    analyticsEvent("unlock_attempt", { result: "empty" });
    return;
  }
  elements.paidFeatureUnlockButton.disabled = true;
  elements.paidFeatureUnlockNote.textContent = "Checking Gumroad license key...";
  const result = await verifyLicenseToken(key);
  elements.paidFeatureUnlockButton.disabled = false;
  if (!result.valid) {
    elements.paidFeatureUnlockNote.textContent = licenseVerificationMessage(result);
    analyticsEvent("unlock_attempt", { result: result.reason === "network" ? "network" : "invalid" });
    return;
  }

  state.suiteUnlocked = true;
  state.license = result.payload;
  saveLicenseToken(key);
  elements.paidFeatureKey.value = "";
  renderPaidFeatureState();
  elements.status.textContent = state.sourcePreset
    ? `Preset Mutator Pro is active for ${licenseOwnerLabel(result.payload)}. Generate 32 Pro variants when ready.`
    : `Preset Mutator Pro is active for ${licenseOwnerLabel(result.payload)}.`;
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
      state.suiteUnlocked = true;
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

elements.fileInput.addEventListener("change", (event) => {
  const [file] = event.target.files || [];
  if (file) {
    loadPreset(file);
  }
});

elements.amountRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.brightnessRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.motionRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.attackRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.widthRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.dirtRange.addEventListener("input", () => {
  updateControlLabels();
  renderStrategyMetrics();
});
elements.generatePack?.addEventListener("click", handleGenerate);
elements.downloadPack?.addEventListener("click", downloadVariantPack);
elements.analysisToggle?.addEventListener("click", () => {
  setAnalysisVisible(elements.analysisContent.hidden);
});
elements.paidFeatureUnlockButton?.addEventListener("click", () => {
  handlePaidFeatureUnlock();
});
elements.paidFeatureActions?.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) {
    return;
  }
  analyticsEvent("pro_compare_click");
});

const mutationKnob = new PresetMutatorKnob(elements.mutationKnob, {
  value: Number(elements.amountRange.value),
  min: 0,
  max: 100,
  onChange(value) {
    elements.amountRange.value = String(value);
    variationControls.refresh();
    updateControlLabels();
    renderStrategyMetrics();
  },
});

const proBatch = mountProBatch({
  buildNative: buildVariantBlob,
  mode: "mutate",
  fields: {
    preservePitch: elements.preservePitch,
    amount: elements.amountRange, brightness: elements.brightnessRange, motion: elements.motionRange,
    attack: elements.attackRange, width: elements.widthRange, dirt: elements.dirtRange,
  },
  sourceInput: elements.fileInput,
  getSource: () => state.sourceIdentity,
  canUse: () => state.suiteUnlocked,
  isBusy: () => state.isGenerating || state.loadingSource,
  getResults: () => state.generatedVariants,
  getSynth: () => state.sourceFormat,
  onPendingChange: syncBatchAvailability,
  apply(settings) {
    variationControls.write(settings);
    mutationKnob.update(settings.controls.amount, { immediate: true });
    updateControlLabels();
    renderStrategyMetrics();
    generateBatch(settings.seed, settings, settings);
    syncBatchAvailability();
  },
  exportSelected: downloadVariantPack,
});

variationControls.setAvailability(unavailableDirections);
elements.preservePitch.addEventListener("change", variationControls.refresh);
updateControlLabels();
updateSourceUi();
renderVariants();
bindDropZone();
renderPaidFeatureState();
void restoreLicense().then(() => {
  renderPaidFeatureState();
  if (state.suiteUnlocked) updateSourceStatus();
});

mountWorkspace({ knob: mutationKnob, settings: proBatch, variationControls });

mountPro({
  mode: ANALYTICS_MODE, fields: proBatch.fields, analyticsEvent, forget: clearLicenseToken,
  async apply(project) {
    mutationKnob.update(project.controls.amount, { immediate: true });
    await loadPreset(project.source, project.entryIndex);
    if (state.sourceFile !== project.source) throw new Error("Could not load the preset.");
    updateControlLabels();
    renderStrategyMetrics();
  },
});
