const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));

export function downmix(buffer) {
  const mono = new Float32Array(buffer.length);
  let strongest = null;
  let strongestEnergy = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    let energy = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      mono[i] += data[i] / buffer.numberOfChannels;
      energy += data[i] * data[i];
    }
    if (energy > strongestEnergy) {
      strongest = data;
      strongestEnergy = energy;
    }
  }
  // A side-heavy stereo signal can disappear in the arithmetic mono sum.
  const monoEnergy = mono.reduce((sum, value) => sum + value * value, 0);
  return strongest && monoEnergy < strongestEnergy * 0.05 ? strongest.slice() : mono;
}

function spectrum(data, start, end, sampleRate) {
  const size = Math.min(1024, end - start);
  let magnitudeSum = 0;
  let weightedSum = 0;
  let geometricLogSum = 0;
  let bins = 0;
  for (let bin = 1; bin < size / 2; bin += 1) {
    let real = 0;
    let imaginary = 0;
    for (let n = 0; n < size; n += 1) {
      const sample = data[start + n] * (0.5 - 0.5 * Math.cos(2 * Math.PI * n / (size - 1)));
      const phase = 2 * Math.PI * bin * n / size;
      real += sample * Math.cos(phase);
      imaginary -= sample * Math.sin(phase);
    }
    const magnitude = Math.hypot(real, imaginary);
    magnitudeSum += magnitude;
    weightedSum += magnitude * bin * sampleRate / size;
    geometricLogSum += Math.log(Math.max(1e-12, magnitude));
    bins += 1;
  }
  if (magnitudeSum < 1e-9 || !bins) return { centroidHz: 0, flatness: 0 };
  return {
    centroidHz: weightedSum / magnitudeSum,
    flatness: clamp(Math.exp(geometricLogSum / bins) / (magnitudeSum / bins)),
  };
}

function estimatePitch(data, sampleRate) {
  const size = Math.min(8192, data.length);
  if (size < 256) return { pitchHz: 0, pitchConfidence: 0 };
  let bestStart = 0;
  let bestEnergy = 0;
  for (let frame = 0; frame <= 16; frame += 1) {
    const start = Math.floor((data.length - size) * frame / 16);
    let energy = 0;
    for (let i = start; i < start + size; i += 1) energy += data[i] * data[i];
    if (energy > bestEnergy) { bestEnergy = energy; bestStart = start; }
  }
  const window = data.slice(bestStart, bestStart + size);
  const mean = window.reduce((sum, value) => sum + value, 0) / size;
  for (let i = 0; i < size; i += 1) window[i] -= mean;
  const minimumLag = Math.max(2, Math.floor(sampleRate / 1200));
  const maximumLag = Math.min(size / 2, Math.ceil(sampleRate / 40));
  const correlations = new Float64Array(maximumLag + 2);
  for (let lag = minimumLag - 1; lag <= maximumLag + 1; lag += 1) {
    let cross = 0, left = 0, right = 0;
    for (let i = 0; i < size - lag; i += 1) {
      cross += window[i] * window[i + lag];
      left += window[i] * window[i];
      right += window[i + lag] * window[i + lag];
    }
    correlations[lag] = cross / Math.max(1e-12, Math.sqrt(left * right));
  }
  for (let lag = minimumLag; lag <= maximumLag; lag += 1) {
    const confidence = correlations[lag];
    if (confidence < 0.85 || confidence < correlations[lag - 1] || confidence < correlations[lag + 1]) continue;
    const denominator = correlations[lag - 1] - 2 * confidence + correlations[lag + 1];
    const correction = denominator ? 0.5 * (correlations[lag - 1] - correlations[lag + 1]) / denominator : 0;
    return { pitchHz: sampleRate / (lag + clamp(correction, -0.5, 0.5)), pitchConfidence: confidence };
  }
  return { pitchHz: 0, pitchConfidence: 0 };
}

function stereoWidth(buffer) {
  if (buffer.numberOfChannels < 2) return 0;
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  let difference = 0, total = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    difference += Math.abs(left[i] - right[i]);
    total += Math.abs(left[i]) + Math.abs(right[i]);
  }
  return total ? clamp(difference / total) : 0;
}

export function analyzeAudio(buffer, version = 2) {
  const mono = downmix(buffer);
  if (!mono.length) throw new Error("This audio file has no samples.");
  let energy = 0, peak = 0, crossings = 0;
  for (let i = 0; i < mono.length; i += 1) {
    const sample = mono[i];
    if (!Number.isFinite(sample)) throw new Error("This audio file contains invalid samples.");
    energy += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
    if (i && (mono[i - 1] < 0) !== (sample < 0)) crossings += 1;
  }
  const rms = Math.sqrt(energy / mono.length);
  if (rms < 1e-5 || peak < 1e-4) throw new Error("This file is silent or too quiet to analyze. Choose a sound with audible content.");

  const threshold = Math.max(1e-5, peak * 0.005);
  let first = 0, last = mono.length - 1;
  while (first < last && Math.abs(mono[first]) < threshold) first += 1;
  while (last > first && Math.abs(mono[last]) < threshold) last -= 1;
  const active = mono.subarray(first, last + 1);
  if (version !== 1) {
    crossings = 0;
    for (let i = 1; i < active.length; i++) {
      if ((active[i - 1] < 0) !== (active[i] < 0)) crossings++;
    }
  }
  const envelope = [], spectra = [];
  const frameSize = Math.max(32, Math.ceil(active.length / 64));
  for (let start = 0; start < active.length; start += frameSize) {
    const end = Math.min(active.length, start + frameSize);
    let sum = 0;
    for (let i = start; i < end; i += 1) sum += Math.abs(active[i]);
    const amplitude = sum / (end - start);
    envelope.push(amplitude);
    if (amplitude > rms * 0.02) spectra.push(version === 1 ? spectrum(active, start, end, buffer.sampleRate) : frameSpectrum(active, start, end, buffer.sampleRate));
  }
  const maximum = Math.max(...envelope);
  const attackFrame = envelope.indexOf(maximum);
  const tail = envelope.slice(Math.floor(envelope.length * 0.65));
  const mean = envelope.reduce((sum, value) => sum + value, 0) / envelope.length;
  const average = key => spectra.reduce((sum, frame) => sum + frame[key], 0) / Math.max(1, spectra.length);
  return {
    rms, peak,
    zeroCrossRate: crossings / active.length,
    onsetRatio: version === 1 ? attackFrame / Math.max(1, envelope.length - 1) : initialRise(active, buffer.sampleRate),
    sustainRatio: tail.reduce((sum, value) => sum + value, 0) / Math.max(1, tail.length) / maximum,
    movement: envelope.reduce((sum, value) => sum + Math.abs(value - mean), 0) / envelope.length / mean,
    centroidHz: average("centroidHz"),
    flatness: average("flatness"),
    stereoWidth: version === 1 ? stereoWidth(buffer) : balancedWidth(buffer),
    ...estimatePitch(active, buffer.sampleRate),
    duration: active.length / buffer.sampleRate,
  };
}

// Analysis v2. Keep the original frame peak, width and DFT for old recipes.
export const ANALYSIS_RATE = 44100;
export function decodeSource(bytes) {
  return new OfflineAudioContext(1, 1, ANALYSIS_RATE).decodeAudioData(bytes);
}

// First sustained rise, in seconds relative to the mapper’s 2.4 s attack range.
// Stop at the first plateau so later notes cannot move an earlier attack.
function initialRise(data, rate) {
  const size = Math.round(rate * .01);
  const levels = [];
  let peak = 0;
  let lastRise = 0;
  for (let start = 0; start + size <= Math.min(data.length, rate * 2.5); start += size) {
    let energy = 0;
    for (let i = start; i < start + size; i++) energy += data[i] ** 2;
    const level = Math.sqrt(energy / size);
    levels.push(level);
    if (level > peak * 1.02) {
      peak = level;
      lastRise = levels.length - 1;
    }
    if (levels.length - lastRise >= 6) break;
  }
  const rise = levels.findIndex(level => level >= peak * .9);
  return clamp(Math.max(0, rise) * size / rate / 2.4);
}

function balancedWidth(buffer) {
  if (buffer.numberOfChannels < 2) return 0;
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  let ll = 0, rr = 0, lr = 0;
  for (let i = 0; i < buffer.length; i++) {
    ll += l[i] ** 2;
    rr += r[i] ** 2;
    lr += l[i] * r[i];
  }
  if (!ll || !rr) return 0;
  const correlation = clamp(lr / Math.sqrt(ll * rr), -1, 1);
  return clamp(Math.sqrt((1 - correlation) * .5) * 2 * Math.sqrt(ll * rr) / (ll + rr));
}

// A centered, windowed FFT per active frame. Zero pad short frames.
function frameSpectrum(data, start, end, rate) {
  const n = 1024;
  const length = Math.min(end - start, n);
  const offset = start + Math.floor((end - start - length) / 2);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < length; i++) {
    re[i] = data[offset + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / Math.max(1, length - 1)));
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let step = 2; step <= n; step *= 2) {
    for (let j = 0; j < step / 2; j++) {
      const cos = Math.cos(-2 * Math.PI * j / step), sin = Math.sin(-2 * Math.PI * j / step);
      for (let i = j; i < n; i += step) {
        const k = i + step / 2;
        const x = re[k] * cos - im[k] * sin, y = re[k] * sin + im[k] * cos;
        re[k] = re[i] - x;
        im[k] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
  let sum = 0, weighted = 0, log = 0;
  for (let i = 1; i < n / 2; i++) {
    const magnitude = Math.hypot(re[i], im[i]);
    sum += magnitude;
    weighted += magnitude * i * rate / n;
    log += Math.log(Math.max(1e-12, magnitude));
  }
  const bins = n / 2 - 1;
  return sum < 1e-9 ? { centroidHz: 0, flatness: 0 }
    : { centroidHz: weighted / sum, flatness: clamp(Math.exp(log / bins) * bins / sum) };
}

const limits = {
  rms: 100, peak: 100, zeroCrossRate: 1, onsetRatio: 1, sustainRatio: 1.00001,
  movement: 2.00001, centroidHz: ANALYSIS_RATE / 2, flatness: 1, stereoWidth: 1,
  pitchHz: 1300, pitchConfidence: 1.00001, duration: 1e6,
};

export function readAnalysis(snapshot, passage) {
  if (snapshot?.version !== 2 || snapshot.rate !== ANALYSIS_RATE || !snapshot.features) {
    throw new Error("Unsupported audio analysis. Choose another settings file.");
  }
  const features = {};
  for (const [key, max] of Object.entries(limits)) {
    const value = snapshot.features[key];
    if (!Number.isFinite(value) || value < 0 || value > max) throw new Error("Invalid saved audio analysis.");
    features[key] = value;
  }
  if (!features.duration || !features.rms || !features.peak) throw new Error("Incomplete saved audio analysis.");
  // A deliberately edited passage needs a fresh measurement.
  if (snapshot.start !== (passage?.start ?? null) || snapshot.end !== (passage?.end ?? null)) return null;
  return { version: 2, rate: ANALYSIS_RATE, start: snapshot.start, end: snapshot.end, features };
}

const measured = new WeakMap();
export function measurePassage(buffer, passage, slice, restored) {
  // Missing analysis means a legacy recipe. A mismatched passage returns
  // null from readAnalysis and deliberately takes a new measurement.
  if (restored && restored.analysis === undefined) return null;
  if (restored?.analysis) return restored.analysis;
  const start = passage?.start ?? null, end = passage?.end ?? null;
  const cached = measured.get(buffer);
  if (cached && cached.start === start && cached.end === end) return cached;
  const snapshot = { version: 2, rate: ANALYSIS_RATE, start, end, features: analyzeAudio(slice(buffer, passage)) };
  measured.set(buffer, snapshot);
  return snapshot;
}
