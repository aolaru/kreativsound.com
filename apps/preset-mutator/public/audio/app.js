import { mountWorkspace, renderResults } from "/preset-workspace.js";
import { generatedParameters } from "../../../preset-engine/generated.js";
import { analyzeAudio, downmix } from "../engine/audio-analysis.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { bindPresetVariation, presetSourceIdentity } from "../variation-settings.js?v=2";
import { PresetMutatorKnob } from "../preset-mutator-knob.js";
import { applySynthTheme, clamp, familyLabel, formatHz, synthTargetDetails, escapeHtml } from "../engine/common.js";
import { buildAudioFreePack, buildAudioProfile as createAudioProfile } from "../engine/audio-engine.js";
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
  currentSource: null,
  isPlaying: false,
  playbackStartedAt: 0,
  playbackOffset: 0,
  playbackAnimationFrame: 0,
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
  waveform: document.querySelector("#waveform"),
  waveformPanel: document.querySelector("#waveform-drop-zone"),
  waveformDropCta: document.querySelector("#waveform-drop-cta"),
  waveformEmptyNote: document.querySelector("#waveform-empty-note"),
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
  playToggle: document.querySelector("#play-toggle"),
  playbackTime: document.querySelector("#playback-time"),
  analyzeGenerate: document.querySelector("#analyze-generate"),
  analyzeGenerateLabel: document.querySelector("#analyze-generate .button-label"),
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
  passage: document.querySelector("#analysis-passage"),
  passageStart: document.querySelector("#passage-start"),
  passageEnd: document.querySelector("#passage-end"),
  wholeAudio: document.querySelector("#whole-audio"),
};

window.mutatorSuite?.confirmBeforeLeaving(() => (state.originalBuffer || state.isGenerating)
  ? "Leaving clears the loaded source and any results. Download any presets you want to keep."
  : "");

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SELF_TEST_ENABLED = new URLSearchParams(window.location.search).get("self_test") === "1";
const GENERATE_DELAY_MS = 500;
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

async function ensureAudioContextRunning() {
  const context = createAudioContext();
  if (context.state === "suspended") {
    await context.resume();
  }
  return context;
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

function formatTime(seconds) {
  const safeSeconds = Math.max(0, seconds || 0);
  const minutes = Math.floor(safeSeconds / 60);
  const secs = Math.floor(safeSeconds % 60);
  return `${minutes}:${String(secs).padStart(2, "0")}`;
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

function setReady(enabled) {
  elements.playToggle.disabled = !enabled;
  elements.analyzeGenerate.disabled = !enabled || state.isGenerating || state.loadingSource || state.awaitingVariationSource;
  elements.passage.hidden = !enabled;
  elements.passage.disabled = elements.analyzeGenerate.disabled;
  updatePassageValidity();
}

function setGenerateLoadingState(isLoading) {
  state.isGenerating = isLoading;
  elements.analyzeGenerate.classList.toggle("is-loading", isLoading);
  elements.analyzeGenerateLabel.textContent = isLoading ? "Analyzing audio..." : "Generate 3 Variants";
  setReady(Boolean(state.originalBuffer));
  variationSettings.sync();
}

function updatePlaybackUI() {
  const duration = state.originalBuffer?.duration || 0;
  const currentTime = state.isPlaying
    ? Math.min(duration, createAudioContext().currentTime - state.playbackStartedAt)
    : state.playbackOffset;
  elements.playToggle.textContent = state.isPlaying ? "Stop" : "Play Source";
  const seek = document.querySelector(".pm-seek");
  if (seek && duration && !seek.matches(":active")) {
    seek.max = String(duration);
    seek.value = String(currentTime);
  }
  elements.playbackTime.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
}

function cancelPlaybackFrame() {
  if (state.playbackAnimationFrame) {
    window.cancelAnimationFrame(state.playbackAnimationFrame);
    state.playbackAnimationFrame = 0;
  }
}

function stopPlayback(resetToStart = false) {
  cancelPlaybackFrame();
  if (state.currentSource) {
    state.currentSource.onended = null;
    state.currentSource.stop();
    state.currentSource.disconnect();
    state.currentSource = null;
  }
  state.isPlaying = false;
  state.playbackOffset = resetToStart ? 0 : state.playbackOffset;
  if (state.originalBuffer) {
    drawWaveform(state.originalBuffer, state.originalBuffer.duration ? state.playbackOffset / state.originalBuffer.duration : 0);
  }
  updatePlaybackUI();
}

function tickPlayback() {
  if (!state.isPlaying || !state.originalBuffer) {
    cancelPlaybackFrame();
    return;
  }

  const elapsed = Math.min(state.originalBuffer.duration, createAudioContext().currentTime - state.playbackStartedAt);
  const ratio = state.originalBuffer.duration > 0 ? elapsed / state.originalBuffer.duration : 0;
  drawWaveform(state.originalBuffer, ratio);
  updatePlaybackUI();

  if (elapsed >= state.originalBuffer.duration) {
    stopPlayback(true);
    return;
  }

  state.playbackAnimationFrame = window.requestAnimationFrame(tickPlayback);
}

async function playBuffer(buffer, offset = 0) {
  const context = await ensureAudioContextRunning();
  stopPlayback(false);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  state.playbackOffset = Math.max(0, Math.min(buffer.duration, offset));
  state.playbackStartedAt = context.currentTime - state.playbackOffset;
  state.isPlaying = true;
  source.start(0, state.playbackOffset);
  source.onended = () => {
    if (state.currentSource === source) {
      state.currentSource.disconnect();
      state.currentSource = null;
      state.isPlaying = false;
      state.playbackOffset = 0;
      cancelPlaybackFrame();
      drawWaveform(buffer, 0);
      updatePlaybackUI();
    }
  };
  state.currentSource = source;
  tickPlayback();
}

function drawWaveform(buffer, playheadRatio = null) {
  const canvas = elements.waveform;
  const context = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const data = downmix(buffer);
  const step = Math.ceil(data.length / width);
  const amp = height * 0.42;

  context.clearRect(0, 0, width, height);
  context.fillStyle = "#091318";
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "rgba(128,216,201,0.15)";
  context.beginPath();
  context.moveTo(0, height / 2);
  context.lineTo(width, height / 2);
  context.stroke();

  context.beginPath();
  context.strokeStyle = "#c7ff68";
  context.lineWidth = 2;

  for (let i = 0; i < width; i += 1) {
    let min = 1;
    let max = -1;
    for (let j = 0; j < step; j += 1) {
      const sample = data[i * step + j];
      if (sample === undefined) {
        break;
      }
      if (sample < min) min = sample;
      if (sample > max) max = sample;
    }
    context.moveTo(i, height / 2 + min * amp);
    context.lineTo(i, height / 2 + max * amp);
  }

  context.stroke();

  const passage = currentPassage();
  if (passage) {
    const start = passage.start / buffer.duration * width;
    const end = passage.end / buffer.duration * width;
    context.fillStyle = "rgba(199,255,104,0.17)";
    context.fillRect(start, 0, end - start, height);
  }

  if (playheadRatio !== null) {
    const x = Math.max(0, Math.min(width, playheadRatio * width));
    context.strokeStyle = "rgba(255, 244, 244, 0.92)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }

  elements.waveformPanel.classList.add("has-waveform");
  elements.waveformDropCta.hidden = true;
  elements.waveformEmptyNote.hidden = true;
  updatePlaybackUI();
}

function buildProfile(analysis) {
  return createAudioProfile(analysis, {
    inputMode: elements.inputMode.value,
    brightnessBias: elements.brightnessBias.value,
    movementBias: elements.movementBias.value,
    attackBias: elements.attackBias.value,
    dirtBias: elements.dirtBias.value,
    widthBias: elements.widthBias.value,
    mutationAmount: elements.mutationAmount.value,
  });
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

async function buildPresetBlob(preset, synth = elements.synthSelect.value) {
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
  renderResults({
    items: presets, synth: synthTargetDetails(elements.synthSelect.value),
    parameters: preset => preset.accurate ? generatedParameters(preset, elements.synthSelect.value) : preset.parameters,
    download: downloadPreset,
    report: (card, preset) => diagnostics.bindResult(card, preset, { synth: elements.synthSelect.value }),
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

function storeResultSet(presets, passage, settingsVersion) {
  state.resultSets.push({ seed: state.variationSeed, presets, passage,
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
  variationSettings.sync();
  elements.analyzeGenerate.disabled = true;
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
    const context = createAudioContext();
    const arrayBuffer = await file.arrayBuffer();
    const identity = await presetSourceIdentity(arrayBuffer, "audio");
    if (!variationSettings.verifySource(identity)) return;
    const decoded = await context.decodeAudioData(arrayBuffer);
    stopPlayback(true);
    state.originalBuffer = decoded;
    setPassage(null);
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

    drawWaveform(state.originalBuffer);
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
    variationSettings.sourceLoaded();
  } catch (error) {
    diagnostics.recordError("source-import");
    const message = "Unsupported or unreadable audio file. Please use a supported audio file under 10 MB.";
    showUploadMessage(message);
    updateStatus(message);
  } finally {
    if (resetInput) elements.fileInput.value = "";
    state.loadingSource = false;
    setReady(Boolean(state.originalBuffer));
    variationSettings.sync();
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

function handleWaveformSeek(event) {
  if (!state.originalBuffer) {
    return;
  }
  const rect = elements.waveform.getBoundingClientRect();
  if (!rect.width) {
    return;
  }
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  seekSource(ratio * state.originalBuffer.duration);
}

function seekSource(offset) {
  playBuffer(state.originalBuffer, offset)
    .then(() => {
      updateStatus(`Playing source audio from ${formatTime(offset)}.`);
    })
    .catch(() => {
      updateStatus("Could not start audio playback.");
    });
}

function handlePlayToggle() {
  if (!state.originalBuffer) {
    return;
  }
  if (state.isPlaying) {
    stopPlayback(true);
    updateStatus("Playback stopped.");
    return;
  }
  playBuffer(state.originalBuffer, state.playbackOffset)
    .then(() => {
      updateStatus(`Playing source audio from ${formatTime(state.playbackOffset)}.`);
    })
    .catch(() => {
      updateStatus("Could not start audio playback.");
    });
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
  stopPlayback(true);
  state.originalBuffer = createSyntheticBuffer();
  setPassage(null);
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

  drawWaveform(state.originalBuffer);
  renderMetricGrid(elements.analysisMetrics, []);
  renderMetricGrid(elements.profileMetrics, []);
  elements.analysisShell.hidden = false;
  setAnalysisVisible(false);
  renderPresets([]);
  setReady(true);
  updateStatus("Example source ready. Generating presets...");
  analyticsEvent("example_loaded", { source_type: "synthetic_audio" });
  variationSettings.sync();
}

function currentPassage() {
  if (!state.originalBuffer || (!elements.passageStart.value && !elements.passageEnd.value)) return null;
  const start = elements.passageStart.valueAsNumber;
  const end = elements.passageEnd.valueAsNumber;
  const roundedEnd = Number(state.originalBuffer.duration.toFixed(3));
  if (!(start >= 0) || !(end > start) || end > Math.max(roundedEnd, state.originalBuffer.duration) ||
      start >= state.originalBuffer.duration) return null;
  return { start, end: Math.min(end, state.originalBuffer.duration) };
}

function updatePassageValidity() {
  const entered = elements.passageStart.value || elements.passageEnd.value;
  const invalid = Boolean(entered && !currentPassage());
  elements.passageStart.setAttribute("aria-invalid", String(invalid));
  elements.passageEnd.setAttribute("aria-invalid", String(invalid));
  elements.passageStart.setCustomValidity(invalid ? "Enter a start and end within the clip." : "");
  elements.passageEnd.setCustomValidity(invalid ? "Enter a start and end within the clip." : "");
}

function setPassage(passage) {
  elements.passageStart.value = passage?.start ?? "";
  elements.passageEnd.value = passage?.end ?? "";
  elements.passageStart.placeholder = "0";
  elements.passageEnd.placeholder = state.originalBuffer.duration.toFixed(2);
  updatePassageValidity();
}

function analysisBuffer(passage) {
  const buffer = state.originalBuffer;
  if (!passage) return buffer;
  const { sampleRate, numberOfChannels } = buffer;
  const start = Math.round(passage.start * sampleRate);
  const end = Math.min(buffer.length, Math.round(passage.end * sampleRate));
  if (end - start < 32) throw new Error("Choose a longer audio passage.");
  const clip = new AudioBuffer({ numberOfChannels, sampleRate, length: end - start });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    clip.copyToChannel(buffer.getChannelData(channel).subarray(start, end), channel);
  }
  return clip;
}

function generatePresets(seed = state.variationSeed + 1, track = true, settingsVersion = 3) {
  if (!state.originalBuffer) {
    return;
  }

  const synth = synthTargetDetails(elements.synthSelect.value);
  updateStatus(`Shaping 3 guided ${synth.name} variants...`);
  const passage = currentPassage();
  if (!passage && (elements.passageStart.value || elements.passageEnd.value)) {
    throw new Error("Enter a start and end within the source clip.");
  }
  state.analysis = analyzeAudio(analysisBuffer(passage));
  state.profile = buildProfile(state.analysis);
  state.lastGenerationMode = "standard";
  state.variationSeed = seed;
  diagnostics.beginGeneration({ synth: elements.synthSelect.value, seed: state.variationSeed, profile: state.profile, analysis: state.analysis }, { sourceFile: state.diagnosticSourceFile });
  // Versions 1 and 2 always used the first recipe, even for later sets.
  const presets = buildAudioFreePack(state.profile, settingsVersion === 3 ? seed : 0, { accurate: settingsVersion === 3 });
  diagnostics.capture(presets, { synth: elements.synthSelect.value, seed: state.variationSeed, profile: state.profile, analysis: state.analysis }, { sourceFile: state.diagnosticSourceFile, buildPreset: buildPresetBlob });
  storeResultSet(presets, passage, settingsVersion);

  renderMetricGrid(elements.analysisMetrics, [
    ["Pitch Center", state.analysis.pitchHz ? `${Math.round(state.analysis.pitchHz)} Hz` : "Unclear"],
    ["Spectral Centroid", formatHz(state.analysis.centroidHz)],
    ["RMS", state.analysis.rms.toFixed(3)],
    ["Peak", state.analysis.peak.toFixed(3)],
    ["Zero Cross Rate", state.analysis.zeroCrossRate.toFixed(3)],
    ["Onset Position", formatPercent(state.analysis.onsetRatio)],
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
  updateStatus("3 variants ready. Download the ones that feel closest to your track.");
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
  if (!state.originalBuffer || state.isGenerating || state.loadingSource || variationSettings.opening || variationSettings.awaitingSource) {
    return;
  }

  setGenerateLoadingState(true);
  updateStatus("Generating 3 variants...");

  await new Promise((resolve) => {
    window.setTimeout(resolve, GENERATE_DELAY_MS);
  });

  try {
    generatePresets();
  } catch (error) {
    diagnostics.recordError("generation");
    state.analysis = null;
    state.profile = null;
    state.presets = [];
    renderPresets([]);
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
  elements.resultsFormatNote.textContent = elements.synthSelect.value === "pigments"
    ? "Download importable `.pgtx` banks built from the analyzed direction and a Pigments 7 seed."
    : `Download real \`${synth.extension}\` files built from the analyzed direction and a neutralized ${synth.name} seed.`;
  renderPresets(state.presets);
  if (announce) {
    updateStatus(synth.beta ? `${synth.name} beta target selected.` : "Vital target selected.");
  }
}

elements.fileInput.addEventListener("change", handleFileChange);
elements.synthSelect.addEventListener("change", () => syncSynthTargetUi(true));
elements.waveformPanel.addEventListener("dragenter", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragover", handleDropZoneDrag);
elements.waveformPanel.addEventListener("dragleave", handleDropZoneLeave);
elements.waveformPanel.addEventListener("drop", handleDropZoneDrop);
elements.waveform.addEventListener("click", handleWaveformSeek);
elements.playToggle.addEventListener("click", handlePlayToggle);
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
  getSynth: () => elements.synthSelect.value,
  getSet: () => state.resultSets[state.activeSetIndex],
  getSource: () => state.sourceIdentity,
  hasExample: () => Boolean(state.originalBuffer && !state.diagnosticSourceFile),
  getPassage: currentPassage,
  isBusy: () => state.isGenerating || state.loadingSource,
  onPendingChange(pending) {
    state.awaitingVariationSource = pending;
    setReady(Boolean(state.originalBuffer));
  },
  apply({ synth, seed, controls, example, passage, settingsVersion }) {
    if (example && (!state.originalBuffer || state.diagnosticSourceFile)) setupSyntheticSource();
    stopPlayback(true);
    if (passage && (passage.start >= state.originalBuffer.duration || passage.end > state.originalBuffer.duration + .001)) {
      throw new Error("The saved passage falls outside the decoded audio.");
    }
    setPassage(passage);
    drawWaveform(state.originalBuffer);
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
    if (seed !== null) generatePresets(seed, false, settingsVersion);
    else updateStatus("Settings opened. Generate 3 variants when ready.");
  },
});

for (const input of [elements.passageStart, elements.passageEnd]) {
  input.addEventListener("change", () => {
    updatePassageValidity();
    if (state.originalBuffer) drawWaveform(state.originalBuffer);
  });
}
elements.wholeAudio.addEventListener("click", () => {
  setPassage(null);
  drawWaveform(state.originalBuffer);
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
updatePlaybackUI();
setReady(false);
renderResultSetToolbar();
if (SELF_TEST_ENABLED) {
  loadSyntheticSource();
}

mountWorkspace({ knob: mutationKnob, settings: variationSettings, seekSource, setPassage });
