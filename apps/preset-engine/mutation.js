// The same musical objective applies across native formats. Only move a
// parameter inside its supported range, even at very small intensities.
const targets = {
  darker: ["tone", -1], brighter: ["tone", 1],
  "more-motion": ["motion", 1], steadier: ["motion", -1],
  cleaner: ["dirt", -1], dirtier: ["dirt", 1], wider: ["space", 1],
};

export function directedValue(current, bounds, role, strategy, rng, scale = 1) {
  const { low, high, zone } = bounds;
  const amount = Math.min(1, Math.max(0, strategy.amount ?? .5));
  if (!amount || !Number.isFinite(current) || current < low || current > high) return current;
  const group = role.groupKey ?? role.key;
  const [target, sign] = targets[group] ?? [];
  const bias = (strategy[zone] || 0) * (zone === "attack" ? -1 : 1);
  const close = group === "closest";
  const jitter = rng() * 2 - 1;
  let offset = (close ? .022 : .065) * jitter;
  if (role.goals?.[zone]) {
    offset = role.goals[zone] * (.16 + jitter * .055 + bias * Math.sign(role.goals[zone]) * .035);
  } else if (target === zone) {
    // Randomness determines the magnitude, never the sign of a named role.
    offset = sign * (.15 + jitter * .04 + bias * sign * .045);
  } else if (bias) {
    offset = bias * (close ? .055 : .13) + jitter * (close ? .022 : .065);
    if (zone === "attack" || zone === "tone") offset = Math.sign(bias) * Math.abs(offset);
  }
  const span = high - low;
  const delta = span * amount * scale * (role.multiplier ?? 1) * offset;
  return Math.min(high, Math.max(low, current + delta));
}

function activeVital(settings, key) {
  if (typeof key !== "string") return false;
  const section = key.match(/^(osc_[123]|filter_[12]|filter_fx|chorus|delay|reverb|distortion|phaser|flanger|compressor|sample)_/)?.[1];
  if (!section) return true;
  if (settings[section + "_on"] === 0 || settings[section + "_on"] === false) return false;
  if (section.startsWith("osc_") && settings[section + "_level"] === 0) return false;
  if (/unison|stereo_spread|frame_spread/.test(key) && settings[section + "_unison_voices"] === 1) return false;
  return true;
}

// Only the principal controls have a reliable direction. In particular,
// raising oscillator gain, resonance or tuning doesn't mean "brighter".
const vitalControls = [
  [/^filter_[12]_cutoff$/, "tone"],
  [/^env_1_attack$/, "attack"],
  [/^(chorus|flanger|phaser)_mod_depth$|^osc_[123]_frame_spread$/, "motion"],
  [/^(chorus|flanger|phaser)_dry_wet$/, "motion"],
  [/^(delay|reverb)_dry_wet$|^reverb_size$|^osc_[123]_stereo_spread$/, "space"],
  [/^distortion_(drive|mix)$|^filter_[12]_drive$/, "dirt"],
  [/^osc_[123]_level$|^env_1_(sustain|release|decay)$|^filter_[12]_resonance$/, "detail"],
];

// A filename is only needed for unnamed imports. Store the sanitized stem
// in the recipe so a renamed but byte-identical source keeps its identity.
export function vitalSourceName(source, presetName) {
  if (typeof source.data.preset_name === "string" && source.data.preset_name.trim()) return;
  return presetName || String(source.fileName || "").replace(/\.vital$/i, "")
    .replace(/[\x00-\x1f/\\]/g, " ").slice(0, 128).trim() || "Untitled";
}

function vitalZone(key, role) {
  if (role.goals?.sustain && key === "env_1_sustain") return "sustain";
  if (role.goals?.release && key === "env_1_release") return "release";
  return vitalControls.find(([pattern]) => pattern.test(key))?.[1];
}

export function vitalResultRole(role, index, changed, amount) {
  const [goal] = targets[role.groupKey ?? role.key] ?? [];
  const available = role.goals ? changed.some(key =>
    role.goals[vitalZone(key, role)] || (role.goals.motion && /^(modulation_|lfo_)/.test(key)) ||
    (role.goals.tone && /(_transpose$|^eq_high_gain$)/.test(key))) : !goal || changed.some(key =>
    vitalControls.some(([pattern, zone]) => zone === goal && pattern.test(key)) ||
    (goal === "motion" && /^(modulation_|lfo_)/.test(key)) ||
    (goal === "tone" && /(_transpose$|^eq_high_gain$)/.test(key)));
  if (amount && available) return role;
  const label = (amount ? "Variation " : "Original ") + (index + 1);
  return { ...role, nameSuffix: label, label, groupLabel: amount ? "Other variations" : "Original",
    groupDescription: amount ? "Changes to other available controls." : "Original settings." };
}

export function mutateVital({ settingsVersion, settings, keys, configFor, role, strategy, rng, scale, locks = {}, stayClose, preservePitch }) {
  const changes = [];
  const refined = settingsVersion >= 7;
  const group = role.groupKey ?? role.key;
  const amount = Math.max(0, Math.min(1, strategy.amount ?? .5));
  if (!amount) return changes;
  const update = (key, value) => {
    if (Number.isFinite(value) && value !== settings[key]) {
      settings[key] = value;
      changes.push(key);
    }
  };
  for (const key of keys) {
    if (!activeVital(settings, key)) continue;
    if (settingsVersion >= 6 && key.startsWith("filter_")) {
      const prefix = key.slice(0, 9);
      if (settings[prefix + "mix"] === 0) continue;
      // A cutoff on a high-pass, comb or formant filter is not a brightness knob.
      if (key.endsWith("_cutoff") && (![0, 1, 2].includes(settings[prefix + "model"] ?? 0) ||
          (settings[prefix + "blend"] ?? 0) > .5)) continue;
    }
    const zone = vitalZone(key, role);
    if (!zone) continue;
    const current = settings[key];
    const bounds = { ...configFor(key), zone };
    if (zone === "detail") {
      if (rng() < .5 || current === 0) continue;
      // Preserve articulation and the balance of quiet layers.
      bounds.low = Math.max(bounds.low, current - .12);
      bounds.high = Math.min(bounds.high, current + .12);
    }
    // Change the magnitude of the spread without crossing zero. A negative
    // value reverses the order of the unison voices across the table.
    const signedSpread = key.endsWith("_frame_spread") && current < 0;
    if (refined && key.endsWith("_frame_spread")) bounds.low = 0;
    const weight = !refined ? 1 : group === "closest" ? .4 :
      (role.goals?.[zone] || targets[group]?.[0] === zone) ? (zone === "tone" ? 1.25 : 1.8) : .65;
    if (role.tuned && zone === "attack") {
      // Vital stores the fourth root of seconds. Bound longer swells on slow pads.
      bounds.high = Math.min(bounds.high, current + .52);
      bounds.low = Math.max(bounds.low, current - .8);
    }
    if (zone === "release") bounds.high = Math.min(bounds.high, current + .38);
    const next = directedValue(signedSpread ? -current : current, bounds, role, strategy, rng, scale * weight);
    update(key, signedSpread ? -next : next);
  }
  // In mid/side mode the centre of the output control is neutral. Avoid
  // changing stereo mode, enabling a module or pushing an already wide mix.
  if (refined && group === "wider" && !locks.effects && !locks.oscillators &&
      settings.stereo_mode === 1 && Number.isFinite(settings.stereo_routing) &&
      settings.stereo_routing >= -.5 && settings.stereo_routing < .09 &&
      changes.some(key => /stereo_spread|reverb_|delay_/.test(key))) {
    update("stereo_routing", Math.min(.09, settings.stereo_routing + .12 * amount * scale * (role.multiplier ?? 1)));
  }
  // An active high shelf also colours signal that bypasses the filter.
  if (settingsVersion >= 6 && !locks.effects && !locks.filters && settings.eq_on === 1 &&
      settings.eq_high_mode === 0 && (refined || !changes.some(key => key.endsWith("_cutoff"))) &&
      (group === "darker" || group === "brighter" || strategy.tone)) {
    update("eq_high_gain", directedValue(settings.eq_high_gain, { low: -15, high: 15, zone: "tone" },
      role, strategy, rng, refined && group === "closest" ? scale * .4 : scale));
  }
  // An opt-in shift affects a secondary voice only, in whole octaves.
  if (!preservePitch && !stayClose && group !== "closest" && amount >= .5 && !locks.oscillators) {
    const key = ["osc_2_transpose", "osc_3_transpose"].find(k => keys.includes(k) && activeVital(settings, k));
    if (key && Math.abs(settings[key]) <= 48) {
      const shift = group === "darker" ? -12 : group === "brighter" ? 12 : rng() < .5 ? -12 : 12;
      if (Math.abs(settings[key] + shift) <= 48) update(key, settings[key] + shift);
    }
  }
  // Respect existing routes, including negative depths. Shared modulation
  // is frozen under component locks and pitch destinations are never edited.
  if (!Object.values(locks).some(Boolean) && ["more-motion", "steadier"].includes(group)) {
    const depthChange = amount * scale * (role.tuned ? 1 + rng() * .28 : refined ? .55 + rng() * .2 : .24 + rng() * .1);
    // Full-strength Reimagine can exceed 100%. Never reverse an existing route.
    const delta = group === "more-motion" ? depthChange : -Math.min(1, depthChange);
    const routes = Array.isArray(settings.modulations) ? settings.modulations : [];
    const rates = new Set();
    routes.forEach((route, index) => {
      const dest = route?.destination;
      const slot = "modulation_" + (index + 1);
      const depth = settings[slot + "_amount"];
      if (!/^lfo_[1-8]$/.test(route?.source) || !dest || !activeVital(settings, dest) ||
          !/_(cutoff|wave_frame|level|pan|dry_wet|spectral_morph_amount)$/.test(dest) ||
          settings[slot + "_bypass"] || !Number.isFinite(depth) || !depth || Math.abs(depth) > 1) return;
      update(slot + "_amount", Math.max(-1, Math.min(1, depth * (1 + delta))));
      rates.add(route.source);
    });
    for (const lfo of rates) {
      // A shared rate can also drive pitch or another protected destination.
      if (settings[lfo + "_sync"] !== 0 || routes.some(route => route?.source === lfo &&
          !/_(cutoff|wave_frame|level|pan|dry_wet|spectral_morph_amount)$/.test(route.destination))) continue;
      const key = lfo + "_frequency";
      if (settings[key] >= -5 && settings[key] <= 6) update(key, Math.max(-5, Math.min(6, settings[key] + delta)));
    }
  }
  return changes;
}

export function serumActive(data, path) {
  let parent = data;
  for (const part of path) {
    parent = parent?.[part];
    if (parent?.plainParams?.kParamEnable === 0 || parent?.plainParams?.kParamBypass === 1) return false;
  }
  return true;
}

export function serumZone(label) {
  if (label === "filter cutoff") return "tone";
  if (label === "amp attack") return "attack";
  if (/drive|noise level/.test(label)) return "dirt";
  if (/width|mix/.test(label)) return "space";
  if (label === "amp decay") return "motion";
  return "detail";
}

export function serumMotion(data, role, amount, changes) {
  const group = role.groupKey ?? role.key;
  if (!amount || !["more-motion", "steadier"].includes(group)) return;
  const delta = (group === "more-motion" ? 1 : -1) * amount * .3;
  const rates = new Set();
  for (const [key, route] of Object.entries(data)) {
    if (!/^ModSlot\d+$/.test(key) || route?.source?.[0] !== 16 || route.plainParams?.kParamBypass ||
        !/^(kParamFreq|kParamVolume|kParamTablePos|kParamWet)$/.test(route.destModuleParamName)) continue;
    const module = route.destModuleTypeString + route.destModuleID;
    if (!data[module] || !serumActive(data, [module])) continue;
    if (!Number.isInteger(route.source[1])) continue;
    const depth = route.plainParams?.kParamAmount;
    if (!Number.isFinite(depth) || !depth || Math.abs(depth) > 100) continue;
    rates.add(route.source[1]);
    const value = Math.max(-100, Math.min(100, depth * (1 + delta)));
    if (value !== depth) {
      route.plainParams.kParamAmount = value;
      changes.push(key + " depth");
    }
  }
  for (const index of rates) {
    const params = data["LFO" + index]?.plainParams;
    if (params?.kParamBeatSync !== 0 || !Number.isFinite(params.kParamRate) ||
        params.kParamRate < 0 || params.kParamRate > 1) continue;
    if (Object.values(data).some(route => route?.source?.[0] === 16 && route.source[1] === index &&
        !/^(kParamFreq|kParamVolume|kParamTablePos|kParamWet)$/.test(route.destModuleParamName))) continue;
    const value = Math.max(0, Math.min(1, params.kParamRate + delta * .4));
    if (params.kParamRate !== value) {
      params.kParamRate = value;
      changes.push("LFO" + index + " rate");
    }
  }
}

export function pigmentsZone(key, zone) {
  if (/Cutoff|_Tilt$/.test(key)) return "tone";
  if (/FormDepth|Chorus_Depth|RateUnSynced/.test(key)) return "motion";
  if (/Resonance|OddEven|FormB|Sustain|Release|Smooth/.test(key)) return "detail";
  return zone;
}

export function summarizeVariantFocus(variant) {
  if (variant.directionUnavailable) return "This direction has no available controls. Other unlocked settings varied instead.";
  if (variant.eq) return "Added a two-band tone adjustment in unused Surge XT FX slot " + variant.eq.slot + ".";
  if (!variant.changedParameters.length) return "Source settings unchanged. Try increasing intensity or choosing a different source.";
  const changed = variant.changedParameters.join(" ").toLowerCase();
  const role = variant.role.groupKey ?? variant.role.key.replace(/-\d+$/, "");
  const target = {
    darker: /cutoff|tilt|transpose|eq_high_gain|fx\d+_p6/, brighter: /cutoff|tilt|transpose|eq_high_gain|fx\d+_p6/,
    "more-motion": /modulation|depth|spread|lfo|chorus|phaser|flanger|decay/,
    steadier: /modulation|depth|spread|lfo|chorus|phaser|flanger|decay/,
    cleaner: /drive|distortion|fm|noise|cluster/, dirtier: /drive|distortion|fm|noise|cluster/,
    wider: /stereo|width|pan2|reverb|delay|mix/,
  }[role];
  if (target && !target.test(changed)) return "The main controls for this direction were unavailable. See the changes below.";
  const focus = [];

  if (/(cutoff|tilt|eq_high_gain|fx\d+_p6|resonance|transpose|tune|keytrack|pre_)/.test(changed)) {
    focus.push("tone");
  }
  if (/(attack|decay|release|wave_frame|feedback|depth|modulation|lfo|frame_spread)/.test(changed)) {
    focus.push("motion");
  }
  if (/(distortion|drive|_fm)/.test(changed)) {
    focus.push("grit");
  }
  if (/(stereo|width|pan2|spread|mix|reverb|delay|chorus|dry_wet|size)/.test(changed)) {
    focus.push("space");
  }

  const summary = focus.length ? focus.join(", ") : "core voicing";
  return `Changes affect ${summary}.`;
}
