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
  if (role === "Closest") {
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
  if (cleanSeed && settings.modulations?.length) {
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
