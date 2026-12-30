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
  if (target === zone) {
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

export function mutateVital({ settings, keys, configFor, role, strategy, rng, scale, locks = {}, stayClose, preservePitch }) {
  const changes = [];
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
    const zone = vitalControls.find(([pattern]) => pattern.test(key))?.[1];
    if (!zone) continue;
    const current = settings[key];
    const bounds = { ...configFor(key), zone };
    if (zone === "detail") {
      if (rng() < .5 || current === 0) continue;
      // Preserve articulation and the balance of quiet layers.
      bounds.low = Math.max(bounds.low, current - .12);
      bounds.high = Math.min(bounds.high, current + .12);
    }
    const signedSpread = key.endsWith("_frame_spread") && current < 0;
    const next = directedValue(signedSpread ? -current : current, bounds, role, strategy, rng, scale);
    update(key, signedSpread ? -next : next);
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
    const delta = (group === "more-motion" ? 1 : -1) * amount * scale * (.24 + rng() * .1);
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
  if (!variant.changedParameters.length) return "Source settings unchanged. Try increasing intensity or choosing a different source.";
  const changed = variant.changedParameters.join(" ").toLowerCase();
  const role = variant.role.groupKey ?? variant.role.key.replace(/-\d+$/, "");
  const target = {
    darker: /cutoff|tilt|transpose/, brighter: /cutoff|tilt|transpose/,
    "more-motion": /modulation|depth|spread|lfo|chorus|phaser|flanger|decay/,
    steadier: /modulation|depth|spread|lfo|chorus|phaser|flanger|decay/,
    cleaner: /drive|distortion|fm|noise|cluster/, dirtier: /drive|distortion|fm|noise|cluster/,
    wider: /stereo|width|reverb|delay|mix/,
  }[role];
  if (target && !target.test(changed)) return "The main controls for this direction were unavailable. See the changes below.";
  const focus = [];

  if (/(cutoff|tilt|resonance|transpose|tune|keytrack|pre_)/.test(changed)) {
    focus.push("tone");
  }
  if (/(attack|decay|release|wave_frame|feedback|depth|modulation|lfo|frame_spread)/.test(changed)) {
    focus.push("motion");
  }
  if (/(distortion|drive|_fm)/.test(changed)) {
    focus.push("grit");
  }
  if (/(stereo|width|spread|mix|reverb|delay|chorus|dry_wet|size)/.test(changed)) {
    focus.push("space");
  }

  const summary = focus.length ? focus.join(", ") : "core voicing";
  return `Changes affect ${summary}.`;
}
