import { mountFree } from "../upgrade.js";
import { mountWaveform, analysisBuffer } from "/preset-waveform.js";
import { mountWorkspace, renderResults } from "/preset-workspace.js";
import { generatedParameters, targetPack, targetPreset } from "../../../preset-engine/generated.js";
import { buildSurgeAudioPack, surgeAudioProfile, surgeScratchReadings } from "../../../preset-engine/surge-scratch.js";
import { writeSurgeProgram } from "../../../preset-engine/surge-format.js";
import { analyzeAudio, measurePassage, decodeSource } from "../engine/audio-analysis.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { bindPresetVariation, presetSourceIdentity } from "../variation-settings.js?v=2";
import { PresetMutatorKnob } from "../preset-mutator-knob.js";
import { applySynthTheme, createRng, familyLabel, formatHz, hashString, slugifyFilename, synthTargetDetails, escapeHtml } from "../engine/common.js";
import { AUDIO_FREE_VARIANT_LIMIT, buildAudioFreePack, buildAudioProfile as createAudioProfile } from "../engine/audio-engine.js";
import { createVitalPresetBlob, SEED_BY_FAMILY } from "../engine/vital-export.js";
import { createSerum2PresetBlob } from "../engine/serum2-export.js";
import { createPigmentsPresetBlob } from "../engine/pigments-export.js";

const state = {
  audioContext: null,
  originalBuffer: null,
  diagnosticSourceFile: null,
  sourceIdentity: null,
  loadingSource: false,
  awaitingVariationSource: false,
  analysis: null,
  profile: null,
  presets: [],
  resultSets: [],
  activeSetIndex: -1,
  variationSeed: 0,
  isGenerating: false,
  sourceName: "",
  seedCache: new Map(),
  lastGenerationMode: "standard",
};

const elements = {
  synthSelect: document.querySelector("#synth-select"),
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
  analyzeGenerate: document.querySelector("#analyze-generate"),
  analysisMetrics: document.querySelector("#analysis-metrics"),
  profileMetrics: document.querySelector("#profile-metrics"),
  analysisShell: document.querySelector("#analysis-shell"),
  analysisToggle: document.querySelector("#analysis-toggle"),
  analysisContent: document.querySelector("#analysis-content"),
  presetList: document.querySelector("#preset-list"),
  presetsPanel: document.querySelector("#presets-panel"),
  selfTestNote: document.querySelector("#self-test-note"),
  tryExampleButton: document.querySelector("#try-example-audio"),
  resultSetToolbar: document.querySelector("#result-set-toolbar"),
  resultSetLabel: document.querySelector("#result-set-label"),
  newSetButton: document.querySelector("#new-set-button"),
  previousSetButton: document.querySelector("#previous-set-button"),
  latestSetButton: document.querySelector("#latest-set-button"),
  exportFormatProof: document.querySelector("#export-format-proof"),
  resultsFormatNote: document.querySelector("#results-format-note"),
};

window.mutatorSuite?.confirmBeforeLeaving(() => (state.originalBuffer || state.isGenerating)
  ? "Leaving clears the loaded source and any results. Download any presets you want to keep."
  : "");

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SELF_TEST_ENABLED = new URLSearchParams(window.location.search).get("self_test") === "1";
const GENERATE_DELAY_MS = 16;
const SUPPORTED_AUDIO_EXTENSIONS = [".wav", ".mp3", ".aiff", ".aif", ".m4a", ".aac", ".ogg", ".flac"];
const ANALYTICS_MODE = "audio";
const diagnostics = createPresetDiagnostics({ edition: "lite", mode: "audio", getContext: () => ({ synth: elements.synthSelect.value }) });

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
  const busy = state.isGenerating || state.loadingSource || state.awaitingVariationSource;
  waveform.setBusy(busy);
  elements.analyzeGenerate.disabled = !enabled || busy || waveform.invalid;
  elements.newSetButton.disabled = elements.analyzeGenerate.disabled;
  variationSettings.sync();
}

function setGenerateLoadingState(isLoading) {
  state.isGenerating = isLoading;
  elements.analyzeGenerate.classList.toggle("is-loading", isLoading);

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

function seedUrlForFamily(family) {
  const seedName = SEED_BY_FAMILY[family] || SEED_BY_FAMILY.texture;
  return new URL(`../assets/seeds/vital/raw/${encodeURIComponent(seedName)}`, import.meta.url);
}

function serumSeedUrl() {
  return new URL("../assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset", import.meta.url);
}

function pigmentsSeedUrl() {
  return new URL("../assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset", import.meta.url);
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

function displayedSynth() {
  const target = elements.synthSelect.value;
  const generated = state.resultSets[state.activeSetIndex]?.synth;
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
    : synth === "pigments"
      ? "Download importable .pgtx banks built from the analyzed direction and a Pigments 7 seed."
      : `Download ${target.extension} presets built from the analyzed direction and a ${target.name} seed.`;
  renderResults({
    items: presets, display: preset => targetPreset(preset, synth), synth: target,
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
  elements.resultSetLabel.textContent = `Set ${current} of ${total} for this source`;
  elements.previousSetButton.disabled = state.activeSetIndex <= 0;
  elements.latestSetButton.hidden = isLatest;
}

function clearResultSets() {
  state.resultSets = [];
  state.activeSetIndex = -1;
  state.variationSeed = 0;
  renderResultSetToolbar();
}

function storeResultSet(presets, passage, settingsVersion, analysis) {
  state.resultSets.push({ seed: state.variationSeed, presets, passage, analysis, synth: elements.synthSelect.value,
    settingsVersion, controls: variationSettings.readControls() });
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

async function handleFileChange(event) {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  await loadAudioFile(file, true);
}

async function loadAudioFile(file, resetInput = false) {
  if (!file || state.loadingSource || state.isGenerating || variationSettings.opening) {
    return;
  }

  state.loadingSource = true;
  setReady(Boolean(state.originalBuffer));
  try {
    const lowerName = file.name.toLowerCase();
    const isAudioFile =
      file.type.startsWith("audio/") ||
      SUPPORTED_AUDIO_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
    if (!isAudioFile) {
      if (resetInput) {
        elements.fileInput.value = "";
      }
      const message = "Unsupported file type. Please use a supported audio file under 10 MB.";
      showUploadMessage(message);
      updateStatus(message);
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      if (resetInput) {
        elements.fileInput.value = "";
      }
      const message = `File too large. Please use an audio file smaller than ${formatFileSize(MAX_UPLOAD_BYTES)}.`;
      showUploadMessage(message);
      updateStatus(message);
      return;
    }

    showUploadMessage("");
    updateStatus("Decoding audio locally...");
    const arrayBuffer = await file.arrayBuffer();
    const identity = await presetSourceIdentity(arrayBuffer, "audio");
    if (!variationSettings.verifySource(identity)) return;
    // Only legacy recipes need playback-rate samples. Decode lazily when
    // opening one, including when a source is already loaded.
    const decoded = await decodeSource(arrayBuffer);
    state.originalBuffer = decoded;
    state.diagnosticSourceFile = file;
    state.sourceIdentity = identity;
    diagnostics.clear();
    state.analysis = null;
    state.profile = null;
    state.presets = [];
    clearResultSets();
    state.lastGenerationMode = "standard";
    state.sourceName = file.name.replace(/\.[^.]+$/, "");

    elements.fileName.textContent = file.name;
    elements.fileDuration.textContent = `${state.originalBuffer.duration.toFixed(1)}s`;
    elements.fileSampleRate.textContent = `${state.originalBuffer.sampleRate} Hz`;
    elements.fileChannels.textContent = String(state.originalBuffer.numberOfChannels);
    elements.selfTestNote.hidden = true;

    waveform.load(state.originalBuffer);
    renderMetricGrid(elements.analysisMetrics, []);
    renderMetricGrid(elements.profileMetrics, []);
    elements.analysisShell.hidden = false;
    setAnalysisVisible(false);
    renderPresets([]);
    setReady(true);

    updateStatus("Source ready. Generate 3 variants.");
    analyticsEvent("source_loaded", {
      source_type: "audio",
      duration_bucket: durationBucket(state.originalBuffer.duration),
      file_size_bucket: sizeBucket(file.size),
      channels: state.originalBuffer.numberOfChannels,
      sample_rate_bucket: state.originalBuffer.sampleRate >= 48000 ? "48k_or_higher" : "under_48k",
    });
    await variationSettings.sourceLoaded();
  } catch (error) {
    diagnostics.recordError("source-import");
    const message = "Unsupported or unreadable audio file. Please use a supported audio file under 10 MB.";
    showUploadMessage(message);
    updateStatus(message);
  } finally {
    if (resetInput) elements.fileInput.value = "";
    state.loadingSource = false;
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
  await loadAudioFile(file, false);
}

function loadSyntheticSource() {
  if (state.loadingSource || state.isGenerating || variationSettings.opening || variationSettings.awaitingSource) return;
  setupSyntheticSource();
  generatePresets();
}

function setupSyntheticSource() {
  state.originalBuffer = createSyntheticBuffer();
  state.diagnosticSourceFile = null;
  state.sourceIdentity = null;
  diagnostics.clear();
  state.analysis = null;
  state.profile = null;
  state.presets = [];
  clearResultSets();
  state.lastGenerationMode = "standard";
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
  updateStatus("Example source ready. Generating presets...");
  analyticsEvent("example_loaded", { source_type: "synthetic_audio" });
}

function generatePresets(seed = state.variationSeed + 1, track = true, settingsVersion = 7, restored) {
  if (!state.originalBuffer) {
    return;
  }

  const synth = synthTargetDetails(elements.synthSelect.value);
  showUploadMessage("");
  updateStatus(`Shaping ${synth.name} variants...`);
  const passage = waveform.getPassage();
  const snapshot = measurePassage(state.originalBuffer, passage, analysisBuffer, restored);
  state.analysis = snapshot?.features ?? analyzeAudio(analysisBuffer(restored.legacyBuffer ?? state.originalBuffer, passage), 1);
  state.profile = buildProfile(state.analysis);
  state.lastGenerationMode = "standard";
  state.variationSeed = seed;
  diagnostics.beginGeneration({ synth: elements.synthSelect.value, seed: state.variationSeed, profile: state.profile, analysis: state.analysis }, { sourceFile: state.diagnosticSourceFile });
  // Versions 1 and 2 always used the first recipe, even for later sets.
  const presets = elements.synthSelect.value === "surge-xt"
    ? buildSurgeAudioPack(state.profile, seed, {
      settingsVersion, count: AUDIO_FREE_VARIANT_LIMIT, rngFor: key => createRng(hashString(key)), nameFile: slugifyFilename,
    })
    : targetPack(buildAudioFreePack, state.profile, settingsVersion >= 3 ? seed : 0, { accurate: settingsVersion >= 3, nativeRecipe: settingsVersion >= 4, settingsVersion });
  if (restored ? restored.single : Number(elements.mutationAmount.value) === 0) presets.length = 1;
  diagnostics.capture(presets, { synth: elements.synthSelect.value, seed: state.variationSeed, profile: state.profile, analysis: state.analysis }, { sourceFile: state.diagnosticSourceFile, buildPreset: buildPresetBlob });
  storeResultSet(presets, passage, settingsVersion, snapshot);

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

  renderPresets(presets);
  updateStatus(presets.length === 1 ? "One baseline. Raise intensity to create variations." : "3 variants ready. Download the ones that feel closest to your track.");
  if (track) analyticsEvent("generate", {
    preset_count: presets.length,
    variation_set: state.variationSeed,
    detected_family: state.profile.family,
    duration_bucket: durationBucket(state.originalBuffer.duration),
    ...currentAnalyticsSelection(),
  });
  setReady(Boolean(state.originalBuffer));
}

async function handleGeneratePresets() {
  if (!state.originalBuffer || waveform.invalid || state.isGenerating || state.loadingSource || variationSettings.opening || variationSettings.awaitingSource) {
    return;
  }

  setGenerateLoadingState(true);
  updateStatus("Analyzing audio…");

  await new Promise((resolve) => {
    window.setTimeout(resolve, GENERATE_DELAY_MS);
  });

  try {
    generatePresets();
  } catch (error) {
    diagnostics.recordError("generation");
    showUploadMessage(error.message || "Could not analyze this sound.");
    updateStatus(error.message || "Could not analyze this sound.");
  } finally {
    setGenerateLoadingState(false);
  }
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

function syncSynthTargetUi(announce = false) {
  const synth = synthTargetDetails(elements.synthSelect.value);
  applySynthTheme(elements.synthSelect.value);
  elements.exportFormatProof.textContent = `${synth.name} ${synth.extension} files`;
  renderPresets(state.presets);
  if (announce) {
    updateStatus(`${synth.name}${synth.beta ? " beta" : ""} target selected.`);
  }
}

elements.fileInput.addEventListener("change", handleFileChange);
elements.synthSelect.addEventListener("change", () => syncSynthTargetUi(true));
elements.waveformPanel.addEventListener("dragenter", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragover", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragleave", handleDropZoneLeave);
elements.waveformPanel.addEventListener("drop", handleDropZoneDrop);
elements.analyzeGenerate.addEventListener("click", handleGeneratePresets);
elements.newSetButton.addEventListener("click", handleGeneratePresets);
elements.previousSetButton.addEventListener("click", () => showResultSet(state.activeSetIndex - 1));
elements.latestSetButton.addEventListener("click", () => showResultSet(state.resultSets.length - 1));
elements.tryExampleButton.addEventListener("click", loadSyntheticSource);
elements.analysisToggle.addEventListener("click", toggleAnalysisVisibility);
document.querySelectorAll("[data-pro-upsell]").forEach((link) => {
  link.addEventListener("click", () => {
    analyticsEvent("pro_upsell_click", { source: link.dataset.proUpsell });
  });
});

const mutationKnob = new PresetMutatorKnob(elements.mutationKnob, {
  value: Number(elements.mutationAmount.value),
  min: 0,
  max: 100,
  onChange(value) {
    elements.mutationAmount.value = String(value);
    updateControlLabels();
  },
});

const variationSettings = bindPresetVariation({
  mode: "audio",
  fields: {
    inputMode: elements.inputMode, amount: elements.mutationAmount, brightness: elements.brightnessBias,
    motion: elements.movementBias, attack: elements.attackBias, width: elements.widthBias, dirt: elements.dirtBias,
  },
  getSynth: displayedSynth,
  getSet: () => state.resultSets[state.activeSetIndex],
  getSource: () => state.sourceIdentity,
  hasExample: () => Boolean(state.originalBuffer && !state.diagnosticSourceFile),
  getPassage: waveform.getPassage,
  passageInvalid: () => waveform.invalid,
  isBusy: () => state.isGenerating || state.loadingSource,
  onPendingChange(pending) {
    state.awaitingVariationSource = pending;
    setReady(Boolean(state.originalBuffer));
  },
  async prepare(variation) {
    if (variation.example || variation.analysis !== undefined || variation.seed === null) return;
    const context = createAudioContext();
    if (context.sampleRate !== state.originalBuffer.sampleRate) {
      variation.legacyBuffer = await context.decodeAudioData(await state.diagnosticSourceFile.arrayBuffer());
    }
  },
  apply(variation) {
    const { synth, seed, controls, example, passage, settingsVersion } = variation;
    if (example && (!state.originalBuffer || state.diagnosticSourceFile)) setupSyntheticSource();
    waveform.setPassage(passage);
    variationSettings.setControls(controls);
    mutationKnob.update(controls.amount, { immediate: true });
    updateControlLabels();
    elements.synthSelect.value = synth;
    state.presets = [];
    state.analysis = null;
    state.profile = null;
    clearResultSets();
    diagnostics.clear();
    renderMetricGrid(elements.analysisMetrics, []);
    renderMetricGrid(elements.profileMetrics, []);
    syncSynthTargetUi();
    if (seed !== null) generatePresets(seed, false, settingsVersion, variation);
    else updateStatus("Settings opened. Generate 3 variants when ready.");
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

updateControlLabels();
syncSynthTargetUi();
setAnalysisVisible(false);
setReady(false);
renderResultSetToolbar();
if (SELF_TEST_ENABLED) {
  loadSyntheticSource();
}

mountWorkspace({ knob: mutationKnob, settings: variationSettings, setPassage: waveform.setPassage,
  synthSelect: elements.synthSelect, displayedSynth });

mountFree({
  mode: ANALYTICS_MODE, settings: variationSettings, analyticsEvent,
  source: () => state.diagnosticSourceFile, build: buildPresetBlob,
});
