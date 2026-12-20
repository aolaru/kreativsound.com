import { mountProBatch, batchSourceIdentity } from "../pro-batch.js";
import { analyzeAudio, downmix } from "../engine/audio-analysis.js";
import { createPresetDiagnostics } from "/preset-mutator-diagnostics.js";
import { PresetMutatorKnob } from "../preset-mutator-knob.js";
import { mountProVariationControls } from "../pro-variation-controls.js";
import { addPresetToZip, applySynthTheme, clamp, createGenerationSeed, ensureJsZip, familyLabel, formatHz, sanitizeFileName, synthTargetDetails, escapeHtml } from "../engine/common.js";
import { AUDIO_PRO_PACK_COUNT, buildAudioProfile as createAudioProfile, buildAudioProPack } from "../engine/audio-engine.js";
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
  currentSource: null,
  isPlaying: false,
  playbackStartedAt: 0,
  playbackOffset: 0,
  playbackAnimationFrame: 0,
  analysis: null,
  profile: null,
  presets: [],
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
const GENERATE_DELAY_MS = 500;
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
  proBatch.sync();
  elements.playToggle.disabled = !enabled;
  if (elements.generatePack) {
    elements.generatePack.disabled = !enabled || state.isGenerating || !state.proPreviewUnlocked || state.loadingSource || proBatch.awaitingSource;
  }
  if (elements.downloadPack) {
    elements.downloadPack.disabled = state.isGenerating || state.lastGenerationMode !== "pro" || state.presets.length !== PRO_PACK_COUNT;
  }
}

function setGenerateLoadingState(isLoading) {
  state.isGenerating = isLoading;
  setReady(Boolean(state.originalBuffer));
}

function updatePlaybackUI() {
  const duration = state.originalBuffer?.duration || 0;
  const currentTime = state.isPlaying
    ? Math.min(duration, createAudioContext().currentTime - state.playbackStartedAt)
    : state.playbackOffset;
  elements.playToggle.textContent = state.isPlaying ? "Stop" : "Play Source";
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
    renderWaveform(state.originalBuffer, state.originalBuffer.duration ? state.playbackOffset / state.originalBuffer.duration : 0);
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
  renderWaveform(state.originalBuffer, ratio);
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
      renderWaveform(buffer, 0);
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

function buildProPack(profile, variationOptions, seed) {
  diagnostics.beginGeneration({ synth: elements.synthSelect.value, seed, profile, analysis: state.analysis, variationOptions }, { sourceFile: state.diagnosticSourceFile });
  const presets = buildAudioProPack(profile, seed, variationOptions);
  diagnostics.capture(presets, { synth: elements.synthSelect.value, seed, profile, analysis: state.analysis, variationOptions }, { sourceFile: state.diagnosticSourceFile, buildPreset: buildPresetBlob });
  return presets;
}

function variantRole(index, preset) {
  if (preset.roleLabel) {
    return preset.roleLabel;
  }
  const roles = ["Closest", "Darker", "More Motion"];
  return roles[index] || "Variant";
}

function buildPresetReason(preset, role) {
  const reasons = [];

  if (role === "Closest") {
    reasons.push("stays nearest to the measured source profile");
  } else if (role === "Darker") {
    reasons.push("pulls the mapping toward a lower filter ceiling");
  } else if (role === "Brighter") {
    reasons.push("opens the tone and upper presence a bit more");
  } else {
    reasons.push("leans harder into movement and modulation");
  }

  if (preset.familyKey === "pad") {
    reasons.push("longer envelope times keep the bloom playable");
  } else if (preset.familyKey === "pluck") {
    reasons.push("faster envelope timing preserves transient bite");
  } else if (preset.familyKey === "bass") {
    reasons.push("tighter keytracking and drive keep the low-end focused");
  } else {
    reasons.push("noise and width keep the texture more atmospheric");
  }

  return `${reasons[0]}; ${reasons[1]}.`;
}

function bestUseForPreset(preset) {
  if (preset.familyKey === "bass") {
    return "Bass foundations and low tension";
  }
  if (preset.familyKey === "pluck") {
    return "Hooks, accents, and melodic pulses";
  }
  if (preset.familyKey === "texture") {
    return "Atmospheres, transitions, and beds";
  }
  return "Pads, intros, and cinematic support";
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
  proBatch.sync();
  elements.presetList.innerHTML = "";
  elements.presetsPanel.classList.toggle("has-results", presets.length > 0);
  elements.presetsPanel.classList.toggle("is-pack", presets.length > 0);
  if (!presets.length) {
    const synth = synthTargetDetails(elements.synthSelect.value);
    const emptyMessage = !state.originalBuffer
      ? "Load a short source sound to begin."
      : state.proPreviewUnlocked
        ? `Source ready. Generate a 32-variant ${synth.name} preset pack.`
        : `Source ready. Activate Pro to generate a 32-variant ${synth.name} preset pack.`;
    elements.presetList.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  if (presets.length > 0) {
    const groups = new Map();
    for (const preset of presets) {
      const role = variantRole(presets.indexOf(preset), preset);
      if (!groups.has(role)) {
        groups.set(role, []);
      }
      groups.get(role).push(preset);
    }

    for (const [role, groupedPresets] of groups.entries()) {
      const section = document.createElement("section");
      section.className = "preset-group";
      const shouldStartOpen = role === "Closest";
      section.innerHTML = `
        <button class="preset-group-head" type="button" aria-expanded="${shouldStartOpen}" aria-controls="">
          <div>
            <h3>${role} <span class="preset-group-count">${groupedPresets.length}</span></h3>
            <p>${describePackGroup(role)}</p>
          </div>
          <span class="preset-group-toggle-label">${shouldStartOpen ? "Hide variants" : "Show variants"}</span>
        </button>
      `;

      const list = document.createElement("div");
      list.className = "preset-group-list";
      list.hidden = !shouldStartOpen;
      const listId = `preset-group-${role.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      list.id = listId;
      section.querySelector(".preset-group-head").setAttribute("aria-controls", listId);

      for (const preset of groupedPresets) {
        list.appendChild(buildPresetCard(preset, role, presets.length));
      }

      const toggle = section.querySelector(".preset-group-head");
      const toggleLabel = section.querySelector(".preset-group-toggle-label");
      toggle.addEventListener("click", () => {
        const isOpen = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!isOpen));
        toggleLabel.textContent = isOpen ? "Show variants" : "Hide variants";
        list.hidden = isOpen;
      });

      section.appendChild(list);
      elements.presetList.appendChild(section);
    }
    return;
  }

}

function buildPresetCard(preset, role, totalCount) {
    const synth = synthTargetDetails(elements.synthSelect.value);
    const card = document.createElement("article");
    card.className = "preset-card";
    const maxRows = 4;
    const tags = [];
    const visibleParameters = preset.parameters;
    const paramRows = visibleParameters
      .slice(0, maxRows)
      .map(([label, value]) => `<div class="param-row"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`)
      .join("");
    card.innerHTML = `
      <div class="preset-head">
        <div>
          <p class="preset-role">${role}</p>
          <p class="preset-family">${escapeHtml(preset.family)}</p>
          <h3 class="preset-name">${escapeHtml(preset.name)}</h3>
        </div>
      </div>
      <p class="preset-summary">${escapeHtml(preset.summary)}</p>
      ${tags.length ? `<div class="preset-tags">${tags.map((tag) => `<span class="preset-tag">${tag}</span>`).join("")}</div>` : ""}
      <div class="preset-quality-score">
        <span><strong>Direction</strong> ${role}</span>
        <span><strong>Best use</strong> ${bestUseForPreset(preset)}</span>
      </div>
      <p class="preset-quality">Why this result: ${buildPresetReason(preset, role)}</p>
      <div class="param-list">${paramRows}</div>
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
    return card;
  }

function buildPresetTags(preset, role) {
  const tags = [role.toLowerCase()];

  if (preset.parameterMap.filter_1_cutoff >= 62) {
    tags.push("brighter");
  } else if (preset.parameterMap.filter_1_cutoff <= 42) {
    tags.push("darker");
  }

  if (preset.parameterMap.chorus_dry_wet >= 0.34 || preset.parameterMap.osc_1_stereo_spread >= 0.55) {
    tags.push("wider");
  }

  if (preset.parameterMap.env_1_release >= 0.42) {
    tags.push("longer tail");
  } else if (preset.parameterMap.env_1_release <= 0.2) {
    tags.push("tighter tail");
  }

  if (preset.parameterMap.distortion_mix >= 0.24 || preset.parameterMap.noise_level >= 0.14) {
    tags.push("grittier");
  } else if (preset.parameterMap.distortion_mix <= 0.1 && preset.parameterMap.noise_level <= 0.06) {
    tags.push("cleaner");
  }

  return tags.slice(0, 3);
}

function describePackGroup(role) {
  const descriptions = {
    Closest: "Nearest to the measured source profile, with restrained drift.",
    Darker: "Lower ceiling, heavier body, and more muted upper tone.",
    Brighter: "More open upper presence and clearer harmonic lift.",
    Steadier: "Calmer modulation with tighter movement and less drift.",
    "More Motion": "More animated modulation and a livelier movement profile.",
    Wider: "Broader stereo image and more spacious width.",
    Tighter: "More centered, drier, and more controlled variants.",
    Textured: "Noisier, more grainy directions with extra atmosphere.",
  };
  return descriptions[role] || "Alternative directions shaped from the same source profile.";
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
  const synth = elements.synthSelect.value;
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
    const decoder = new OfflineAudioContext(1, 1, 44100);
    const arrayBuffer = await file.arrayBuffer();
    const identity = await batchSourceIdentity(arrayBuffer, "audio");
    if (!proBatch.verifySource(identity)) return;
    const decoded = await decoder.decodeAudioData(arrayBuffer);
    stopPlayback(true);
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

    drawWaveform(state.originalBuffer);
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

function handleWaveformSeek(event) {
  if (!state.originalBuffer) {
    return;
  }
  const rect = elements.waveform.getBoundingClientRect();
  if (!rect.width) {
    return;
  }
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const offset = ratio * state.originalBuffer.duration;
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
  await loadAudioFile(file);
}

function loadSyntheticSource() {
  stopPlayback(true);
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

  drawWaveform(state.originalBuffer);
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

  updateStatus("Shaping 32 Pro variants...");
  state.analysis = analyzeAudio(state.originalBuffer);
  state.profile = buildProfile(state.analysis);
  state.lastGenerationMode = "pro";
  state.presets = buildProPack(state.profile, variationOptions, seed);
  proBatch.capture(seed, variationOptions, restored);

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

  renderPresets(state.presets);
  updateStatus("32 Pro variants ready.");
  analyticsEvent("generate_pro", {
    preset_count: state.presets.length,
    detected_family: state.profile.family,
    duration_bucket: durationBucket(state.originalBuffer.duration),
    ...currentAnalyticsSelection(),
  });
  setReady(Boolean(state.originalBuffer));
}

async function handleGeneratePresetPack() {
  if (!state.originalBuffer || state.isGenerating || !state.proPreviewUnlocked || state.loadingSource ||
      proBatch.awaitingSource || proBatch.opening) {
    return;
  }
  const variationOptions = variationControls.read();
  if (Object.values(variationOptions.locks).every(Boolean)) {
    updateStatus("Unlock at least one component before generating.");
    return;
  }

  setGenerateLoadingState(true);
  updateStatus("Generating 32 Pro variants...");

  await new Promise((resolve) => {
    window.setTimeout(resolve, GENERATE_DELAY_MS);
  });

  try {
    generatePresetPack(variationOptions);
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
elements.waveform.addEventListener("click", handleWaveformSeek);
elements.playToggle.addEventListener("click", handlePlayToggle);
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
  analyticsEvent("pro_cta_click", {
    checkout: link.href.includes("paypal.com") ? "paypal" : "gumroad",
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
  mode: "audio",
  fields: {
    inputMode: elements.inputMode, amount: elements.mutationAmount, brightness: elements.brightnessBias,
    motion: elements.movementBias, attack: elements.attackBias, width: elements.widthBias, dirt: elements.dirtBias,
  },
  sourceInput: elements.fileInput,
  getSource: () => state.sourceIdentity,
  hasExample: () => Boolean(state.originalBuffer && !state.diagnosticSourceFile),
  canUse: () => state.proPreviewUnlocked,
  isBusy: () => state.isGenerating || state.loadingSource,
  getResults: () => state.presets,
  getSynth: () => elements.synthSelect.value,
  onPendingChange: () => setReady(Boolean(state.originalBuffer)),
  apply(settings) {
    if (settings.example && (!state.originalBuffer || state.diagnosticSourceFile)) loadSyntheticSource();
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
updatePlaybackUI();
setReady(false);
if (SELF_TEST_ENABLED) {
  loadSyntheticSource();
}
void restoreLicense().then(() => {
  renderPaidFeatureState();
  setReady(Boolean(state.originalBuffer));
});
