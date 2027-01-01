// The shared map stores fractions of the envelope time ranges. Only Vital
// serializes the fourth root of seconds. Serum uses seconds and Pigments
// exposes normalized controls, so never overwrite the shared values in place.
const limit = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const seconds = value => value < 0.1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(2)} s`;
const percent = value => `${Math.round(value * 100)}%`;
const timeRanges = { attack: 2.5, decay: 3.4, release: 6.5 };

export function generatedParameters(preset, synth = "vital") {
  const m = preset.parameterMap;
  const cutoff = m.filter_1_cutoff;
  if (synth === "pigments") {
    if (preset.nativeRecipe) return [
      ["Filter Cutoff", percent(preset.pigmentsCutoff ?? limit(.53 + .44 * cutoff / 127, .04, .94))],
      ["Env Attack", percent(limit(m.env_1_attack * .76, 0, .82))],
      ["Env Release", percent(limit(m.env_1_release * .78, .03, .94))],
      ["Env Sustain", percent(limit(m.env_1_sustain, .08, 1))],
    ];
    return [
      ["Filter Cutoff", percent(limit(cutoff / 127, .04, .94))],
      ["Env Attack", percent(limit(m.env_1_attack, 0, .82))],
      ["Env Release", percent(limit(m.env_1_release, .03, .94))],
      ["Env Sustain", percent(limit(m.env_1_sustain, .08, 1))],
    ];
  }
  // Vital displays the base cutoff in semitones relative to middle C.
  return [
    ["Filter Cutoff", synth === "serum2" ? percent(limit(cutoff / 127, .06, .96)) : `${(cutoff - 60).toFixed(2)} st`],
    ["Env Attack", seconds(m.env_1_attack * timeRanges.attack)],
    ["Env Release", seconds(m.env_1_release * timeRanges.release)],
    synth === "serum2" ? ["Env Sustain", percent(m.env_1_sustain)] : ["Reverb Mix", percent(m.reverb_dry_wet)],
  ];
}

// Constrain the final spread relative to the original intent. The second
// randomization in each mapper can otherwise reverse the recipe's direction.
export function guideProfile(base, role, values, scale = 1) {
  const result = { ...values };
  const goals = {
    Darker: ["brightness", -1], Brighter: ["brightness", 1],
    "More Motion": ["movement", 1], Steadier: ["movement", -1],
    Wider: ["width", 1], Tighter: ["width", -1], Textured: ["noise", 1],
  };
  if (role === "Warmer") {
    result.brightness = limit(Math.min(result.brightness, base.brightness - .06 * scale));
    result.body = limit(Math.max(result.body, base.body + .11 * scale));
  } else if (role === "More Ambient") {
    result.attack = limit(Math.min(result.attack, base.attack - .12 * scale));
    result.sustain = limit(Math.max(result.sustain, base.sustain + .14 * scale));
  } else if (role === "More Aggressive") {
    result.attack = limit(Math.max(result.attack, base.attack + .1 * scale));
    result.noise = limit(Math.max(result.noise, base.noise + .12 * scale));
  } else if (role === "More Organic") {
    result.attack = limit(Math.min(result.attack, base.attack - .07 * scale));
    result.movement = limit(Math.max(result.movement, base.movement + .06 * scale));
  } else if (role === "Closest") {
    for (const key of Object.keys(result)) {
      result[key] = base[key] + (values[key] - base[key]) * .25;
    }
  } else if (goals[role]) {
    const [key, sign] = goals[role];
    const distance = Math.abs(values[key] - base[key]);
    result[key] = limit(base[key] + sign * Math.max(.09 * scale, distance));
  }
  return result;
}

export function prepareGenerated(preset) {
  // This is the final map after architecture overrides, mix caps and locks.
  preset.accurate = true;
  preset.parameters = generatedParameters(preset);
  return preset;
}

export function finishVitalSettings(settings, preset, cleanSeed) {
  const map = preset.parameterMap;
  for (const [phase, range] of Object.entries(timeRanges)) {
    const key = "env_1_" + phase;
    settings[key] = limit((map[key] * range) ** .25, 0, 2.37842);
  }
  for (const effect of ["chorus", "delay", "reverb", "flanger", "phaser", "distortion", "compressor"]) {
    const key = effect + (["distortion", "compressor"].includes(effect) ? "_mix" : "_dry_wet");
    if (Number.isFinite(map[key])) settings[effect + "_on"] = Number(settings[key] > 0);
  }
  for (const osc of ["osc_1", "osc_2", "osc_3"]) {
    settings[osc + "_on"] = Number((map[osc + "_on"] ?? 1) && map[osc + "_level"] > 0);
  }
  // Only mix a template sample when it was already enabled in Pro.
  // Never bring the inherited field recordings back into clean Free seeds.
  if (!cleanSeed && settings.sample_on && settings.sample?.samples && Number.isFinite(map.noise_level)) {
    settings.sample_level = limit(map.noise_level, 0, .25);
    settings.sample_on = Number(settings.sample_level > 0);
  }
  delete settings.noise_level;
  delete settings.noise_on;
  if (cleanSeed && !preset.vitalRecipe && settings.modulations?.length) {
    // Replace inherited routes with one controlled, bipolar filter sweep.
    const motion = limit((map.chorus_feedback - .08) / .4);
    settings.modulations[0] = { source: "lfo_1", destination: "filter_1_cutoff" };
    settings.modulation_1_amount = .012 + .065 * motion;
    settings.modulation_1_bipolar = 1;
    settings.modulation_1_bypass = 0;
    settings.modulation_1_power = 0;
    settings.modulation_1_stereo = 0;
    settings.lfo_1_sync = 0;
    settings.lfo_1_frequency = -3 + 4 * motion;
  }
}

// Apply amount to the finished map, including the architecture and recipe
// offsets. This path is independent of the Serum and Pigments maps.
export function vitalIntensity(preset, reference, profile, settingsVersion = 6) {
  const amount = limit(profile.mutationAmount ?? .5);
  const refined = settingsVersion >= 7;
  const blend = refined && preset.roleLabel === "Closest" ? amount * .35 : amount;
  const base = reference.parameterMap;
  const m = { ...base };
  const locks = preset.componentLocks ?? {};
  const family = preset.familyKey;
  const bass = family === "bass";
  for (const [key, value] of Object.entries(preset.parameterMap)) {
    if (amount && Number.isFinite(value)) {
      const start = base[key] ?? 0;
      m[key] = start + (value - start) * blend;
    }
  }
  const register = { low: -1, mid: 0, high: 1 }[preset.register];
  const octave = register !== undefined ? register - Number(bass)
    : profile.pitchHz > 0 ? limit(Math.round(Math.log2(profile.pitchHz / 261.6256)), -2, bass ? 0 : 1)
      : -Number(bass);
  const spread = Math.min(1, amount * (preset.variationDirection === "stay-close" ? .35 : 1) * (preset.focusDepth ?? 1));
  const role = preset.roleLabel;
  const tone = role === "Darker" ? -1 : role === "Brighter" ? 1 : 0;
  const motion = role === "More Motion" ? 1 : role === "Steadier" ? -1 : 0;
  const brightness = limit(profile.brightness + (m.filter_1_cutoff - base.filter_1_cutoff) / 85);
  const color = locks.oscillators ? profile.brightness : limit(brightness + tone * spread * .32);
  const movement = limit(profile.movement + (m.chorus_feedback - base.chorus_feedback) / .4);
  m._motion = locks.filters ? profile.movement : limit(movement + motion * spread * .23);
  m.lfo_1_frequency = -3 + 4 * m._motion;
  m.osc_1_transpose = 12 * octave;
  m.osc_1_wave_frame = 24 + 207 * color;
  m.osc_1_level = limit(m.osc_1_level, .42, bass ? .76 : .68);
  m.osc_2_level = limit(m.osc_2_level * .68, .07, bass ? .28 : .34);
  m.osc_3_level = limit((m.osc_3_level ?? 0) * .45 + (m.noise_level ?? 0) * .22, 0, .13);
  m.osc_3_on = Number(m.osc_3_level > 0);
  m.osc_3_unison_voices = 1;
  m.osc_3_unison_detune = 0;
  m.volume = { bass: 4900, pad: 4250, pluck: 4250, texture: 4250 }[family];
  const root = 60 + m.osc_1_transpose;
  const tilt = locks.filters ? profile.brightness : limit(brightness + tone * spread * .28);
  m.filter_1_cutoff = limit(root + (bass ? 17 : 23) + tilt * 42, 59, 120);
  m.filter_1_keytrack = .9;
  m.filter_1_resonance = limit(m.filter_1_resonance, .05, .32);
  m.filter_1_drive = limit(m.filter_1_drive, 0, 2);
  m.chorus_dry_wet = limit(m.chorus_dry_wet, .02, bass ? .1 : .32);
  m.delay_dry_wet = limit(m.delay_dry_wet, 0, bass ? .07 : .22);
  m.reverb_dry_wet = limit(m.reverb_dry_wet, .025, bass ? .1 : .42);
  m.distortion_mix = limit(m.distortion_mix, .03, .22);
  m.flanger_dry_wet = m.phaser_dry_wet = 0;
  if (refined) {
    // Apply the tilt in semitones after mapping the source. Normalized
    // brightness may already be at its minimum on dark audio passages.
    if (bass) m.env_1_attack = Math.min(m.env_1_attack, .06);
    if (amount && tone && !locks.filters) {
      const center = limit(root + (bass ? 17 : 23) + profile.brightness * 42, 59, 120);
      m.filter_1_cutoff = limit(center + tone * spread * 25, Math.max(47, root + 6), 130);
    }
    if (amount && tone && !locks.oscillators) {
      m.osc_1_wave_frame = limit(24 + 207 * profile.brightness + tone * spread * 145, 0, 256);
      m._secondFrame = 80 + tone * spread * 76;
      m.osc_2_level = limit(m.osc_2_level * (1 + tone * spread * .56), .035, bass ? .28 : .42);
      if (tone < 0) m.osc_3_level *= 1 - .75 * spread;
    }
    if (amount && motion && !locks.filters && !locks.effects) {
      m._motion = limit(profile.movement + motion * spread * .56);
      m.lfo_1_frequency = -3 + 4 * m._motion + motion * spread;
      m._filterSweep = limit(.011 + .047 * profile.movement + motion * spread * .102, .002, .14);
      if (motion > 0 && !locks.oscillators) m._frameSweep = spread * (bass ? .2 : .38);
    }
    const width = (role === "Wider" ? 1 : role === "Tighter" ? -1 : 0) * spread;
    if (width && !locks.oscillators) {
      for (const voice of ["osc_1_", "osc_2_"]) {
        if (bass && voice === "osc_2_") continue;
        m[voice + "stereo_spread"] = limit(m[voice + "stereo_spread"] + width * (bass ? .3 : .8));
        m[voice + "unison_detune"] = limit(m[voice + "unison_detune"] + width * (bass ? .04 : .12), .01, .4);
      }
    }
    if (amount && !locks.effects && (width || motion)) {
      const lift = width + motion * spread * .46;
      m.chorus_mod_depth = limit(m.chorus_mod_depth + lift * .55);
      m.chorus_dry_wet = limit(m.chorus_dry_wet + lift * (bass ? .08 : .32), .01, bass ? .14 : .48);
    }
  }
  const result = { ...preset, vitalRecipe: true, parameterMap: m };
  if ((tone && locks.filters && locks.oscillators) ||
      (motion && locks.effects) ||
      (["Wider", "Tighter"].includes(role) && locks.effects && locks.oscillators)) {
    result.roleLabel = "Variation";
  }
  if (!amount) {
    result.templateFile = reference.templateFile;
    result.roleLabel = "Baseline";
    result.summary = reference.summary;
  }
  if (preset.variationReference) result.variationReference = vitalIntensity(reference, reference, { ...profile, mutationAmount: 0 }, settingsVersion);
  return prepareGenerated(result);
}

// Apply intensity after architecture changes and direction offsets. The same
// fixed reference is used for zero intensity, regardless of the pack seed.
export function nativeIntensity(preset, reference, amount) {
  const mix = limit(amount ?? .5);
  const base = reference.parameterMap;
  const map = { ...base };
  for (const [key, value] of Object.entries(preset.parameterMap)) {
    if (Number.isFinite(value)) {
      const start = base[key] ?? 0;
      map[key] = start + (value - start) * mix;
    }
  }
  // Reserve a usable band for dark material even with the Pro bass map.
  map.filter_1_cutoff = 38 + .63 * map.filter_1_cutoff;
  const dark = preset.roleLabel === "Darker";
  const spread = Math.min(1, mix * (preset.variationDirection === "stay-close" ? .35 : 1) * (preset.focusDepth ?? 1));
  if (!preset.componentLocks?.filters) {
    if (dark) {
      map.filter_1_cutoff = Math.max(32, map.filter_1_cutoff - 15 * spread);
      map.filter_1_drive = Math.min(map.filter_1_drive, base.filter_1_drive * (1 - .25 * spread));
    }
    if (preset.roleLabel === "Brighter") map.filter_1_cutoff = Math.min(115, map.filter_1_cutoff + 10 * spread);
  }
  // The noise layer can bypass the low-pass filter in a native patch.
  if (dark && !preset.componentLocks?.oscillators) {
    map.noise_level = Math.min(map.noise_level, base.noise_level * (1 - spread) ** 2);
  }
  const result = { ...preset, parameterMap: map, nativeRecipe: true };
  // Pigments has a narrower usable cutoff range. Keep its extra roll-off
  // separate so Serum and the Pro diversity decisions stay unchanged.
  if (dark && spread) {
    result.pigmentsDarkness = spread;
    if (!preset.componentLocks?.filters) {
      result.pigmentsCutoff = limit(.53 + .44 * map.filter_1_cutoff / 127 - .11 * spread, .54, .94);
    }
  }
  if (!mix) {
    result.roleLabel = "Baseline";
    result.summary = reference.summary;
  }
  return prepareGenerated(result);
}

// A set can be retargeted after generation. Keep Vital's exact recipe and
// pair it by index with the new native recipe, including any Pro retries.
export function targetPack(build, profile, seed, options) {
  const vital = build(profile, seed, { ...options, nativeRecipe: false });
  if (!options.nativeRecipe) return vital;
  const native = build(profile, seed, options);
  // Serum and Pigments recipes use the names from the original Vital
  // diversity pass. The new Pro scoring can select a different retry.
  const names = options.settingsVersion >= 6 && vital.length > 3
    ? build(profile, seed, { ...options, nativeRecipe: false, settingsVersion: 5 }) : vital;
  return vital.map((preset, i) => {
    const nativePreset = { ...native[i], name: names[i].name };
    if (options.settingsVersion === 4) {
      // A locked Pro filter is rebuilt from the baseline on export.
      nativePreset.settingsVersion = 4;
      if (nativePreset.variationReference) {
        nativePreset.variationReference = { ...nativePreset.variationReference, settingsVersion: 4 };
      }
      delete nativePreset.pigmentsCutoff;
      delete nativePreset.pigmentsDarkness;
    }
    return { ...preset, nativePreset };
  });
}

export function targetPreset(preset, synth) {
  return preset.nativePreset && (synth === "serum2" || synth === "pigments") ? preset.nativePreset : preset;
}
