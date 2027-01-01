import { soundRecipe, unavailableGenerated } from "../engine/sound-direction.js";
import { mountPro } from "../upgrade.js";
import { mountWaveform, analysisBuffer } from "/preset-waveform.js";
import { mountWorkspace, renderResults } from "/preset-workspace.js";
import { generatedParameters, targetPack, targetPreset } from "../../../preset-engine/generated.js";
import { buildSurgeAudioPack, surgeAudioProfile, surgeScratchReadings } from "../../../preset-engine/surge-scratch.js";
import { writeSurgeProgram } from "../../../preset-engine/surge-format.js";
import { mountProBatch, batchSourceIdentity } from "../pro-batch.js";
import { analyzeAudio, measurePassage, decodeSource } from "../engine/audio-analysis.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { PresetMutatorKnob } from "../preset-mutator-knob.js";
import { mountProVariationControls } from "../pro-variation-controls.js";
import { addPresetToZip, applySynthTheme, createGenerationSeed, createRng, ensureJsZip, familyLabel, formatHz, hashString, sanitizeFileName, synthTargetDetails, escapeHtml } from "../engine/common.js";
import { AUDIO_PRO_PACK_COUNT, buildAudioProfile as createAudioProfile, buildAudioProPack } from "../engine/audio-engine.js";
import { directionScale } from "../engine/variation-controls.js";
import { createVitalPresetBlob, SEED_BY_FAMILY } from "../engine/vital-export.js";
import { createSerum2PresetBlob } from "../engine/serum2-export.js";
import { createPigmentsPresetBlob } from "../engine/pigments-export.js";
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
  audioContext: null,
  originalBuffer: null,
  diagnosticSourceFile: null,
  sourceIdentity: null,
  loadingSource: false,
  analysis: null,
  profile: null,
  presets: [],
  generatedSynth: null,
  isGenerating: false,
  proPreviewUnlocked: false,
  license: null,
  sourceName: "",
  seedCache: new Map(),
  lastGenerationMode: "pro",
};

window.mutatorSuite?.confirmBeforeLeaving(() => (state.originalBuffer || state.isGenerating)
  ? "Leaving clears the loaded source and any results. Download any presets you want to keep."
  : "");

const elements = {
  synthSelect: document.querySelector("#synth-select"),
  heroTitle: document.querySelector("#hero-title"),
  heroLede: document.querySelector("#hero-lede"),
  exportFormatProof: document.querySelector("#export-format-proof"),
  resultsFormatNote: document.querySelector("#results-format-note"),
  fileInput: document.querySelector("#file-input"),
  fileName: document.querySelector("#file-name"),
  fileDuration: document.querySelector("#file-duration"),
  fileSampleRate: document.querySelector("#file-sample-rate"),
  fileChannels: document.querySelector("#file-channels"),
  waveformPanel: document.querySelector("#waveform-drop-zone"),
  uploadMessage: document.querySelector("#upload-message"),
  status: document.querySelector("#status"),
  inputMode: document.querySelector("#input-mode"),
  mutationKnob: document.querySelector("#mutation-knob"),
  mutationAmount: document.querySelector("#mutation-amount"),
  brightnessBias: document.querySelector("#brightness-bias"),
  movementBias: document.querySelector("#movement-bias"),
  attackBias: document.querySelector("#attack-bias"),
  dirtBias: document.querySelector("#dirt-bias"),
  widthBias: document.querySelector("#width-bias"),
  brightnessBiasValue: document.querySelector("#brightness-bias-value"),
  movementBiasValue: document.querySelector("#movement-bias-value"),
  attackBiasValue: document.querySelector("#attack-bias-value"),
  dirtBiasValue: document.querySelector("#dirt-bias-value"),
  widthBiasValue: document.querySelector("#width-bias-value"),
  analysisMetrics: document.querySelector("#analysis-metrics"),
  profileMetrics: document.querySelector("#profile-metrics"),
  analysisShell: document.querySelector("#analysis-shell"),
  analysisToggle: document.querySelector("#analysis-toggle"),
  analysisContent: document.querySelector("#analysis-content"),
  presetList: document.querySelector("#preset-list"),
  presetsPanel: document.querySelector("#presets-panel"),
  paidFeaturePanel: document.querySelector("#paid-feature-panel"),
  paidFeatureActions: document.querySelector("#paid-feature-actions"),
  paidFeatureUnlock: document.querySelector("#paid-feature-unlock"),
  paidFeatureKey: document.querySelector("#paid-feature-key"),
  paidFeatureUnlockButton: document.querySelector("#paid-feature-unlock-button"),
  paidFeatureUnlockNote: document.querySelector("#paid-feature-unlock-note"),
  paidFeaturePreview: document.querySelector("#paid-feature-preview"),
  generatePack: document.querySelector("#generate-pack"),
  downloadPack: document.querySelector("#download-pack"),
  selfTestNote: document.querySelector("#self-test-note"),
};

const PRO_PACK_COUNT = AUDIO_PRO_PACK_COUNT;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SELF_TEST_ENABLED = new URLSearchParams(window.location.search).get("self_test") === "1";
const GENERATE_DELAY_MS = 16;
const SUPPORTED_AUDIO_EXTENSIONS = [".wav", ".mp3", ".aiff", ".aif", ".m4a", ".aac", ".ogg", ".flac"];
const ANALYTICS_MODE = "audio";
const diagnostics = createPresetDiagnostics({ edition: "pro", mode: "audio", getContext: () => ({ synth: elements.synthSelect.value }) });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("../service-worker.js", import.meta.url).href).catch(() => {
      // Installability should fail quietly rather than affecting the app UI.
    });
  });
}

function createAudioContext() {
  if (!state.audioContext) {
    state.audioContext = new AudioContext();
  }
  return state.audioContext;
}

function formatPercent(value) {
  return `${Math.round(value * 100)}%`;
}

function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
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

function durationBucket(seconds) {
  if (seconds <= 2) {
    return "short";
  }
  if (seconds <= 8) {
    return "medium";
  }
  return "long";
}

function sizeBucket(bytes) {
  if (bytes < 1024 * 1024) {
    return "under_1mb";
  }
  if (bytes < 5 * 1024 * 1024) {
    return "1mb_to_5mb";
  }
  return "5mb_to_10mb";
}

function currentAnalyticsSelection() {
  return {
    synth_target: elements.synthSelect.value,
    input_mode: elements.inputMode?.value || "auto",
    mutation_amount: Number(elements.mutationAmount.value),
    mutation_bucket: mutationBucket(elements.mutationAmount.value),
    brightness_bucket: signedBucket(elements.brightnessBias.value, "darker", "brighter"),
    movement_bucket: signedBucket(elements.movementBias.value, "steadier", "more_motion"),
    attack_bucket: signedBucket(elements.attackBias.value, "softer", "harder"),
    dirt_bucket: signedBucket(elements.dirtBias.value, "cleaner", "dirtier"),
    width_bucket: signedBucket(elements.widthBias.value, "narrower", "wider"),
  };
}

function showUploadMessage(message) {
  elements.uploadMessage.textContent = message;
  elements.uploadMessage.hidden = !message;
}

function createSyntheticBuffer() {
  const context = createAudioContext();
  const sampleRate = 44100;
  const durationSeconds = 2.4;
  const frameCount = Math.floor(sampleRate * durationSeconds);
  const buffer = context.createBuffer(1, frameCount, sampleRate);
  const channel = buffer.getChannelData(0);

  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.exp(-t * 1.9);
    const body = Math.sin(2 * Math.PI * 220 * t) * 0.55;
    const air = Math.sin(2 * Math.PI * 660 * t) * 0.18;
    const movement = Math.sin(2 * Math.PI * 0.6 * t) * 0.12;
    channel[i] = (body + air + movement) * envelope;
  }

  return buffer;
}

function updateControlLabels() {
  elements.brightnessBiasValue.textContent = `${elements.brightnessBias.value}%`;
  elements.movementBiasValue.textContent = `${elements.movementBias.value}%`;
  elements.attackBiasValue.textContent = `${elements.attackBias.value}%`;
  elements.dirtBiasValue.textContent = `${elements.dirtBias.value}%`;
  elements.widthBiasValue.textContent = `${elements.widthBias.value}%`;
}

const waveform = mountWaveform({
  createAudioContext, updateStatus,
  onValidityChange: () => setReady(Boolean(state.originalBuffer)),
});

function setReady(enabled) {
  proBatch.sync();
  waveform.setBusy(state.isGenerating || state.loadingSource || proBatch.awaitingSource);
  if (elements.generatePack) {
    elements.generatePack.disabled = !enabled || waveform.invalid || state.isGenerating || !state.proPreviewUnlocked || state.loadingSource || proBatch.awaitingSource;
  }
  if (elements.downloadPack) {
    elements.downloadPack.disabled = state.isGenerating || state.lastGenerationMode !== "pro" || state.presets.length !== PRO_PACK_COUNT;
  }
}

function setGenerateLoadingState(isLoading) {
  state.isGenerating = isLoading;
  setReady(Boolean(state.originalBuffer));
}

function buildProfile(analysis) {
  const profile = createAudioProfile(analysis, {
    inputMode: elements.inputMode.value,
    brightnessBias: elements.brightnessBias.value,
    movementBias: elements.movementBias.value,
    attackBias: elements.attackBias.value,
    dirtBias: elements.dirtBias.value,
    widthBias: elements.widthBias.value,
    mutationAmount: elements.mutationAmount.value,
  });
  return elements.synthSelect.value === "surge-xt" ? surgeAudioProfile(profile, analysis) : profile;
}

function buildProPack(profile, variationOptions, seed, restored) {
  const synth = elements.synthSelect.value;
  const context = { synth, seed, profile, analysis: state.analysis, variationOptions };
  diagnostics.beginGeneration(context, { sourceFile: state.diagnosticSourceFile });
  const presets = synth === "surge-xt" ? buildSurgeAudioPack(profile, seed, {
    count: PRO_PACK_COUNT, rngFor: key => createRng(hashString(key)), nameFile: sanitizeFileName,
    soundRecipe: index => soundRecipe(variationOptions.sound, index),
    scale: directionScale(variationOptions), locks: variationOptions.locks,
    settingsVersion: variationOptions.settingsVersion,
  }) : targetPack(buildAudioProPack, profile, seed, variationOptions);
  if (restored ? restored.single : Number(elements.mutationAmount.value) === 0) presets.length = 1;
  diagnostics.capture(presets, context, { sourceFile: state.diagnosticSourceFile, buildPreset: buildPresetBlob });
  return presets;
}

function seedUrlForPreset(preset) {
  const seedName = preset.templateFile || SEED_BY_FAMILY[preset.familyKey] || SEED_BY_FAMILY.texture;
  const directory = preset.templateFile ? "velvet-ruins" : "raw";
  return new URL(`../assets/seeds/vital/${directory}/${encodeURIComponent(seedName)}`, import.meta.url);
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
  const response = await fetch(new URL("../assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset", import.meta.url));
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
  const response = await fetch(new URL("../assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset", import.meta.url));
  if (!response.ok) {
    throw new Error("Could not load the Pigments seed preset.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  state.seedCache.set(cacheKey, bytes);
  return bytes.slice();
}

function displayedSynth() {
  const target = elements.synthSelect.value;
  const generated = state.presets.length && state.generatedSynth;
  return generated && (generated === "surge-xt" || target === "surge-xt") ? generated : target;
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

function renderMetricGrid(target, items) {
  target.innerHTML = "";
  for (const [label, value] of items) {
    const node = document.createElement("div");
    node.className = "metric";
    node.innerHTML = `
      <span class="metric-label">${escapeHtml(label)}</span>
      <strong class="metric-value">${escapeHtml(value)}</strong>
    `;
    target.appendChild(node);
  }
}

function renderPresets(presets) {
  const synth = displayedSynth();
  const target = synthTargetDetails(synth);
  elements.resultsFormatNote.textContent = synth === "surge-xt"
    ? "Export native .fxp patches shaped by the audio analysis."
    : `Download ${target.extension} presets built locally from the analyzed direction.`;
  renderResults({
    batch: proBatch,
    items: presets, display: preset => targetPreset(preset, synth), synth: target,
    parameters: preset => preset.synth === "surge-xt" ? surgeScratchReadings(preset)
      : preset.accurate ? generatedParameters(targetPreset(preset, synth), synth) : preset.parameters,
    download: downloadPreset,
    report: (card, preset) => diagnostics.bindResult(card, preset, { synth }),
  });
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
      detected_family: preset.familyKey,
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("export");
    updateStatus(error.message || "Could not download preset.");
  }
}

async function downloadPresetPack(selected) {
  if (state.presets.length !== PRO_PACK_COUNT || state.lastGenerationMode !== "pro") {
    return;
  }

  const presets = Array.isArray(selected) ? selected : state.presets;
  const synth = displayedSynth();
  const label = presets.length === PRO_PACK_COUNT ? "32-pack" : "shortlist";
  try {
    updateStatus(`Preparing the ${label} ZIP…`);
    const JSZip = await ensureJsZip();
    const zip = new JSZip();
    const folderName = sanitizeFileName(state.sourceName || "preset-mutator-pack");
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
      detected_family: state.profile?.family || "unknown",
      ...currentAnalyticsSelection(),
    });
  } catch (error) {
    diagnostics.recordError("export");
    updateStatus(error.message || "Could not build the 32-pack ZIP.");
  }
}

async function handleFileChange(event) {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  await loadAudioFile(file);
}

async function loadAudioFile(file) {
  if (!file || state.loadingSource || state.isGenerating || proBatch.opening) return;
  state.loadingSource = true;
  setReady(Boolean(state.originalBuffer));

  try {
    const lowerName = file.name.toLowerCase();
    const isAudioFile =
      file.type.startsWith("audio/") ||
      SUPPORTED_AUDIO_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
    if (!isAudioFile) {
      const message = "Unsupported file type. Please use a supported audio file under 10 MB.";
      showUploadMessage(message);
      updateStatus(message);
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      const message = `File too large. Please use an audio file smaller than ${formatFileSize(MAX_UPLOAD_BYTES)}.`;
      showUploadMessage(message);
      updateStatus(message);
      return;
    }

    showUploadMessage("");
    updateStatus("Decoding audio locally...");
    const arrayBuffer = await file.arrayBuffer();
    const identity = await batchSourceIdentity(arrayBuffer, "audio");
    if (!proBatch.verifySource(identity)) return;
    const decoded = await decodeSource(arrayBuffer);
    if (!proBatch.confirmReplace()) {
      updateStatus("Source replacement cancelled.");
      return;
    }
    state.originalBuffer = decoded;
    state.sourceIdentity = identity;
    state.diagnosticSourceFile = file;
    diagnostics.clear();
    state.analysis = null;
    state.profile = null;
    state.presets = [];
    state.lastGenerationMode = "pro";
    state.sourceName = file.name.replace(/\.[^.]+$/, "");

    elements.fileName.textContent = file.name;
    elements.fileDuration.textContent = `${state.originalBuffer.duration.toFixed(1)}s`;
    elements.fileSampleRate.textContent = `${state.originalBuffer.sampleRate} Hz`;
    elements.fileChannels.textContent = String(state.originalBuffer.numberOfChannels);

    waveform.load(state.originalBuffer);
    renderMetricGrid(elements.analysisMetrics, []);
    renderMetricGrid(elements.profileMetrics, []);
    elements.analysisShell.hidden = false;
    setAnalysisVisible(false);
    renderPresets([]);
    setReady(true);

    updateStatus(state.proPreviewUnlocked ? "Source ready. Generate your 32-variant Pro pack." : "Source ready. Enter your Gumroad license key to unlock generation.");
    analyticsEvent("source_loaded", {
      source_type: "audio",
      duration_bucket: durationBucket(state.originalBuffer.duration),
      file_size_bucket: sizeBucket(file.size),
      channels: state.originalBuffer.numberOfChannels,
      sample_rate_bucket: state.originalBuffer.sampleRate >= 48000 ? "48k_or_higher" : "under_48k",
    });
    proBatch.sourceLoaded();
  } catch (error) {
    diagnostics.recordError("source-import");
    const message = "Unsupported or unreadable audio file. Please use a supported audio file under 10 MB.";
    showUploadMessage(message);
    updateStatus(message);
  } finally {
    state.loadingSource = false;
    elements.fileInput.value = "";
    setReady(Boolean(state.originalBuffer));
  }
}

function setDropZoneActive(active) {
  elements.waveformPanel.classList.toggle("is-drop-active", active);
}

function handleDropZoneDrag(event) {
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "copy";
  }
  setDropZoneActive(true);
}

function handleDropZoneLeave(event) {
  if (!elements.waveformPanel.contains(event.relatedTarget)) {
    setDropZoneActive(false);
  }
}

async function handleDropZoneDrop(event) {
  event.preventDefault();
  setDropZoneActive(false);
  const [file] = event.dataTransfer?.files || [];
  if (!file) {
    return;
  }
  elements.fileInput.value = "";
  await loadAudioFile(file);
}

function loadSyntheticSource() {
  state.originalBuffer = createSyntheticBuffer();
  state.diagnosticSourceFile = null;
  state.sourceIdentity = null;
  diagnostics.clear();
  state.analysis = null;
  state.profile = null;
  state.presets = [];
  state.lastGenerationMode = "pro";
  state.sourceName = "self-test-source";

  elements.fileName.textContent = "self-test-source.wav";
  elements.fileDuration.textContent = `${state.originalBuffer.duration.toFixed(1)}s`;
  elements.fileSampleRate.textContent = `${state.originalBuffer.sampleRate} Hz`;
  elements.fileChannels.textContent = String(state.originalBuffer.numberOfChannels);
  elements.selfTestNote.hidden = false;

  waveform.load(state.originalBuffer);
  renderMetricGrid(elements.analysisMetrics, []);
  renderMetricGrid(elements.profileMetrics, []);
  elements.analysisShell.hidden = false;
  setAnalysisVisible(false);
  renderPresets([]);
  setReady(true);
  updateStatus("Self-test source ready. Enter your Gumroad license key to unlock generation.");
}

function generatePresetPack(variationOptions, seed = createGenerationSeed(), restored) {
  if (!state.originalBuffer || !state.proPreviewUnlocked) {
    return;
  }

  showUploadMessage("");
  updateStatus("Shaping sounds…");
  const passage = waveform.getPassage();
  const snapshot = measurePassage(state.originalBuffer, passage, analysisBuffer, restored);
  state.analysis = snapshot?.features ?? analyzeAudio(analysisBuffer(state.originalBuffer, passage), 1);
  state.profile = buildProfile(state.analysis);
  state.lastGenerationMode = "pro";
  state.presets = buildProPack(state.profile, { ...variationOptions, accurate: restored?.settingsVersion !== 1, nativeRecipe: !restored || restored.settingsVersion >= 4, settingsVersion: restored?.settingsVersion ?? 10 }, seed, restored);
  state.generatedSynth = elements.synthSelect.value;
  proBatch.capture(seed, variationOptions, restored, snapshot);

  renderMetricGrid(elements.analysisMetrics, [
    ["Pitch Center", state.analysis.pitchHz ? `${Math.round(state.analysis.pitchHz)} Hz` : "Unclear"],
    ["Spectral Centroid", formatHz(state.analysis.centroidHz)],
    ["RMS", state.analysis.rms.toFixed(3)],
    ["Peak", state.analysis.peak.toFixed(3)],
    ["Zero Cross Rate", state.analysis.zeroCrossRate.toFixed(3)],
    snapshot ? ["Attack rise", Math.round(state.analysis.onsetRatio * 2400) + " ms"]
      : ["Onset Position", formatPercent(state.analysis.onsetRatio)],
    ["Sustain Ratio", formatPercent(state.analysis.sustainRatio)],
    ["Stereo Width", formatPercent(state.analysis.stereoWidth)],
  ]);

  renderMetricGrid(elements.profileMetrics, [
    ["Detected Family", familyLabel(state.profile.family)],
    ["Mutation", formatPercent(state.profile.mutationAmount)],
    ["Brightness", formatPercent(state.profile.brightness)],
    ["Body", formatPercent(state.profile.body)],
    ["Attack", formatPercent(state.profile.attack)],
    ["Sustain", formatPercent(state.profile.sustain)],
    ["Movement", formatPercent(state.profile.movement)],
    ["Noise", formatPercent(state.profile.noise)],
    ["Width", formatPercent(state.profile.width)],
  ]);

  renderPresets(state.presets);
  updateStatus(state.presets.length === 1 ? "One baseline. Raise intensity to create variations." : "32 Pro variants ready.");
  analyticsEvent("generate_pro", {
    preset_count: state.presets.length,
    detected_family: state.profile.family,
    duration_bucket: durationBucket(state.originalBuffer.duration),
    ...currentAnalyticsSelection(),
  });
  setReady(Boolean(state.originalBuffer));
}

async function handleGeneratePresetPack() {
  if (!state.originalBuffer || waveform.invalid || state.isGenerating || !state.proPreviewUnlocked || state.loadingSource ||
      proBatch.awaitingSource || proBatch.opening) {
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
  setGenerateLoadingState(true);
  updateStatus("Analyzing audio...");

  await new Promise((resolve) => {
    window.setTimeout(resolve, GENERATE_DELAY_MS);
  });

  try {
    generatePresetPack(variationOptions);
  } catch (error) {
    diagnostics.recordError("generation");
    showUploadMessage(error.message || "Could not analyze this sound.");
    updateStatus(error.message || "Could not analyze this sound.");
  } finally {
    setGenerateLoadingState(false);
  }
}

function renderPaidFeatureState() {
  const unlocked = state.proPreviewUnlocked;
  elements.paidFeaturePanel.classList.toggle("is-unlocked", unlocked);
  elements.paidFeatureActions.hidden = unlocked;
  elements.paidFeatureUnlock.hidden = unlocked;
  elements.paidFeaturePreview.hidden = !unlocked;
  updateStatus(
    unlocked
      ? state.originalBuffer
        ? "Pro is active. Source ready for 32-variant generation."
        : "Pro is active. Load a short audio file to begin."
      : state.originalBuffer
        ? "Source ready. Activate Pro to generate 32 variants."
        : "Load a short audio file, activate Pro, then generate 32 variants.",
  );
}

function setAnalysisVisible(visible) {
  elements.analysisContent.hidden = !visible;
  elements.analysisToggle.setAttribute("aria-expanded", String(visible));
  elements.analysisToggle.textContent = visible ? "Hide analysis" : "Show analysis";
  elements.analysisShell.classList.toggle("is-open", visible);
}

function toggleAnalysisVisibility() {
  setAnalysisVisible(elements.analysisContent.hidden);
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

  state.proPreviewUnlocked = true;
  state.license = result.payload;
  saveLicenseToken(key);
  elements.paidFeatureKey.value = "";
  renderPaidFeatureState();
  renderPresets(state.presets);
  updateStatus(`Preset Mutator Pro is active for ${licenseOwnerLabel(result.payload)}.`);
  setReady(Boolean(state.originalBuffer));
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
      state.proPreviewUnlocked = true;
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

elements.fileInput.addEventListener("change", handleFileChange);
elements.synthSelect.addEventListener("change", syncSynthTargetUi);
function syncSynthTargetUi() {
  const synth = synthTargetDetails(elements.synthSelect.value);
  applySynthTheme(elements.synthSelect.value);
  elements.heroTitle.textContent = `Turn audio into ${synth.name} preset variants`;
  elements.heroLede.textContent = `Load one short source sound, shape the mapping, and export playable ${synth.name} variants.`;
  elements.exportFormatProof.textContent = `${synth.name} ${synth.extension} files`;
  renderPresets(state.presets);
}
elements.waveformPanel.addEventListener("dragenter", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragover", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragleave", handleDropZoneLeave);
elements.waveformPanel.addEventListener("drop", handleDropZoneDrop);
elements.analysisToggle.addEventListener("click", toggleAnalysisVisibility);
elements.paidFeatureUnlockButton.addEventListener("click", () => {
  handlePaidFeatureUnlock();
});
  elements.generatePack?.addEventListener("click", handleGeneratePresetPack);
  elements.downloadPack?.addEventListener("click", downloadPresetPack);
elements.paidFeatureActions?.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) {
    return;
  }
  analyticsEvent("pro_compare_click");
});

const mutationKnob = new PresetMutatorKnob(elements.mutationKnob, {
  value: Number(elements.mutationAmount.value),
  min: 0,
  max: 100,
  onChange(value) {
    elements.mutationAmount.value = String(value);
    variationControls.refresh();
    updateControlLabels();
  },
});

for (const control of [
  elements.brightnessBias,
  elements.movementBias,
  elements.attackBias,
  elements.dirtBias,
  elements.widthBias,
]) {
  control.addEventListener("input", updateControlLabels);
}

const proBatch = mountProBatch({
  buildNative: buildPresetBlob,
  mode: "audio",
  fields: {
    inputMode: elements.inputMode, amount: elements.mutationAmount, brightness: elements.brightnessBias,
    motion: elements.movementBias, attack: elements.attackBias, width: elements.widthBias, dirt: elements.dirtBias,
  },
  sourceInput: elements.fileInput,
  getSource: () => state.sourceIdentity,
  getPassage: waveform.getPassage,
  hasExample: () => Boolean(state.originalBuffer && !state.diagnosticSourceFile),
  canUse: () => state.proPreviewUnlocked,
  isBusy: () => state.isGenerating || state.loadingSource,
  getResults: () => state.presets,
  getSynth: displayedSynth,
  onPendingChange: () => setReady(Boolean(state.originalBuffer)),
  apply(settings) {
    if (settings.example && (!state.originalBuffer || state.diagnosticSourceFile)) loadSyntheticSource();
    waveform.setPassage(settings.passage);
    elements.synthSelect.value = settings.synth;
    variationControls.write(settings);
    mutationKnob.update(settings.controls.amount, { immediate: true });
    updateControlLabels();
    syncSynthTargetUi();
    generatePresetPack(settings, settings.seed, settings);
  },
  exportSelected: downloadPresetPack,
});

updateControlLabels();
applySynthTheme(elements.synthSelect.value);
renderPaidFeatureState();
renderPresets([]);
setAnalysisVisible(false);
setReady(false);
if (SELF_TEST_ENABLED) {
  loadSyntheticSource();
}
void restoreLicense().then(() => {
  renderPaidFeatureState();
  setReady(Boolean(state.originalBuffer));
});

variationControls.setAvailability(options => Number(elements.mutationAmount.value)
  ? unavailableGenerated(options, elements.synthSelect.value, elements.inputMode.value) : new Set());
elements.synthSelect.addEventListener("change", variationControls.refresh);
elements.inputMode.addEventListener("change", variationControls.refresh);
mountWorkspace({ knob: mutationKnob, settings: proBatch, variationControls, setPassage: waveform.setPassage,
  synthSelect: elements.synthSelect, displayedSynth });

mountPro({
  mode: ANALYTICS_MODE, fields: proBatch.fields, analyticsEvent, forget: clearLicenseToken,
  async apply(project) {
    mutationKnob.update(project.controls.amount, { immediate: true });
    if (project.example) loadSyntheticSource();
    else {
      await loadAudioFile(project.source);
      if (state.diagnosticSourceFile !== project.source) throw new Error("Could not load the audio.");
    }
    waveform.setPassage(project.passage);
    elements.synthSelect.value = project.synth;
    updateControlLabels();
    syncSynthTargetUi();
  },
});
