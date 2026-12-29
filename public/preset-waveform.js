// Both editions keep the original file for verification and slice only for analysis.
function passageFrames(buffer, { start, end }) {
  const first = Math.round(start * buffer.sampleRate);
  const last = Math.min(buffer.length, Math.round(end * buffer.sampleRate));
  return { first, last };
}

export function analysisBuffer(buffer, passage) {
  if (!passage) return buffer;
  const { first, last } = passageFrames(buffer, passage);
  const { sampleRate, numberOfChannels } = buffer;
  const clip = new AudioBuffer({ numberOfChannels, sampleRate, length: last - first });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    clip.copyToChannel(buffer.getChannelData(channel).subarray(first, last), channel);
  }
  return clip;
}

// Paint the audio once per load. Selection and playhead are separate overlays.
function drawPeaks(canvas, buffer) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#ffb9b4";
  for (let x = 0; x < width; x++) {
    const from = Math.floor(x * buffer.length / width);
    const to = Math.max(from + 1, Math.floor((x + 1) * buffer.length / width));
    let min = 0;
    let max = 0;
    for (const data of channels) {
      for (let i = from; i < to; i++) {
        min = Math.min(min, data[i]);
        max = Math.max(max, data[i]);
      }
    }
    const scale = height * .44;
    context.fillRect(x, height / 2 - max * scale, 1, Math.max(2, (max - min) * scale));
  }
}

const seconds = value => String(Number(value.toFixed(3)));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function mountWaveform({ createAudioContext, updateStatus, onValidityChange }) {
  const find = id => document.getElementById(id);
  const canvas = find("waveform");
  const selection = find("passage-region");
  const head = find("passage-head");
  const fieldset = find("analysis-passage");
  const start = find("passage-start");
  const end = find("passage-end");
  const whole = find("whole-audio");
  const note = find("passage-note");
  const play = find("play-toggle");
  const loop = find("passage-loop");
  const seek = document.querySelector(".pm-seek");
  const time = find("playback-time");
  let buffer;
  let passage = null;
  let invalid = false;
  let source;
  let started = false;
  let frame;
  let drag;

  function position(offset) {
    head.style.left = 100 * offset / buffer.duration + "%";
    if (!seek.matches(":active")) seek.value = String(offset);
    time.textContent = offset.toFixed(2) + " / " + buffer.duration.toFixed(2) + " s";
  }

  function stop() {
    cancelAnimationFrame(frame);
    if (source) {
      source.onended = null;
      if (started) source.stop();
      source.disconnect();
      source = null;
      started = false;
    }
    play.textContent = passage ? "Play selection" : "Play source";
    if (buffer) position(passage?.start ?? 0);
  }

  async function preview(offset = passage?.start ?? 0) {
    if (!buffer || invalid || fieldset.disabled) return;
    stop();
    const left = passage?.start ?? 0;
    const right = passage?.end ?? buffer.duration;
    if (offset < left || offset >= right) offset = left;
    let node;
    try {
      const context = createAudioContext();
      node = context.createBufferSource();
      source = node;
      node.buffer = buffer;
      node.loop = loop.checked;
      node.loopStart = left;
      node.loopEnd = right;
      node.connect(context.destination);
      node.onended = stop;
      play.textContent = "Stop";
      if (context.state === "suspended") await context.resume();
      if (source !== node) return;
      const at = context.currentTime;
      if (node.loop) node.start(at, offset);
      else node.start(at, offset, right - offset);
      started = true;
      function tick() {
        const elapsed = offset + context.currentTime - at;
        position(node.loop ? left + (elapsed - left) % (right - left) : Math.min(right, elapsed));
        frame = requestAnimationFrame(tick);
      }
      tick();
    } catch {
      if (node && source !== node) return;
      stop();
      updateStatus("Could not start audio playback.");
    }
  }

  function validate(range) {
    if (!Number.isFinite(range.start) || !Number.isFinite(range.end) ||
        range.start < 0 || range.end <= range.start || range.start >= buffer.duration ||
        range.end > Math.max(buffer.duration, Number(seconds(buffer.duration)))) {
      return "Enter a start and a later end within the clip.";
    }
    const { first, last } = passageFrames(buffer, range);
    return last - first < 32 ? "Choose a longer passage." : "";
  }

  function refresh() {
    const empty = !start.value && !end.value && !start.validity.badInput && !end.validity.badInput;
    const range = { start: start.valueAsNumber, end: end.valueAsNumber };
    const error = empty ? "" : validate(range);
    passage = empty || error ? null : { start: range.start, end: Math.min(buffer.duration, range.end) };
    for (const field of [start, end]) {
      field.setCustomValidity(error);
      field.setAttribute("aria-invalid", String(Boolean(error)));
    }
    seek.min = String(passage?.start ?? 0);
    seek.max = String(passage?.end ?? buffer.duration);
    stop();
    selection.hidden = !passage;
    whole.disabled = empty;
    if (passage) {
      selection.style.left = 100 * passage.start / buffer.duration + "%";
      selection.style.right = 100 * (1 - passage.end / buffer.duration) + "%";
    }
    const length = passage ? passage.end - passage.start : buffer.duration;
    note.textContent = error || (passage ? "selection" : "whole clip") + " · " + seconds(length) + " s";
    if (invalid !== Boolean(error)) {
      invalid = Boolean(error);
      onValidityChange();
    }
  }

  function setPassage(range) {
    if (range && validate(range)) throw new Error("The saved passage is invalid for this audio.");
    start.value = range?.start ?? "";
    end.value = range?.end ?? "";
    refresh();
  }

  function load(next) {
    drag = null;
    buffer = next;
    drawPeaks(canvas, buffer);
    find("waveform-drop-zone").classList.add("has-waveform");
    find("waveform-drop-cta").hidden = true;
    find("waveform-empty-note").hidden = true;
    fieldset.hidden = false;
    start.placeholder = "0";
    end.placeholder = seconds(buffer.duration);
    start.max = end.max = String(Math.max(buffer.duration, Number(end.placeholder)));
    loop.checked = false;
    setPassage(null);
  }

  function action(x, width) {
    if (!passage) return "draw";
    const a = passage.start / buffer.duration * width;
    const b = passage.end / buffer.duration * width;
    if (Math.min(Math.abs(a - x), Math.abs(b - x)) <= 12) return x < (a + b) / 2 ? "start" : "end";
    return x > a && x < b ? "move" : "draw";
  }

  function pointerTime(x, width) {
    return clamp(Number(seconds(x / width * buffer.duration)), 0, buffer.duration);
  }

  canvas.addEventListener("pointerdown", event => {
    if (!buffer || fieldset.disabled || event.button !== 0 || !event.isPrimary || drag) return;
    const { left, width } = canvas.getBoundingClientRect();
    const x = event.clientX - left;
    drag = { id: event.pointerId, left, width, x, anchor: pointerTime(x, width), action: action(x, width),
      passage, start: start.value, end: end.value };
    canvas.setPointerCapture(event.pointerId);
  });

  function move(event) {
    if (!buffer || fieldset.disabled) return;
    if (!drag) {
      const rect = canvas.getBoundingClientRect();
      const mode = action(event.clientX - rect.left, rect.width);
      canvas.style.cursor = mode === "draw" ? "crosshair" : mode === "move" ? "grab" : "ew-resize";
      return;
    }
    if (drag.id !== event.pointerId) return;
    const x = event.clientX - drag.left;
    if (!drag.moved && Math.abs(x - drag.x) < 4) return;
    drag.moved = true;
    const t = pointerTime(x, drag.width);
    const old = drag.passage;
    let range;
    if (drag.action === "move") {
      const length = old.end - old.start;
      const first = clamp(Number(seconds(old.start + t - drag.anchor)), 0, buffer.duration - length);
      range = { start: Number(first.toFixed(9)), end: Math.min(buffer.duration, Number((first + length).toFixed(9))) };
    } else {
      const fixed = drag.action === "start" ? old.end : drag.action === "end" ? old.start : drag.anchor;
      range = { start: Math.min(t, fixed), end: Math.max(t, fixed) };
    }
    if (!validate(range)) setPassage(range);
  }

  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    move(event);
    const finished = drag;
    drag = null;
    if (finished.moved) fieldset.dispatchEvent(new Event("change", { bubbles: true }));
    else preview(finished.anchor);
  });
  function cancelDrag() {
    if (!drag) return;
    start.value = drag.start;
    end.value = drag.end;
    drag = null;
    refresh();
  }
  canvas.addEventListener("lostpointercapture", cancelDrag);
  canvas.addEventListener("pointercancel", cancelDrag);
  for (const field of [start, end]) field.addEventListener("input", refresh);
  whole.addEventListener("click", () => setPassage(null));
  play.addEventListener("click", () => source ? stop() : preview());
  loop.addEventListener("change", () => { if (source) preview(); });
  seek.addEventListener("change", () => preview(seek.valueAsNumber));

  return {
    load, setPassage, getPassage: () => passage,
    get invalid() { return invalid; },
    setBusy(busy) {
      fieldset.disabled = busy;
      if (busy) cancelDrag();
      play.disabled = seek.disabled = loop.disabled = busy || invalid || !buffer;
    },
  };
}
