"use strict";

// Version 1 of the effects chain is retained for saved variations.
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
async function renderOriginalSong(sourceBuffer, style, intensity, { fadeWetEnd = true } = {}) {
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
  return finalizeSongRender(rendered);
}

function finalizeSongRender(rendered) {
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) { const data = rendered.getChannelData(ch); for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i])); }
  const gain = peak > .98 ? .98 / peak : 1;
  for (let ch = 0; ch < 2; ch++) { const data = rendered.getChannelData(ch); for (let i = 0; i < data.length; i++) data[i] = Math.max(-8388608, Math.min(8388607, Math.round(data[i] * gain * 8388608))) / 8388608; }
  return { buffer: rendered, gain };
}

function songFilter(ctx, input, type, frequency, q = Math.SQRT1_2) {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = Math.min(frequency, ctx.sampleRate * .45);
  filter.Q.value = q;
  return input.connect(filter);
}

function songGain(ctx, input, amount) {
  const node = ctx.createGain();
  node.gain.value = amount;
  return input.connect(node);
}

function songDelay(ctx, input, seconds) {
  const delay = ctx.createDelay(.8);
  delay.delayTime.value = seconds;
  return input.connect(delay);
}

function modulateSongDelay(ctx, delay, rate, depth, timeOrigin) {
  const oscillator = ctx.createOscillator();
  const phase = 2 * Math.PI * rate * timeOrigin;
  if (phase) {
    oscillator.setPeriodicWave(ctx.createPeriodicWave([0, Math.sin(phase)], [0, Math.cos(phase)]));
  }
  oscillator.frequency.value = rate;
  songGain(ctx, oscillator, depth).connect(delay.delayTime);
  oscillator.start();
}

function dreamlikeEffects(ctx, source, wet, amount, timeOrigin) {
  const bright = songFilter(ctx, songFilter(ctx, source, "highpass", 190), "lowpass", 8200);
  const channels = bright.connect(ctx.createChannelSplitter(2));
  const chorus = ctx.createChannelMerger(2);
  for (const [channel, delayMs, rate, depthMs] of [[0, 17, .24, 2.8], [1, 25, .31, 4.1]]) {
    const delay = ctx.createDelay(.05);
    delay.delayTime.value = delayMs / 1000;
    channels.connect(delay, channel);
    modulateSongDelay(ctx, delay, rate, amount * depthMs / 1000, timeOrigin);
    delay.connect(chorus, 0, channel);
  }
  songGain(ctx, chorus, .72).connect(wet);
  const room = ctx.createConvolver();
  room.buffer = impulse(ctx, .85, 3.2, 519);
  chorus.connect(room);
  songGain(ctx, room, .33).connect(wet);
}

function ambientEffects(ctx, source, wet, amount) {
  const soft = songFilter(ctx, songFilter(ctx, source, "highpass", 100), "lowpass", 3000 - amount * 1600);
  const preDelay = songDelay(ctx, soft, .075 + .045 * amount);
  const hall = ctx.createConvolver();
  const decay = 4.5;
  const response = impulse(ctx, decay, 2, 2819);
  // Fade in the impulse so the room blooms around attacks instead of adding a sharp reflection.
  const attackFrames = Math.round(ctx.sampleRate * .24);
  for (let channel = 0; channel < 2; channel++) {
    const samples = response.getChannelData(channel);
    for (let i = 0; i < attackFrames; i++) samples[i] *= Math.sin(i / attackFrames * Math.PI / 2);
  }
  hall.buffer = response;
  preDelay.connect(hall);
  songGain(ctx, songFilter(ctx, hall, "lowpass", 2100), 2.1).connect(wet);
}

function ghostlyEffects(ctx, source, wet, amount, timeOrigin) {
  const band = songFilter(ctx, source, "bandpass", 1250 - 400 * amount, 2.6);
  const echo = songDelay(ctx, band, .29);
  modulateSongDelay(ctx, echo, .53, .014 * amount, timeOrigin);
  modulateSongDelay(ctx, echo, 2.37, .007 * amount, timeOrigin);
  songGain(ctx, songFilter(ctx, echo, "lowpass", 1750), .32 + .24 * amount).connect(echo);
  const late = songDelay(ctx, echo, .23);
  modulateSongDelay(ctx, late, .89, .024 * amount, timeOrigin);
  songGain(ctx, echo, 1.2).connect(wet);
  songGain(ctx, late, .78).connect(wet);
}

function trashedEffects(ctx, source, wet, amount, timeOrigin) {
  const band = songFilter(ctx, songFilter(ctx, source, "highpass", 55 + 120 * amount), "lowpass", 7900 - 2800 * amount);
  const drive = ctx.createWaveShaper();
  drive.curve = distortionCurve(amount * 1.4);
  drive.oversample = "2x";
  band.connect(drive);
  const clipped = songFilter(ctx, drive, "lowpass", 6500 - 2600 * amount);
  songGain(ctx, clipped, .8).connect(wet);

  // A square-wave gate chops a parallel band into short, abrasive bursts.
  const gated = songGain(ctx, songFilter(ctx, drive, "bandpass", 2200, 1.8), .5);
  const gate = ctx.createOscillator();
  const rate = 12 + 19 * amount;
  const phase = 2 * Math.PI * rate * timeOrigin;
  const real = new Float32Array(16);
  const imaginary = new Float32Array(16);
  for (let harmonic = 1; harmonic < real.length; harmonic += 2) {
    real[harmonic] = Math.sin(harmonic * phase) / harmonic;
    imaginary[harmonic] = Math.cos(harmonic * phase) / harmonic;
  }
  gate.setPeriodicWave(ctx.createPeriodicWave(real, imaginary));
  gate.frequency.value = rate;
  songGain(ctx, gate, .5).connect(gated.gain);
  gate.start();
  songGain(ctx, gated, .9 * amount).connect(wet);
}

const TUNED_SONG_STYLES = {
  dreamlike: { effects: dreamlikeEffects, dryReduction: .28, wetGain: .85 },
  ambient: { effects: ambientEffects, dryReduction: .92, wetGain: 1.3 },
  ghostly: { effects: ghostlyEffects, dryReduction: .6, wetGain: 1.35 },
  trashed: { effects: trashedEffects, dryReduction: .94, wetGain: .42 },
};

async function renderSong(sourceBuffer, style, intensity, options = {}) {
  const { settingsVersion = SONG_SETTINGS_VERSION, fadeWetEnd = true, timeOrigin = 0 } = options;
  if (settingsVersion === ORIGINAL_SONG_SETTINGS_VERSION) {
    return renderOriginalSong(sourceBuffer, style, intensity, { fadeWetEnd });
  }
  const amount = Math.max(0, Math.min(1, intensity / 100));
  const ctx = new OfflineAudioContext(2, sourceBuffer.length, sourceBuffer.sampleRate);
  const source = ctx.createBufferSource();
  source.buffer = sourceBuffer;
  const { effects, dryReduction, wetGain } = TUNED_SONG_STYLES[style];
  const mix = Math.pow(amount, 1.35);
  songGain(ctx, source, 1 - mix * dryReduction).connect(ctx.destination);
  if (amount > 0) {
    const wet = ctx.createGain();
    wet.gain.setValueAtTime(mix * wetGain, 0);
    if (fadeWetEnd) {
      const end = sourceBuffer.duration;
      wet.gain.setValueAtTime(mix * wetGain, end - Math.min(.12, end / 2));
      wet.gain.linearRampToValueAtTime(0, end);
    }
    wet.connect(ctx.destination);
    effects(ctx, source, wet, amount, timeOrigin);
  }
  source.start();
  return finalizeSongRender(await ctx.startRendering());
}
