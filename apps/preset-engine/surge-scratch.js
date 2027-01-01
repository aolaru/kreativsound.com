// Original Kreativ Sound starting patches. The values describe synthesis
// settings for fresh programs and require no installed presets or samples.
const families = {
  pad: {
    name: "KS Veil Choir", description: "Detuned classic oscillators with a wide, slow bloom.",
    octave: 0, oscillator: "classic", voices: 3, layer: 0.18, layerOctave: 0,
    attack: [-2.3, 0.6], decay: [-0.5, 1.8], sustain: [0.42, 0.98], release: [-0.4, 2.2],
    cutoff: [11, 57], keytrack: 0.35, resonance: 0.15, level: 0.58, noise: 0.09,
    rate: [0.07, 1.5], sweep: 10, space: [0.10, 0.42], decayReverb: 1.4,
  },
  pluck: {
    name: "KS Glass Tines", description: "FM tines with a fast envelope and a short room.",
    octave: 0, oscillator: "fm", voices: 1, layer: 0.11, layerOctave: 1,
    attack: [-7.6, -4.5], decay: [-3.6, 0.4], sustain: [0.02, 0.33], release: [-3, 0.4],
    cutoff: [21, 64], keytrack: 0.55, resonance: 0.10, level: 0.52, noise: 0.05,
    rate: [0.25, 4], sweep: 4, space: [0.04, 0.26], decayReverb: -0.5,
  },
  bass: {
    name: "KS Night Current", description: "A focused low-pass bass with a sine sub and a short release.",
    octave: -1, oscillator: "classic", voices: 1, layer: 0.25, layerOctave: -1,
    attack: [-7, -3.4], decay: [-2, 0.55], sustain: [0.38, 0.98], release: [-4, -0.45],
    cutoff: [-17, 35], keytrack: 0.28, resonance: 0.22, level: 0.56, noise: 0.055,
    rate: [0.12, 2], sweep: 5, space: [0, 0.12], decayReverb: -0.7,
  },
  texture: {
    name: "KS Polar Dust", description: "A slowly scanned harmonic wavetable over a filtered noise bed.",
    octave: 0, oscillator: "wavetable", voices: 3, layer: 0.10, layerOctave: -1,
    attack: [-1.4, 1.6], decay: [0.1, 2.3], sustain: [0.52, 0.98], release: [0.1, 2.7],
    cutoff: [8, 61], keytrack: 0.25, resonance: 0.18, level: 0.47, noise: 0.28,
    rate: [0.05, 2.2], sweep: 14, space: [0.16, 0.55], decayReverb: 1.85,
  },
};

const roles = [
  ["Closest", {}],
  ["Darker", { brightness: -0.21, movement: -0.04 }],
  ["More Motion", { movement: 0.24, width: 0.05 }],
  ["Brighter", { brightness: 0.21, noise: -0.06 }],
  ["Steadier", { movement: -0.24, wetness: -0.08 }],
  ["Wider", { width: 0.24, wetness: 0.14 }],
  ["Tighter", { width: -0.24, sustain: -0.10, wetness: -0.14 }],
  ["Textured", { noise: 0.27, movement: 0.11 }],
];

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = ([low, high], amount) => low + (high - low) * amount;

// Eight phase-aligned single cycles from additive harmonic synthesis. The
// native block uses signed 16-bit samples with the full 16-bit flag.
function makePolarWavetable() {
  const size = 512;
  const frames = 8;
  const bytes = new Uint8Array(12 + size * frames * 2);
  const buffer = new DataView(bytes.buffer);
  buffer.setUint32(4, size, true);
  buffer.setUint16(8, frames, true);
  buffer.setUint16(10, 4 | 8, true);
  for (let frame = 0; frame < frames; frame++) {
    const color = frame / (frames - 1);
    const weights = Array.from({ length: 12 }, (_, i) =>
      i === 0 ? 1 : (0.18 + color * 0.7) / (i + 1) * (i % 3 === 0 ? 1 : 0.35 + color * 0.45));
    const gain = 24000 / weights.reduce((sum, weight) => sum + weight, 0);
    for (let n = 0; n < size; n++) {
      const phase = n * 2 * Math.PI / size;
      const sample = weights.reduce((sum, weight, i) => sum + Math.sin((i + 1) * phase) * weight, 0);
      buffer.setInt16(12 + (frame * size + n) * 2, Math.round(sample * gain), true);
    }
  }
  return bytes;
}

const polarWavetable = makePolarWavetable();

function nativeProgram(profile, pitch, start, edit, locks, settingsVersion) {
  const balanced = settingsVersion >= 6;
  const refined = settingsVersion >= 7;
  const parameters = {};
  const add = (key, value, type, attributes, modulation) => {
    parameters[key] = { value: Math.fround(value), type, attributes, modulation };
  };
  const integer = (key, value) => add(key, value, 0);
  const scalar = (key, value, attributes, modulation) => add(key, value, 2, attributes, modulation);
  const envelopes = locks.envelopes ? profile : edit;
  const filters = locks.filters ? profile : edit;
  const oscillators = locks.oscillators ? profile : edit;
  const effects = locks.effects ? profile : edit;
  const rate = movement => Math.log2(lerp(start.rate, movement));
  const wavetable = start.oscillator === "wavetable";

  integer("scenemode", 0);
  integer("scene_active", 0);
  integer("fx_bypass", 0);
  // Surge scene and mixer levels are nonlinear. Balance the quieter
  // wavetable at its source instead of raising every program's master.
  scalar("volume", balanced ? (profile.family === "bass" ? (refined ? 2 : -2) : 0) : -8);
  scalar("a_volume", balanced ? 1 : 0.76);
  // Wide routing keeps the two unison channels separate through the filter
  // so the scene width control is audible before the reverb.
  integer("a_fb_config", 7);
  integer("a_octave", pitch);
  integer("a_mute_o1", 0);
  integer("a_mute_o2", 0);
  integer("a_mute_o3", 1);
  integer("a_mute_ring12", 1);
  integer("a_mute_ring23", 1);
  integer("a_mute_noise", 0);
  integer("a_route_o1", 1);
  integer("a_route_o2", 1);
  integer("a_route_noise", 1);
  integer("a_osc1_type", { classic: 0, fm: 6, wavetable: 2 }[start.oscillator]);
  integer("a_osc1_keytrack", 1);
  integer("a_osc1_retrigger", start.voices === 1 ? 1 : 0);
  integer("a_osc2_type", 1);
  integer("a_osc2_keytrack", 1);
  integer("a_osc2_octave", start.layerOctave);
  integer("a_osc2_param0", 0);
  // Surge can retain controls from the preceding oscillator type on first
  // load. Write the native defaults for every unused slot of both voices.
  if (refined) {
    scalar("a_osc2_param1", 0);
    integer("a_osc2_param2", 0);
    scalar("a_osc2_param3", -60, { deactivated: 1 });
    scalar("a_osc2_param4", 70, { deactivated: 1 });
    scalar("a_osc2_param5", .1);
    integer("a_osc2_param6", 1);
    scalar("a_osc1_param4", 0);
    if (start.oscillator === "fm") {
      scalar("a_osc1_param5", 0);
    } else if (wavetable) {
      scalar("a_osc1_param1", 0);
      scalar("a_osc1_param3", 0);
    } else {
      scalar("a_osc1_param1", .5);
      scalar("a_osc1_param2", .5);
    }
  }
  const level = { pad: .67, pluck: .62, texture: .73, bass: .60 };
  scalar("a_level_o1", balanced ? level[profile.family] : start.level);
  scalar("a_level_o2", start.layer);
  scalar("a_level_noise", start.noise * oscillators.noise);
  scalar("a_pan2", lerp(profile.family === "bass" ? [0.06, 0.36] : [0.2, 1], effects.width));

  if (start.oscillator === "fm") {
    scalar("a_osc1_param0", 0.17 + oscillators.brightness * 0.28);
    integer("a_osc1_param1", 2);
    scalar("a_osc1_param2", 0.04 + oscillators.noise * 0.18);
    integer("a_osc1_param3", 3);
    scalar("a_osc1_param6", 0.06 + oscillators.drive * 0.20);
  } else {
    scalar("a_osc1_param0", wavetable ? 0.18 + oscillators.brightness * 0.53 : 0.12 - oscillators.brightness * 0.38,
      wavetable ? { extend_range: 1 } : undefined,
      wavetable ? { source: 18, depth: 0.04 + oscillators.movement * 0.14 } : undefined);
    if (wavetable) scalar("a_osc1_param2", oscillators.noise * 0.39);
    else scalar("a_osc1_param3", profile.family === "bass" ? 0.16 : 0.05);
    scalar("a_osc1_param5", 0.035 + oscillators.width * 0.20);
    integer("a_osc1_param6", profile.family === "bass" ? 1 : (!refined && oscillators.width > 0.72 ? 5 : start.voices));
  }

  scalar("a_env1_attack", lerp(start.attack, 1 - envelopes.attack));
  scalar("a_env1_decay", lerp(start.decay, envelopes.sustain));
  scalar("a_env1_sustain", lerp(start.sustain, envelopes.sustain));
  scalar("a_env1_release", lerp(start.release, envelopes.sustain));
  integer("a_filter1_type", profile.family === "bass" ? 2 : 1);
  integer("a_filter1_subtype", 0);
  scalar("a_filter1_cutoff", lerp(start.cutoff, filters.brightness), undefined, { source: 17, depth: 0.8 + filters.movement * start.sweep * (refined ? 1.45 : 1) });
  scalar("a_filter1_keytrack", start.keytrack);
  scalar("a_filter1_resonance", start.resonance + filters.noise * 0.17);
  integer("a_filter2_type", 0);
  integer("a_lfo0_shape", wavetable ? 1 : 0);
  integer("a_lfo0_trigmode", 1);
  scalar("a_lfo0_rate", rate(filters.movement));
  scalar("a_lfo0_magnitude", 1);
  if (wavetable) {
    integer("a_lfo1_shape", 1);
    integer("a_lfo1_trigmode", 1);
    scalar("a_lfo1_rate", rate(oscillators.movement));
    scalar("a_lfo1_magnitude", 1);
  }

  integer("fx1_type", 11);
  const mix = lerp(start.space, clamp(effects.width * 0.54 + effects.wetness * 0.8));
  for (const [index, value] of [-5, effects.width * 0.8 - 0.4, start.decayReverb,
    0.83, 0.91, effects.movement * 0.55, 0.34, 0.42, refined ? (effects.width - .5) * 18 : effects.width * 8 - 4, mix].entries()) {
    scalar("fx1_p" + index, value);
  }
  return parameters;
}

export function surgeScratchOctave(profile) {
  return families[profile.family].octave + ({ low: -1, mid: 0, high: 1 }[profile.register] ?? 0);
}

export function buildSurgeScratchPack(profile, seed, options) {
  const start = families[profile.family];
  // Strip characters XML cannot serialize as patch metadata.
  const intent = profile.intent.replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, " ").trim();
  return buildSurgePack(profile, seed, options, {
    pitch: surgeScratchOctave(profile), baseName: Array.from(intent || start.name).slice(0, 54).join(""),
    recipe: "surge-scratch-v1",
  });
}

export function surgeAudioProfile(profile, analysis) {
  // Spread the low end of the centroid range so different tonal passages
  // still produce meaningfully different cutoff values.
  const tone = clamp(Math.log2(1 + analysis.centroidHz / 180) / 5);
  return {
    ...profile,
    brightness: clamp(tone * 0.65 + profile.brightness * 0.35),
    noise: clamp(profile.noise + profile.dirtBias * 0.23),
    width: clamp(profile.width + profile.widthBias * 0.24),
    wetness: clamp(profile.wetness + profile.sustain * 0.22),
    drive: clamp(profile.noise * 0.3 + profile.dirtBias * 0.23),
  };
}

export function buildSurgeAudioPack(profile, seed, options) {
  const start = families[profile.family];
  const pitch = profile.pitchHz > 0
    ? clamp(Math.round(Math.log2(profile.pitchHz / 261.6256)), -2, profile.family === "bass" ? 0 : 1)
    : start.octave;
  return buildSurgePack(profile, seed, options, {
    pitch, baseName: start.name + " Audio", recipe: "surge-audio-v1",
  });
}

function buildSurgePack(profile, seed, { count, rngFor, nameFile, scale = 1, locks = {}, soundRecipe, settingsVersion = 7 }, { pitch, baseName, recipe }) {
  const start = families[profile.family];
  const balanced = settingsVersion >= 6;
  const amount = clamp(profile.mutationAmount) * scale;
  return Array.from({ length: count }, (_, index) => {
    // Keep result groups consistent across the native workflows.
    const focus = soundRecipe?.(index);
    const [role, offsets] = focus ? [focus.role, focus] : roles[index % roles.length];
    const blocked = (["Darker", "Brighter"].includes(role) && locks.filters && locks.oscillators) ||
      (["More Motion", "Steadier"].includes(role) && locks.filters && locks.effects &&
        (locks.oscillators || start.oscillator !== "wavetable")) ||
      (["Wider", "Tighter"].includes(role) && locks.effects &&
        (locks.oscillators || start.oscillator === "fm" || profile.family === "bass"));
    const roleLabel = !balanced ? role : !amount ? "Baseline" : blocked ? "Variation" : role;
    // The four Pro passes vary articulation, voicing and space independently.
    const lane = balanced ? [
      {}, { attack: .16, sustain: -.12, noise: .09 },
      { attack: -.14, sustain: .14, wetness: .12, width: .08 },
      { noise: .16, drive: .2, movement: .09, brightness: .07 },
    ][Math.floor(index / roles.length) % 4] : {};
    const rng = rngFor(`${recipe}:${profile.family}:${seed}:${index}`);
    const edit = { ...profile };
    for (const key of ["brightness", "movement", "attack", "sustain", "width", "wetness", "noise", "drive"]) {
      const jitter = (rng() * 2 - 1) * (roleLabel === "Closest" ? 0.024 : 0.073);
      const offset = offsets[key] ?? (lane[key] ?? 0) * (role === "Closest" ? .25 : 1);
      const directed = settingsVersion >= 7 && ["brightness", "movement", "width"].includes(key) && offsets[key] !== undefined;
      const weight = directed && Math.abs(offset) >= .2 ? (focus ? 1.35 : 2) : 1;
      edit[key] = clamp(profile[key] + (offset * weight + jitter) * amount);
    }
    const name = `${baseName} ${index + 1}`;
    const parameters = nativeProgram(profile, pitch, start, edit, locks, settingsVersion);
    const tuned = settingsVersion === 10 && focus && amount > 0;
    if (tuned) {
      const depth = clamp(amount * focus.depth);
      const adjust = (key, delta, low, high) => {
        parameters[key].value = Math.fround(clamp(parameters[key].value + depth * delta, low, high));
      };
      const hard = role === "More Aggressive", warm = role === "Warmer";
      const organic = role === "More Organic", bright = role === "Brighter";
      if (!locks.filters) {
        if (bright || hard) adjust("a_filter1_cutoff", bright ? 12 : 7, -60, 70);
        if (warm) adjust("a_filter1_cutoff", -6, -60, 70);
        if (role === "More Motion") {
          adjust("a_lfo0_rate", .65, -5, 5);
          parameters.a_filter1_cutoff.modulation.depth += depth * start.sweep;
        }
      }
      if (!locks.oscillators && (bright || hard)) {
        adjust("a_level_noise", hard ? .14 : .075, 0, .28);
      }
      if (!locks.envelopes) {
        if (organic || hard) adjust("a_env1_attack", hard ? -3.2 : 1.7, -8, 1.2);
        if (hard) adjust("a_env1_release", -1.6, -8, 4);
        if (warm) adjust("a_env1_sustain", .14, 0, 1);
      }
    }
    return {
      tuned: Boolean(tuned), focusDepth: tuned ? focus.depth : undefined,
      synth: "surge-xt", name, family: start.name, familyKey: profile.family, roleLabel, parameters,
      summary: start.description, wavetable: profile.family === "texture" ? polarWavetable : null,
      downloadName: nameFile(name) + ".fxp",
    };
  });
}

// Read the exported native values, including Surge's log2 envelope times.
export function surgeScratchReadings(program) {
  const p = program.parameters;
  const value = key => p[key].value;
  const ms = key => Math.round(1000 * 2 ** value(key)) + " ms";
  const percent = key => Math.round(100 * value(key)) + "%";
  return [
    ["Filter cutoff", Math.round(440 * 2 ** (value("a_filter1_cutoff") / 12)) + " Hz"],
    ["Amp attack", value("a_env1_attack") <= -8 ? "0 ms" : ms("a_env1_attack")],
    ["Reverb mix", percent("fx1_p9")],
    ["Amp release", ms("a_env1_release")],
    ["Amp decay", ms("a_env1_decay")],
    ["Amp sustain", percent("a_env1_sustain")],
    ["Filter LFO", (2 ** value("a_lfo0_rate")).toFixed(2) + " Hz"],
    ["Stereo width", percent("a_pan2")],
    ["Transpose", value("a_octave") * 12 + " st"],
  ];
}
