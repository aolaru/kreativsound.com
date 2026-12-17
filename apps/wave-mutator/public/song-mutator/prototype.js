"use strict";

// A local, deterministic effects prototype. No network requests or model inference.
const ui = Object.fromEntries([
  "file", "source", "intensity", "intensity-value", "render", "cancel", "status", "original", "mutated",
  "play", "stop", "seek", "time", "export", "handoff", "save-variation", "open-variation", "variation-file",
  "relink", "discard-open", "section-controls", "section-start", "section-end", "section-from-playhead", "loop",
  "preview-section", "preview-status", "cancel-preview", "full-playback", "level-match", "level-note",
].map(name => [name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), document.getElementById(`song-${name}`)]));
const styleButtons = [...document.querySelectorAll("[data-style]")];
const song = {
  source: null, sourceIdentity: null, pendingVariation: null, loading: false, fileName: "", result: null,
  style: "dreamlike", renderedStyle: "", renderedIntensity: 0, context: null, voices: [], playing: false,
  offset: 0, startedAt: 0, mode: "original", busy: "", cancelled: false, frame: 0, playbackRequest: 0,
  section: null, sectionPreview: null, sectionClips: null, loop: false, matchGains: [1, 1],
};
window.mutatorSuite?.confirmBeforeLeaving(() => (song.source || song.busy || song.loading || song.pendingVariation)
  ? "Leaving clears the loaded WAV and closes this session. Save your variation settings or download the rendered WAV before switching tools."
  : "");

const MAX_DURATION = 600;
const DEFAULT_SECTION_SECONDS = 15;
const MAX_SECTION_SECONDS = 30;
const SECTION_PREROLL_SECONDS = 5;

function status(message, kind = "neutral") { ui.status.textContent = message; ui.status.dataset.type = kind; }
function previewStatus(message, kind = "neutral") {
  ui.previewStatus.textContent = message;
  ui.previewStatus.dataset.type = kind;
}
function duration(value) { const s = Math.floor(Math.max(0, value)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }

function auditionRange() {
  if (song.section && (song.loop || song.sectionPreview)) {
    const { start, end } = song.section;
    return { start: start / song.source.sampleRate, end: end / song.source.sampleRate };
  }
  return { start: 0, end: song.source?.duration ?? 0 };
}

function position() {
  if (!song.playing) return song.offset;
  const { start, end } = auditionRange();
  const at = song.offset + Math.max(0, song.context.currentTime - song.startedAt);
  return song.loop ? start + (at - start) % (end - start) : Math.min(end, at);
}

function sync() {
  const loaded = !!song.source;
  const working = song.busy || song.loading;
  const awaitingSource = !!song.pendingVariation;
  ui.file.disabled = working;
  ui.render.disabled = !loaded || working || awaitingSource;
  ui.saveVariation.disabled = !song.sourceIdentity || working || awaitingSource;
  ui.openVariation.disabled = working;
  ui.relink.hidden = !awaitingSource;
  ui.discardOpen.disabled = working;
  ui.cancel.hidden = song.busy !== "full";
  ui.cancelPreview.hidden = song.busy !== "section";
  styleButtons.forEach(button => { button.disabled = working || awaitingSource; button.setAttribute("aria-pressed", String(button.dataset.style === song.style)); });
  ui.intensity.disabled = working || awaitingSource;
  ui.intensityValue.textContent = `${ui.intensity.value}%`;
  const mutated = song.sectionPreview || song.result;
  ui.original.disabled = !loaded || working || awaitingSource;
  ui.mutated.disabled = !mutated || working || awaitingSource;
  ui.original.setAttribute("aria-pressed", String(song.mode === "original"));
  ui.mutated.setAttribute("aria-pressed", String(song.mode === "mutated"));
  ui.play.disabled = ui.original.disabled;
  ui.play.textContent = song.playing ? "Pause" : "Play";
  ui.stop.disabled = ui.play.disabled;
  ui.seek.disabled = ui.play.disabled;
  ui.sectionControls.disabled = ui.play.disabled;
  ui.previewSection.disabled = !song.section;
  ui.loop.disabled = !song.section;
  ui.loop.checked = song.loop;
  ui.fullPlayback.hidden = !song.sectionPreview && !song.loop;
  ui.fullPlayback.disabled = ui.play.disabled;
  ui.levelMatch.disabled = ui.mutated.disabled;
  ui.export.disabled = !song.result || working || awaitingSource;
  syncPosition();
}

function syncPosition() {
  const loaded = !!song.source;
  const { start, end } = auditionRange();
  const at = loaded ? position() : 0;
  ui.seek.value = loaded ? Math.round((at - start) / (end - start) * 1000) : 0;
  ui.seek.setAttribute("aria-valuetext", `${Number(at.toFixed(2))} seconds`);
  ui.time.textContent = `${duration(at)} / ${duration(end)}`;
}
function stop(reset = true) {
  const at = position();
  song.playbackRequest += 1;
  song.playing = false;
  for (const voice of song.voices) { try { voice.source.stop(); } catch (_) {} voice.source.disconnect(); voice.gain.disconnect(); }
  song.voices = [];
  cancelAnimationFrame(song.frame);
  song.offset = reset ? auditionRange().start : at;
  sync();
}
function tick() {
  if (!song.playing) return;
  if (!song.loop && position() >= auditionRange().end) { stop(); return; }
  syncPosition();
  song.frame = requestAnimationFrame(tick);
}

async function play() {
  if (ui.play.disabled) return;
  if (song.playing) { stop(false); return; }
  const request = ++song.playbackRequest;
  const ctx = song.context || (song.context = new AudioContext());
  if (ctx.state !== "running") await ctx.resume();
  if (request !== song.playbackRequest || ui.play.disabled) return;
  const { start, end } = auditionRange();
  if (song.offset < start || song.offset >= end) song.offset = start;
  const clips = song.loop || song.sectionPreview;
  const buffers = clips ? getSectionClips() : [song.source, song.result];
  const when = ctx.currentTime + .015;
  const offset = clips ? song.offset - start : song.offset;
  song.voices = buffers.map((buffer, index) => {
    if (!buffer) return null;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = song.loop;
    gain.gain.value = comparisonGain(index);
    source.connect(gain).connect(ctx.destination);
    source.start(when, offset);
    return { source, gain };
  }).filter(Boolean);
  song.voices[0].source.onended = () => {
    if (request === song.playbackRequest) stop();
  };
  song.startedAt = when;
  song.playing = true;
  sync();
  tick();
}

function comparisonGain(index) {
  return song.mode === (index ? "mutated" : "original") ? song.matchGains[index] : 0;
}

function applyComparisonGains() {
  if (!song.playing) return;
  const now = song.context.currentTime;
  song.voices.forEach(({ gain }, index) => {
    if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now);
    else {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
    }
    gain.gain.linearRampToValueAtTime(comparisonGain(index), now + .025);
  });
}

function compare(mode) {
  if (mode === "mutated" && ui.mutated.disabled) return;
  song.mode = mode;
  applyComparisonGains();
  sync();
}

function invalidate() {
  stop(false);
  const hadRender = song.result || song.sectionPreview;
  song.result = null;
  song.sectionPreview = null;
  song.sectionClips = null;
  song.mode = "original";
  if (song.loop) song.offset = auditionRange().start;
  ui.handoff.hidden = true;
  previewStatus("");
  refreshLevelMatch();
  if (hadRender) status("Settings changed. Render again to hear or export the new variation.");
  sync();
}

function copySection(buffer, { start, end }, fadeEdges = false) {
  const clip = new AudioBuffer({ numberOfChannels: 2, length: end - start, sampleRate: buffer.sampleRate });
  const fade = Math.min(Math.round(clip.sampleRate * .005), Math.floor(clip.length / 2));
  for (let channel = 0; channel < 2; channel++) {
    clip.copyToChannel(buffer.getChannelData(channel).subarray(start, end), channel);
    if (fadeEdges && fade > 1) {
      const samples = clip.getChannelData(channel);
      for (let i = 0; i < fade; i++) {
        const gain = i / (fade - 1);
        samples[i] *= gain;
        samples[samples.length - 1 - i] *= gain;
      }
    }
  }
  return clip;
}

function getSectionClips() {
  song.sectionClips ??= [copySection(song.source, song.section, true),
    song.sectionPreview || (song.result && copySection(song.result, song.section, true))];
  return song.sectionClips;
}

function averageLevel(buffer) {
  let sum = 0;
  let count = 0;
  // Measure both channels across the passage. For long tracks, take evenly spaced windows.
  const windowSize = Math.round(buffer.sampleRate * .05);
  const hop = Math.max(windowSize, Math.ceil(buffer.length / 600));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let frame = 0; frame < buffer.length; frame += hop) {
      const limit = Math.min(frame + windowSize, buffer.length);
      for (let i = frame; i < limit; i++) sum += data[i] * data[i];
      count += limit - frame;
    }
  }
  return Math.sqrt(sum / count);
}

function refreshLevelMatch() {
  song.matchGains = [1, 1];
  const mutated = song.sectionPreview || song.result;
  ui.levelNote.hidden = !ui.levelMatch.checked || !mutated;
  if (ui.levelNote.hidden) return;
  const [originalBuffer, mutatedBuffer] = song.loop || song.sectionPreview ? getSectionClips() : [song.source, mutated];
  const originalLevel = averageLevel(originalBuffer);
  const mutatedLevel = averageLevel(mutatedBuffer);
  if (Math.min(originalLevel, mutatedLevel) < .001) {
    ui.levelNote.textContent = "Level match unavailable for a nearly silent passage.";
    return;
  }
  const target = Math.min(originalLevel, mutatedLevel);
  song.matchGains = [target / originalLevel, target / mutatedLevel];
  const quieter = Math.min(...song.matchGains);
  ui.levelNote.textContent = quieter < .99
    ? `Playback only · ${song.matchGains[0] < song.matchGains[1] ? "Original" : "Mutated"} reduced by ${(-20 * Math.log10(quieter)).toFixed(1)} dB.`
    : "Playback levels are already close.";
}

function setSectionInputs(start, end) {
  ui.sectionStart.value = Number(start.toFixed(8));
  ui.sectionEnd.value = Number(end.toFixed(8));
}

function resetSection() {
  ui.sectionStart.max = ui.sectionEnd.max = Number(song.source.duration.toFixed(8));
  setSectionInputs(0, Math.min(song.source.duration, DEFAULT_SECTION_SECONDS));
  song.loop = false;
  song.sectionPreview = null;
  updateSection();
}

function updateSection() {
  const { sampleRate, length } = song.source;
  const start = Math.round(ui.sectionStart.valueAsNumber * sampleRate);
  const end = Math.round(ui.sectionEnd.valueAsNumber * sampleRate);
  const max = MAX_SECTION_SECONDS * sampleRate;
  const valid = start >= 0 && end <= length && end > start && end - start <= max;
  ui.sectionStart.setAttribute("aria-invalid", String(!valid));
  ui.sectionEnd.setAttribute("aria-invalid", String(!valid));
  // Ignore edits that resolve to the same sample boundaries.
  if (valid && start === song.section?.start && end === song.section.end) return;
  stop(false);
  song.sectionPreview = null;
  song.sectionClips = null;
  if (!song.result) song.mode = "original";
  song.section = valid ? { start, end } : null;
  if (!valid) song.loop = false;
  if (song.loop) song.offset = start / sampleRate;
  previewStatus(valid ? "" : "Choose a start and end within the track, up to 30 seconds apart.", valid ? "neutral" : "error");
  refreshLevelMatch();
  sync();
}

async function restartPlayback(wasPlaying) {
  sync();
  if (wasPlaying) await play();
}

function reportPlaybackError(error) {
  console.error(error);
  status("Playback could not start. Check browser audio permissions.", "error");
}

async function loadFile(file) {
  if (!file || song.loading || song.busy) return;
  if (!/\.wav$/i.test(file.name) || file.size > MAX_SONG_WAV_BYTES) { status("Choose a WAV file up to 250 MiB.", "error"); return; }
  song.loading = true;
  sync();
  status("Reading and decoding WAV locally…");
  try {
    const variation = song.pendingVariation;
    if (variation && file.size !== variation.sources[0].sizeBytes) {
      throw new Error("This WAV does not match the saved variation. Choose the original source or cancel opening.");
    }
    const data = await file.arrayBuffer();
    const header = new DataView(data);
    if (data.byteLength < 12 || ![0x52494646, 0x52494658].includes(header.getUint32(0)) ||
        header.getUint32(8) !== 0x57415645) {
      throw new Error("Choose a valid stereo WAV.");
    }
    const meta = readSourceAudioMetadata(data);
    if (meta.channels !== 2 || !meta.sampleRate) throw new Error("Choose a valid stereo WAV.");
    // Container size provides a conservative early bound before decoding uncompressed PCM.
    if (meta.bitDepth && file.size / (meta.sampleRate * meta.channels * meta.bitDepth / 8) > MAX_DURATION + 2) throw new Error("This prototype supports tracks up to 10 minutes.");
    const identity = await identifySongSource(data);
    if (variation && !matchesSongSource(identity, variation.sources[0])) {
      throw new Error(identity
        ? "This WAV does not match the saved variation. Choose the original source or cancel opening."
        : "Could not verify this source WAV. Try opening the variation again.");
    }
    const decoder = new OfflineAudioContext(1, 1, meta.sampleRate);
    const decoded = await decoder.decodeAudioData(data);
    if (decoded.numberOfChannels !== 2 || decoded.sampleRate !== meta.sampleRate) throw new Error("Could not decode this WAV as stereo at its original sample rate.");
    if (decoded.duration > MAX_DURATION) throw new Error("This prototype supports tracks up to 10 minutes.");
    stop();
    song.source = decoded;
    song.sourceIdentity = identity;
    song.fileName = file.name;
    song.result = null;
    song.mode = "original";
    song.offset = 0;
    song.section = null;
    resetSection();
    ui.handoff.hidden = true;
    ui.source.textContent = `${file.name} · ${duration(decoded.duration)} · stereo · ${decoded.sampleRate.toLocaleString()} Hz`;
    if (variation) {
      applySongVariation(variation);
    } else {
      status(identity
        ? "Ready. Choose a style and render a variation."
        : "Audio ready. This browser could not verify the source for saving variation settings.", "success");
    }
  } catch (error) {
    status(error.message || "Could not decode this WAV.", "error");
  } finally {
    song.loading = false;
    sync();
  }
}

function applySongVariation(variation) {
  stop();
  song.pendingVariation = null;
  song.style = variation.settings.style;
  ui.intensity.value = variation.settings.intensity;
  song.result = null;
  song.sectionPreview = null;
  song.sectionClips = null;
  song.mode = "original";
  ui.handoff.hidden = true;
  previewStatus("");
  refreshLevelMatch();
  status("Variation settings opened. Render to hear the result.", "success");
}

async function openSongVariation(file) {
  if (!file || song.loading || song.busy) return;
  song.loading = true;
  let needsSource = false;
  sync();
  try {
    if (file.size > MAX_VARIATION_BYTES) throw new Error("Choose a settings file no larger than 64 KiB.");
    const variation = parseSongVariation(await file.text());
    if (!globalThis.crypto?.subtle) {
      throw new Error("Source verification is unavailable here. Open Song Mutator over HTTPS or localhost.");
    }
    if (matchesSongSource(song.sourceIdentity, variation.sources[0])) {
      applySongVariation(variation);
    } else {
      song.pendingVariation = variation;
      needsSource = true;
      status("Settings read. Choose the original WAV above to reopen the variation.");
    }
  } catch (error) {
    status(error.message || "Could not open the variation settings.", "error");
  } finally {
    song.loading = false;
    sync();
    if (needsSource) ui.file.focus();
  }
}

function downloadSongFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

function saveSongVariation() {
  if (ui.saveVariation.disabled) return;
  const intensity = Number(ui.intensity.value);
  const settings = createSongVariation(song.style, intensity, song.sourceIdentity);
  const name = `${song.fileName.replace(/\.wav$/i, "")}_${song.style}_${intensity}.mutator.json`;
  try {
    downloadSongFile(new Blob([JSON.stringify(settings, null, 2) + "\n"], { type: "application/json" }), name);
    status("Variation settings download started. Keep your original WAV to reopen them.", "success");
  } catch {
    status("Could not download the variation settings.", "error");
  }
}

function impulse(ctx, seconds, decay, seed) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let x = seed >>> 0;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; data[i] = (x / 2147483648 - 1) * Math.pow(1 - i / length, decay); }
  }
  return buffer;
}
function distortionCurve(amount) {
  const curve = new Float32Array(4096), drive = 1 + amount * 20, normal = Math.tanh(drive);
  for (let i = 0; i < curve.length; i++) { const x = i * 2 / (curve.length - 1) - 1; curve[i] = Math.tanh(x * drive) / normal; }
  return curve;
}
async function renderSong(sourceBuffer, style, intensity, { fadeWetEnd = true } = {}) {
  const t = Math.max(0, Math.min(1, intensity / 100));
  const ctx = new OfflineAudioContext(2, sourceBuffer.length, sourceBuffer.sampleRate);
  const source = ctx.createBufferSource(); source.buffer = sourceBuffer;
  const dry = ctx.createGain(); dry.gain.value = 1 - t * (style === "ambient" ? .5 : style === "trashed" ? .8 : .36);
  source.connect(dry).connect(ctx.destination);
  if (t > 0) {
    const wet = ctx.createGain(); wet.gain.setValueAtTime(t * (style === "trashed" ? .9 : .65), 0);
    // Fade only the effect bus at the boundary; the original-length dry song remains intact.
    if (fadeWetEnd) {
      const fade = Math.min(.08, sourceBuffer.duration / 2);
      wet.gain.setValueAtTime(wet.gain.value, Math.max(0, sourceBuffer.duration - fade));
      wet.gain.linearRampToValueAtTime(0, sourceBuffer.duration);
    }
    wet.connect(ctx.destination);
    const filter = ctx.createBiquadFilter(); filter.type = style === "ghostly" ? "bandpass" : "lowpass";
    filter.frequency.value = style === "ambient" ? 2700 - t * 1100 : style === "ghostly" ? 1400 : style === "trashed" ? 7000 - t * 3000 : 6500 - t * 2400;
    filter.Q.value = style === "ghostly" ? .65 : .35;
    source.connect(filter);
    let output = filter;
    if (style === "trashed") {
      const shaper = ctx.createWaveShaper(); shaper.curve = distortionCurve(t); shaper.oversample = "2x"; output.connect(shaper); output = shaper;
    }
    const directWet = ctx.createGain(); directWet.gain.value = style === "ambient" ? .18 : style === "trashed" ? .85 : .3;
    output.connect(directWet).connect(wet);
    const delay = ctx.createDelay(2), feedback = ctx.createGain(), delayGain = ctx.createGain();
    delay.delayTime.value = style === "ambient" ? .47 : style === "ghostly" ? .31 : style === "trashed" ? .12 : .27;
    feedback.gain.value = (style === "ambient" ? .44 : style === "trashed" ? .18 : .32) * t;
    delayGain.gain.value = style === "trashed" ? .25 : .55;
    output.connect(delay); delay.connect(feedback).connect(delay); delay.connect(delayGain).connect(wet);
    if (style === "dreamlike" || style === "ghostly") {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = style === "ghostly" ? .43 : .17; depth.gain.value = (style === "ghostly" ? .012 : .006) * t;
      lfo.connect(depth).connect(delay.delayTime); lfo.start();
    }
    if (style !== "trashed") {
      const convolver = ctx.createConvolver();
      convolver.buffer = impulse(ctx, style === "ambient" ? 3.2 : style === "ghostly" ? 2.3 : 1.8, style === "ambient" ? 2 : 3, 1942);
      const reverbGain = ctx.createGain(); reverbGain.gain.value = style === "ambient" ? .9 : .65;
      output.connect(convolver).connect(reverbGain).connect(wet);
    }
  }
  source.start();
  const rendered = await ctx.startRendering();
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) { const data = rendered.getChannelData(ch); for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i])); }
  const gain = peak > .98 ? .98 / peak : 1;
  for (let ch = 0; ch < 2; ch++) { const data = rendered.getChannelData(ch); for (let i = 0; i < data.length; i++) data[i] = Math.max(-8388608, Math.min(8388607, Math.round(data[i] * gain * 8388608))) / 8388608; }
  return { buffer: rendered, gain };
}
function encodeSongWav(buffer) {
  const bytes = buffer.length * 6, data = new ArrayBuffer(44 + bytes), view = new DataView(data);
  const ascii = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  ascii(0, "RIFF"); view.setUint32(4, bytes + 36, true); ascii(8, "WAVE"); ascii(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * 6, true); view.setUint16(32, 6, true); view.setUint16(34, 24, true); ascii(36, "data"); view.setUint32(40, bytes, true);
  let offset = 44; const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  for (let i = 0; i < buffer.length; i++) {
    let v = Math.max(-8388608, Math.min(8388607, Math.round(left[i] * 8388608)));
    view.setUint8(offset++, v & 255); view.setUint8(offset++, (v >> 8) & 255); view.setUint8(offset++, (v >> 16) & 255);
    v = Math.max(-8388608, Math.min(8388607, Math.round(right[i] * 8388608)));
    view.setUint8(offset++, v & 255); view.setUint8(offset++, (v >> 8) & 255); view.setUint8(offset++, (v >> 16) & 255);
  }
  return new Blob([data], { type: "audio/wav" });
}
async function render(kind = "full") {
  if (!song.source || song.busy || song.loading || song.pendingVariation) return;
  const section = kind === "section" ? song.section : null;
  if (kind === "section" && !section) return;
  stop(false);
  song.busy = kind;
  song.cancelled = false;
  ui.cancel.disabled = ui.cancelPreview.disabled = false;
  const { source, style } = song;
  const intensity = Number(ui.intensity.value);
  const report = section ? previewStatus : status;
  report(section ? "Rendering the selected passage…" : "Rendering the full song locally. This can take a moment…");
  sync();
  await new Promise(resolve => setTimeout(resolve, 30));
  try {
    if (song.cancelled) return;
    const renderStart = section ? Math.max(0, section.start - SECTION_PREROLL_SECONDS * source.sampleRate) : 0;
    const input = section ? copySection(source, { start: renderStart, end: section.end }) : source;
    const result = await renderSong(input, style, intensity, { fadeWetEnd: !section || section.end === source.length });
    if (song.cancelled) return;
    song.sectionClips = null;
    if (section) {
      song.sectionPreview = copySection(result.buffer, { start: section.start - renderStart, end: input.length }, true);
      song.loop = true;
      song.offset = auditionRange().start;
      report("Section preview ready. Press Play to compare.", "success");
    } else {
      song.result = result.buffer;
      song.renderedStyle = style;
      song.renderedIntensity = intensity;
      song.sectionPreview = null;
      previewStatus("");
      report(`Variation ready.${result.gain < 1 ? ` Peak protection reduced output by ${(20 * Math.log10(result.gain)).toFixed(1)} dB.` : ""} Full-track playback uses the 24-bit WAV audio.`, "success");
    }
    song.mode = "mutated";
    refreshLevelMatch();
  } catch (error) {
    console.error(error);
    report(section ? "Section render failed. Try a shorter passage." : "Render failed. Try a shorter WAV or a browser with more available memory.", "error");
  } finally {
    if (song.cancelled) report("Render cancelled. Any previous render is still available.");
    song.busy = "";
    sync();
  }
}

function cancelRender() {
  song.cancelled = true;
  ui.cancel.disabled = ui.cancelPreview.disabled = true;
  const report = song.busy === "section" ? previewStatus : status;
  report("Cancelling. Waiting for the browser to finish the current audio render…");
}
ui.file.addEventListener("change", () => { const file = ui.file.files[0]; ui.file.value = ""; loadFile(file); });
ui.saveVariation.addEventListener("click", saveSongVariation);
ui.openVariation.addEventListener("click", () => ui.variationFile.click());
ui.variationFile.addEventListener("change", () => {
  const file = ui.variationFile.files[0];
  ui.variationFile.value = "";
  openSongVariation(file);
});
ui.discardOpen.addEventListener("click", () => {
  song.pendingVariation = null;
  status(song.source ? "Opening cancelled. Your current song is still loaded." : "Choose a stereo WAV to begin.");
  sync();
  ui.openVariation.focus();
});
styleButtons.forEach(button => button.addEventListener("click", () => {
  if (song.style === button.dataset.style) return;
  song.style = button.dataset.style;
  invalidate();
}));
ui.intensity.addEventListener("input", invalidate);
ui.render.addEventListener("click", () => render());
ui.previewSection.addEventListener("click", () => render("section"));
ui.cancel.addEventListener("click", cancelRender);
ui.cancelPreview.addEventListener("click", cancelRender);
ui.original.addEventListener("click", () => compare("original")); ui.mutated.addEventListener("click", () => compare("mutated"));
ui.play.addEventListener("click", () => play().catch(reportPlaybackError));
ui.stop.addEventListener("click", () => stop());
ui.seek.addEventListener("input", () => {
  const fraction = Number(ui.seek.value) / 1000;
  const { start, end } = auditionRange();
  const wasPlaying = song.playing;
  stop(false);
  song.offset = start + fraction * (end - start);
  restartPlayback(wasPlaying).catch(reportPlaybackError);
});
ui.sectionStart.addEventListener("change", updateSection);
ui.sectionEnd.addEventListener("change", updateSection);
ui.sectionFromPlayhead.addEventListener("click", () => {
  const start = Math.min(position(), song.source.duration - 1 / song.source.sampleRate);
  setSectionInputs(start, Math.min(song.source.duration, start + DEFAULT_SECTION_SECONDS));
  updateSection();
});
ui.loop.addEventListener("change", () => {
  if (!song.section) return;
  const enabled = ui.loop.checked;
  const wasPlaying = song.playing;
  stop(false);
  song.loop = enabled;
  const { start, end } = auditionRange();
  if (song.offset < start || song.offset >= end) song.offset = start;
  refreshLevelMatch();
  restartPlayback(wasPlaying).catch(reportPlaybackError);
});
ui.fullPlayback.addEventListener("click", () => {
  const wasPlaying = song.playing;
  stop(false);
  song.loop = false;
  song.sectionPreview = null;
  song.sectionClips = null;
  if (!song.result) song.mode = "original";
  previewStatus("");
  refreshLevelMatch();
  restartPlayback(wasPlaying).catch(reportPlaybackError);
});
ui.levelMatch.addEventListener("change", () => {
  refreshLevelMatch();
  applyComparisonGains();
});
ui.export.addEventListener("click", () => {
  if (ui.export.disabled) return;
  try {
    const name = `${song.fileName.replace(/\.wav$/i, "")}_${song.renderedStyle}_${song.renderedIntensity}.wav`;
    downloadSongFile(encodeSongWav(song.result), name);
    ui.handoff.hidden = false;
  } catch (error) {
    console.error(error);
    status("WAV export failed. Try a shorter track.", "error");
  }
});
sync();
