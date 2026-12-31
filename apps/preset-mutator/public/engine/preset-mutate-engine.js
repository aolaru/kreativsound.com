import { mutateVital, vitalResultRole, vitalSourceName } from "../../../preset-engine/mutation.js";
import { focusedMutation, focusedRoleDescription } from "./focused-mutation.js";
import { clamp, cloneJson, createRng, hashString, slugifyFilename } from "./common.js";

export const FREE_VARIANT_ROLES = [
  { key: "closest", label: "Closest", multiplier: 0.7, nameSuffix: "Closest", preferredZones: ["tone", "attack"] },
  { key: "darker", label: "Darker", multiplier: 1, nameSuffix: "Darker", toneBias: -0.75, motionBias: -0.08, dirtBias: 0.12, spaceBias: -0.08, preferredZones: ["tone", "dirt"], preferredPrefixes: ["filter_", "osc_3_", "distortion_"] },
  { key: "more-motion", label: "More Motion", multiplier: 1.18, nameSuffix: "More Motion", toneBias: 0.02, motionBias: 0.86, dirtBias: 0.05, spaceBias: 0.16, preferredZones: ["motion", "space"], preferredPrefixes: ["osc_3_", "flanger_", "phaser_", "delay_"] },
];

export const SAFE_PARAMETER_BOUNDS = {
  level: { low: 0, high: 1, integral: false, zone: "tone" },
  pan: { low: -1, high: 1, integral: false, zone: "space" },
  transpose: { low: -48, high: 48, integral: true, zone: "tone" },
  tune: { low: -1, high: 1, integral: false, zone: "tone" },
  frame_spread: { low: -128.5, high: 128.5, integral: false, zone: "motion" },
  stereo_spread: { low: 0, high: 1, integral: false, zone: "space" },
  unison_blend: { low: 0, high: 1, integral: false, zone: "space" },
  unison_detune: { low: 0, high: 10, integral: false, zone: "space" },
  wave_frame: { low: 0, high: 256, integral: false, zone: "motion" },
  spectral_morph_amount: { low: 0, high: 1, integral: false, zone: "motion" },
  distortion_amount: { low: 0, high: 1, integral: false, zone: "dirt" },
  cutoff: { low: 8, high: 136, integral: false, zone: "tone" },
  resonance: { low: 0, high: 1, integral: false, zone: "tone" },
  drive: { low: 0, high: 20, integral: false, zone: "dirt" },
  keytrack: { low: -1, high: 1, integral: false, zone: "tone" },
  mix: { low: 0, high: 1, integral: false, zone: "space" },
  attack: { low: 0, high: 2.37842, integral: false, zone: "attack" },
  decay: { low: 0, high: 2.37842, integral: false, zone: "motion" },
  sustain: { low: 0, high: 1, integral: false, zone: "tone" },
  release: { low: 0, high: 2.37842, integral: false, zone: "motion" },
  dry_wet: { low: 0, high: 1, integral: false, zone: "space" },
  feedback: { low: -0.95, high: 0.95, integral: false, zone: "motion" },
  mod_depth: { low: 0, high: 1, integral: false, zone: "motion" },
  spread: { low: 0, high: 1, integral: false, zone: "space" },
  decay_time: { low: -6, high: 6, integral: false, zone: "space" },
  size: { low: 0, high: 1, integral: false, zone: "space" },
  pre_high_cutoff: { low: 0, high: 128, integral: false, zone: "tone" },
  pre_low_cutoff: { low: 0, high: 128, integral: false, zone: "tone" },
  filter_cutoff: { low: 8, high: 136, integral: false, zone: "tone" },
};

const SAFE_PARAMETER_PREFIXES = [
  "osc_1_",
  "osc_2_",
  "osc_3_",
  "noise_",
  "distortion_",
  "compressor_",
  "flanger_",
  "phaser_",
  "filter_1_",
  "filter_2_",
  "env_1_",
  "env_2_",
  "chorus_",
  "delay_",
  "reverb_",
];

export function safeScalarParameterKeys(settings) {
  return Object.keys(settings || {})
    .filter((key) => {
      const value = settings[key];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return false;
      }
      if (!SAFE_PARAMETER_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        return false;
      }
      if (/_on$|_style$|_model$|_destination$|_filter_input$|_midi_track$|_sync$|_tempo$|_voices$/.test(key)) {
        return false;
      }
      if (/_attack_power$|_decay_power$|_release_power$|_delay$|_hold$/.test(key)) {
        return false;
      }
      if (key.includes("formant_") || key.endsWith("blend_transpose")) {
        return false;
      }
      return Boolean(parameterConfigForKey(key));
    })
    .sort();
}

export function parameterConfigForKey(key) {
  // Native Vital units: see mtytel/vital src/common/synth_parameters.cpp.
  const exact = {
    phaser_mod_depth: { low: 0, high: 48, zone: "motion" },
    reverb_low_shelf_cutoff: { low: 0, high: 128, zone: "tone" },
    reverb_high_shelf_cutoff: { low: 0, high: 128, zone: "tone" },
    distortion_drive: { low: -30, high: 30, zone: "dirt" },
    flanger_dry_wet: { low: 0, high: 0.5, zone: "space" },
    flanger_feedback: { low: -1, high: 1, zone: "motion" },
    delay_feedback: { low: -1, high: 1, zone: "motion" },
    compressor_attack: { low: 0, high: 1, zone: "attack" },
    compressor_release: { low: 0, high: 1, zone: "motion" },
  }[key];
  if (exact) return { integral: false, ...exact };
  if (/^osc_[123]_(distortion|spectral_morph)_spread$/.test(key)) {
    return { low: -0.5, high: 0.5, integral: false, zone: "motion" };
  }
  for (const [suffix, config] of Object.entries(SAFE_PARAMETER_BOUNDS).sort(([a], [b]) => b.length - a.length)) {
    if (key.endsWith("_" + suffix)) {
      return config;
    }
  }
  return null;
}

export function presetSummary(data) {
  const settings = data.settings || {};
  const sample = settings.sample;
  const wavetables = settings.wavetables;
  const modulations = settings.modulations;
  const scalarKeys = safeScalarParameterKeys(settings);

  return {
    name: data.preset_name || data.preset_style || "Untitled Preset",
    author: data.author || "Unknown author",
    sampleName: sample && typeof sample === "object" ? sample.name || "None" : "None",
    wavetableCount: Array.isArray(wavetables) ? wavetables.length : 0,
    modulationCount: Array.isArray(modulations)
      ? modulations.filter((item) => typeof item === "object" && item && Object.values(item).some((value) => ![0, 0, "", false, null].includes(value))).length
      : 0,
    scalarKeys,
    macroCount: ["macro1", "macro2", "macro3", "macro4"].filter((key) => data[key]).length,
  };
}

export function buildPresetMutateStrategy(input = {}) {
  return {
    tone: Number(input.tone ?? input.brightness ?? 0) / 100,
    motion: Number(input.motion ?? 0) / 100,
    attack: Number(input.attack ?? 0) / 100,
    space: Number(input.space ?? input.width ?? 0) / 100,
    dirt: Number(input.dirt ?? 0) / 100,
    amount: Number(input.amount ?? 50) / 100,
  };
}

function mutateValue(key, value, config, rng, strategy, intensity, role) {
  const amount = clamp(strategy.amount ?? 0.5);
  if (amount === 0 || value < config.low || value > config.high) return Number(value);
  const span = config.high - config.low;
  const baseScale = span * amount * 0.17 * intensity;
  const randomOffset = (rng() * 2 - 1) * baseScale;

  let directedOffset = 0;
  if (config.zone === "tone") {
    directedOffset = span * strategy.tone * 0.12 * intensity;
  } else if (config.zone === "motion") {
    directedOffset = span * strategy.motion * 0.12 * intensity;
  } else if (config.zone === "attack") {
    directedOffset = span * strategy.attack * -0.12 * intensity;
  } else if (config.zone === "dirt") {
    directedOffset = span * strategy.dirt * 0.14 * intensity;
  } else if (config.zone === "space") {
    directedOffset = span * strategy.space * 0.1 * intensity;
  }

  let roleOffset = 0;
  if (role) {
    if (config.zone === "tone") {
      roleOffset = span * (role.toneBias ?? 0) * 0.08 * intensity;
    } else if (config.zone === "motion") {
      roleOffset = span * (role.motionBias ?? 0) * 0.08 * intensity;
    } else if (config.zone === "dirt") {
      roleOffset = span * (role.dirtBias ?? 0) * 0.1 * intensity;
    } else if (config.zone === "space") {
      roleOffset = span * (role.spaceBias ?? 0) * 0.08 * intensity;
    }
  }

  const mutated = clamp(Number(value) + randomOffset + (directedOffset + roleOffset) * amount, config.low, config.high);
  return config.integral ? Math.round(mutated) : mutated;
}

function chooseParameterPool(keys, strategy, role) {
  const scored = keys.map((key) => {
    const config = parameterConfigForKey(key);
    let score = 1;
    if (config?.zone === "tone") {
      score += Math.abs(strategy.tone) * 1.5;
    }
    if (config?.zone === "motion") {
      score += Math.abs(strategy.motion) * 1.5;
    }
    if (config?.zone === "attack") {
      score += Math.abs(strategy.attack) * 1.5;
    }
    if (config?.zone === "dirt") {
      score += Math.abs(strategy.dirt) * 1.8;
    }
    if (config?.zone === "space") {
      score += Math.abs(strategy.space) * 1.5;
    }
    if (role?.preferredZones?.includes(config?.zone)) {
      score += 1.15;
    }
    if (role?.preferredPrefixes?.some((prefix) => key.startsWith(prefix))) {
      score += 0.85;
    }
    return { key, score };
  });

  return scored.sort((left, right) => right.score - left.score);
}

function buildVariantDescription(role, strategy) {
  const descriptors = [];
  if (strategy.tone < -0.2) {
    descriptors.push("darker");
  } else if (strategy.tone > 0.2) {
    descriptors.push("brighter");
  }

  if (strategy.motion < -0.2) {
    descriptors.push("steadier");
  } else if (strategy.motion > 0.2) {
    descriptors.push("more animated");
  }

  if (strategy.attack < -0.2) {
    descriptors.push("softer attack");
  } else if (strategy.attack > 0.2) {
    descriptors.push("harder attack");
  }

  if (strategy.space < -0.2) {
    descriptors.push("narrower");
  } else if (strategy.space > 0.2) {
    descriptors.push("wider");
  }

  if (strategy.dirt > 0.25) {
    descriptors.push("grittier");
  } else if (strategy.dirt < -0.25) {
    descriptors.push("cleaner");
  }

  if (!descriptors.length) {
    descriptors.push("balanced");
  }

  return `${role.label} variation leaning ${descriptors.join(", ")}.`;
}

function controlValue(controls, key, fallback) {
  return String(controls?.[key] ?? Math.round(fallback * 100));
}

function developVitalMotion(settings, amount, changedParameters) {
  const rates = new Set();
  for (const [index, route] of (Array.isArray(settings.modulations) ? settings.modulations : []).entries()) {
    if (!/^lfo_[1-8]$/.test(route?.source) || !route.destination || settings[`modulation_${index + 1}_bypass`]) continue;
    const depth = `modulation_${index + 1}_amount`;
    const value = settings[depth];
    if (!Number.isFinite(value) || !value || Math.abs(value) > 1) continue;
    const next = clamp(value * (1 + amount * .3), -1, 1);
    if (next !== value) {
      settings[depth] = next;
      changedParameters.push(depth);
    }
    if (settings[`${route.source}_sync`] === 0) rates.add(`${route.source}_frequency`);
  }
  for (const rate of rates) {
    const value = settings[rate];
    if (!Number.isFinite(value) || value < -5 || value >= 6) continue;
    settings[rate] = Math.min(6, value + amount * .6);
    changedParameters.push(rate);
  }
}

export function generatePresetVariants({ settingsVersion, presetName, accurate = true, preservePitch = true, sourcePreset, strategy, controls = {}, variationSeed = 0, focused = false }) {
  const source = sourcePreset;
  if (!source?.data?.settings) {
    return [];
  }

  const sourceName = settingsVersion >= 6 ? vitalSourceName(source, presetName) : undefined;
  const summary = source.summary || presetSummary(source.data);
  const scalarKeys = summary.scalarKeys || safeScalarParameterKeys(source.data.settings);
  const roles = FREE_VARIANT_ROLES;
  const amountValue = controlValue(controls, "amount", strategy.amount);
  const toneValue = controlValue(controls, "tone", strategy.tone);
  const motionValue = controlValue(controls, "motion", strategy.motion);
  const attackValue = controlValue(controls, "attack", strategy.attack);
  const spaceValue = controlValue(controls, "space", strategy.space);
  const dirtValue = controlValue(controls, "dirt", strategy.dirt);

  function legacyChanges(settings, rng, role, index) {
    const changedParameters = [];
    const baseChanges = 8;
    const changeCount = clamp(Math.round(baseChanges + strategy.amount * 16 + (index % 4) * 2), 6, 22);
    const candidateKeys = focused ? [] : chooseParameterPool(scalarKeys, strategy, role).slice(0, Math.max(changeCount * 2, 12));
    const chosen = [];

    while (chosen.length < Math.min(changeCount, candidateKeys.length)) {
      const item = candidateKeys[Math.floor(rng() * candidateKeys.length)];
      if (!item || chosen.includes(item.key)) {
        continue;
      }
      chosen.push(item.key);
    }

    const focusFor = key => {
      if (role.key === "darker") {
        if (/^filter_[12]_cutoff$/.test(key)) return -1;
        if (/^osc_[123]_level$|^noise_level$/.test(key)) return -.35;
        return 0;
      }
      return /^(chorus|flanger|phaser|delay)_(dry_wet|mod_depth|feedback)$|^osc_[123]_frame_spread$/.test(key) ? .65 : 0;
    };
    const selected = focused ? scalarKeys.filter(key =>
      !/_(transpose|tune|pan|level|sustain)$/.test(key) || role.key === "darker" && focusFor(key)) : chosen;
    for (const key of selected) {
      const config = parameterConfigForKey(key);
      if (!config) {
        continue;
      }
      const value = settings[key];
      const nextValue = focused ? focusedMutation({
        role: role.key, amount: strategy.amount, current: value, ...config, focus: focusFor(key), rng,
        bias: strategy[config.zone] || 0,
      }) : mutateValue(key, value, config, rng, strategy, role.multiplier, role);
      if (Number(nextValue) !== Number(settings[key])) {
        settings[key] = nextValue;
        changedParameters.push(key);
      }
    }
    if (focused && role.key === "more-motion" && strategy.amount > 0) {
      developVitalMotion(settings, strategy.amount, changedParameters);
    }
    return changedParameters;
  }

  return roles.map((role, index) => {
    const rng = createRng(hashString(`standard:${source.variationSourceKey ?? source.fileName}:${role.key}:${amountValue}:${toneValue}:${motionValue}:${attackValue}:${spaceValue}:${dirtValue}:${variationSeed}`));
    const data = cloneJson(source.data);
    const settings = data.settings;
    const changedParameters = accurate ? mutateVital({
      settingsVersion, settings, keys: scalarKeys, configFor: parameterConfigForKey, role, strategy, rng, preservePitch,
      scale: 1,
    }) : legacyChanges(settings, rng, role, index);

    const resultRole = settingsVersion >= 6 ? vitalResultRole(role, index, changedParameters, strategy.amount ?? .5) : role;
    const directionUnavailable = resultRole !== role && strategy.amount !== 0;
    const baseName = (sourceName ?? summary.name).replace(/\s+\/\s+(Closest|Darker|More Motion|Bolder|Wilder|.+\s\d+)$/i, "").trim();
    data.preset_name = `${baseName} / ${resultRole.nameSuffix}`;
    data.comments = resultRole !== role ? resultRole.groupDescription :
      accurate || focused ? focusedRoleDescription(role.key) : buildVariantDescription(role, strategy);

    return {
      role: resultRole, sourceName, directionUnavailable,
      groupKey: role.groupKey || "variants",
      groupLabel: resultRole.groupLabel || "Variants",
      groupDescription: resultRole.groupDescription || "Three starter mutations generated from the loaded preset.",
      name: data.preset_name,
      description: data.comments,
      changedParameters,
      data,
      downloadName: `${slugifyFilename(data.preset_name)}.vital`,
    };
  });
}
