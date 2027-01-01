import { soundRecipe, tuneGenerated } from "./sound-direction.js";
import { guideProfile, nativeIntensity, prepareGenerated, vitalIntensity } from "../../../preset-engine/generated.js";
import { buildDiversePack, clamp, familyLabel, formatHz, lerp, noteName, vary } from "./common.js";
import { chooseVelvetTemplate } from "./velvet-template-library.js";
import { directionScale, finishGeneratedVariant, normalizeVariationOptions, shapeForDirection } from "./variation-controls.js";

export const AUDIO_PRO_PACK_COUNT = 32;

const PRO_TOPOLOGIES = ["foundation", "layered", "textural", "focused"];

const FAMILY_MIX_LIMITS = {
  pad: { volume: 5600, reverb: 0.62, delay: 0.3, feedback: 0.48, distortion: 0.34, compressor: 0.46 },
  pluck: { volume: 5200, reverb: 0.36, delay: 0.26, feedback: 0.34, distortion: 0.3, compressor: 0.4 },
  bass: { volume: 5000, reverb: 0.18, delay: 0.12, feedback: 0.24, distortion: 0.44, compressor: 0.54 },
  texture: { volume: 5400, reverb: 0.68, delay: 0.38, feedback: 0.56, distortion: 0.4, compressor: 0.42 },
};

function topologyMap(family, topology, { movement, noise, width, brightness }) {
  const layerLevel = family === "bass" ? 0.1 : 0.16 + movement * 0.14;
  const textureLevel = 0.04 + noise * 0.24;
  const maps = {
    foundation: { osc_3_level: layerLevel * 0.45, noise_level: textureLevel * 0.35, flanger_dry_wet: 0.03 + movement * 0.06, phaser_dry_wet: 0.02 + movement * 0.05, macro_control_1: 0.46, macro_control_2: 0.34, macro_control_3: 0.4, macro_control_4: 0.32, lfo_1_frequency: 0.24 + movement * 0.42 },
    layered: { osc_3_level: layerLevel, osc_3_stereo_spread: clamp(width * 0.82), noise_level: textureLevel * 0.45, flanger_dry_wet: 0.04 + movement * 0.08, phaser_dry_wet: 0.02 + movement * 0.06, macro_control_1: 0.58, macro_control_2: 0.5, macro_control_3: 0.66, macro_control_4: 0.36, lfo_1_frequency: 0.36 + movement * 0.64 },
    textural: { osc_3_level: layerLevel * 0.72, noise_level: textureLevel, flanger_dry_wet: 0.05 + movement * 0.14, phaser_dry_wet: 0.04 + noise * 0.14, macro_control_1: 0.42, macro_control_2: 0.72, macro_control_3: 0.58, macro_control_4: 0.6, lfo_1_frequency: 0.52 + movement * 0.96 },
    focused: { osc_3_level: layerLevel * 0.28, noise_level: textureLevel * 0.18, osc_2_level: family === "bass" ? 0.18 + brightness * 0.16 : 0.2 + brightness * 0.34, flanger_dry_wet: 0.02, phaser_dry_wet: 0.01, macro_control_1: 0.34, macro_control_2: 0.22, macro_control_3: 0.3, macro_control_4: 0.24, lfo_1_frequency: 0.16 + movement * 0.28 },
  };
  return maps[topology] || maps.foundation;
}

function percentValue(value) {
  return Number(value || 0) / 100;
}

export function determineAudioFamily(analysis, requestedMode = "auto") {
  if (requestedMode !== "auto") {
    return requestedMode;
  }

  if (analysis.pitchHz > 0 && analysis.pitchHz < 160 && analysis.centroidHz < 1800) {
    return "bass";
  }
  if (analysis.onsetRatio < 0.18 && analysis.sustainRatio < 0.32) {
    return "pluck";
  }
  if (analysis.sustainRatio > 0.68 && analysis.movement < 0.24) {
    return "pad";
  }
  return "texture";
}

export function buildAudioProfile(analysis, options = {}) {
  const brightnessBias = percentValue(options.brightnessBias);
  const movementBias = percentValue(options.movementBias);
  const attackBias = percentValue(options.attackBias);
  const family = determineAudioFamily(analysis, options.inputMode || "auto");

  const durationShape = clamp((Number(analysis.duration) || 0) / 14);
  return {
    family,
    brightness: clamp(analysis.centroidHz / 6000 + brightnessBias * 0.35),
    body: clamp(1 - analysis.centroidHz / 9000 + (analysis.pitchHz > 0 && analysis.pitchHz < 220 ? 0.12 : 0)),
    attack: clamp(1 - analysis.onsetRatio + attackBias * 0.3),
    sustain: clamp(analysis.sustainRatio + (durationShape - 0.32) * 0.18),
    movement: clamp(analysis.movement * 1.4 + movementBias * 0.35),
    noise: clamp(analysis.flatness * 1.8 + analysis.zeroCrossRate * 8),
    width: clamp(analysis.stereoWidth * 1.2),
    wetness: clamp(0.1 + durationShape * 0.22),
    wash: clamp(0.04 + durationShape * 0.2),
    mutationAmount: Number(options.mutationAmount ?? 50) / 100,
    dirtBias: percentValue(options.dirtBias),
    widthBias: percentValue(options.widthBias),
    pitchHz: analysis.pitchHz,
  };
}

function chooseOscillator(family, brightness, noise) {
  if (family === "bass") {
    return brightness < 0.35 ? "Basic Shapes / Sine-Saw" : "Basic Shapes / Saw";
  }
  if (family === "pluck") {
    return brightness > 0.55 ? "Bright Digital / Glassy" : "Basic Shapes / Triangle-Saw";
  }
  if (family === "texture") {
    return noise > 0.42 ? "Spectral Texture / Noisy WT" : "Complex Warp / Hollow";
  }
  return brightness > 0.6 ? "Smooth Harmonics / Wide WT" : "Basic Shapes / Triangle";
}

function buildAudioVariantName(profile) {
  const adjectivePools = {
    pad: {
      dark: ["Velvet", "Nocturne", "Shadow", "Ash", "Dusk"],
      bright: ["Lumen", "Glass", "Silver", "Halo", "Prism"],
      neutral: ["Soft", "Quiet", "Pale", "Still", "Cold"],
    },
    pluck: {
      dark: ["Ember", "Smoked", "Copper", "Rust", "Cinder"],
      bright: ["Quartz", "Bright", "Crystal", "Neon", "Lucent"],
      neutral: ["Tight", "Clean", "Fine", "Wire", "Sharp"],
    },
    bass: {
      dark: ["Black", "Coal", "Deep", "Iron", "Stone"],
      bright: ["Chrome", "Steel", "Volt", "Signal", "Acid"],
      neutral: ["Low", "Sub", "Core", "Heavy", "Dense"],
    },
    texture: {
      dark: ["Dust", "Ghost", "Ruin", "Static", "Ash"],
      bright: ["Mist", "Signal", "Frost", "Glint", "Solar"],
      neutral: ["Thin", "Granite", "Hollow", "Drift", "Shiver"],
    },
  };

  const nounPools = {
    pad: ["Veil", "Bloom", "Meridian", "Archive", "Drift", "Canopy", "Haze", "Chamber"],
    pluck: ["Click", "Strike", "Tone", "Needle", "Petal", "Spark", "Key", "Pulse"],
    bass: ["Engine", "Vault", "Furnace", "Axis", "Pressure", "Coil", "Current", "Pulse"],
    texture: ["Fabric", "Horizon", "Moss", "Choir", "Canopy", "Bloom", "Field", "Static"],
  };

  const brightnessKey = profile.brightness > 0.58 ? "bright" : profile.brightness < 0.4 ? "dark" : "neutral";
  const adjectiveSource = adjectivePools[profile.family][brightnessKey];
  const nounSource = nounPools[profile.family];
  const moodOffset = profile.movement > 0.45 ? 2 : 0;
  const toneOffset = profile.noise > 0.38 ? 3 : profile.body > 0.62 ? 1 : 0;
  const registerOffset = profile.pitchHz > 0 ? Math.abs(Math.round(profile.pitchHz)) : 0;
  const adjectiveIndex = (profile.index + moodOffset + toneOffset + registerOffset) % adjectiveSource.length;
  const nounIndex = (profile.index * 2 + toneOffset + Math.round(profile.width * 10)) % nounSource.length;

  return `${adjectiveSource[adjectiveIndex]} ${nounSource[nounIndex]}`;
}

export function buildAudioPresetSummary({ family, brightness, movement, width, sustain, attack, register }) {
  const tone = brightness > 0.58 ? "brighter" : brightness < 0.42 ? "darker" : "balanced";
  const motion = movement > 0.5 ? "more animated" : movement < 0.3 ? "steadier" : "lightly moving";
  const space = width > 0.55 ? "with a wider image" : width < 0.3 ? "with a tighter image" : "with a centered image";
  const tail = sustain > 0.58 ? "longer tail" : sustain < 0.32 ? "shorter tail" : "controlled tail";
  const onset = attack > 0.62 ? "harder attack" : attack < 0.36 ? "softer attack" : "balanced attack";

  if (family === "bass") {
    return `${tone.charAt(0).toUpperCase() + tone.slice(1)} bass with ${onset}, ${space}, and a ${tail}.`;
  }
  if (family === "pluck") {
    return `${tone.charAt(0).toUpperCase() + tone.slice(1)} pluck with ${onset}, ${motion}, and a ${tail}.`;
  }
  if (family === "texture") {
    return `${tone.charAt(0).toUpperCase() + tone.slice(1)} texture around ${register}, ${motion}, and ${space}.`;
  }
  return `${tone.charAt(0).toUpperCase() + tone.slice(1)} pad around ${register} with ${onset}, ${motion}, and a ${tail}.`;
}

export function mapAudioProfileToVital(profile, index, options = {}) {
  const amountScale = options.amountScale ?? 1;
  const roleLabel = options.roleLabel ?? null;
  const family = profile.family;
  const generationSeed = profile.generationSeed ?? 0;
  const values = {
    brightness: vary(profile.brightness, 0.08 * amountScale, index, 1, 0, 1, generationSeed),
    body: vary(profile.body, 0.08 * amountScale, index, 2, 0, 1, generationSeed),
    attack: vary(profile.attack, 0.1 * amountScale, index, 3, 0, 1, generationSeed),
    sustain: vary(profile.sustain, 0.08 * amountScale, index, 4, 0, 1, generationSeed),
    movement: vary(profile.movement, 0.12 * amountScale, index, 5, 0, 1, generationSeed),
    noise: vary(profile.noise, 0.08 * amountScale, index, 6, 0, 1, generationSeed),
    width: vary(profile.width, 0.1 * amountScale, index, 7, 0, 1, generationSeed),
  };
  const { brightness, body, attack, sustain, movement, noise, width } = profile.accurate
    ? guideProfile(profile.baseProfile, roleLabel, values, profile.directionScale)
    : values;
  const oscMode = chooseOscillator(family, brightness, noise);
  const voices = family === "bass" ? Math.round(lerp(1, 3, width)) : Math.round(lerp(2, 8, width));
  const detune = family === "bass" ? lerp(0.02, 0.1, width) : lerp(0.05, 0.28, width);
  const filterCutoff = family === "bass" ? lerp(120, 2200, brightness) : lerp(320, 14000, brightness);
  const resonance = lerp(0.08, 0.45, 1 - body);
  const envAttack = family === "pluck" ? lerp(0.001, 0.08, 1 - attack) : lerp(0.01, 2.4, 1 - attack);
  const envDecay = family === "pluck" ? lerp(0.08, 1.4, sustain) : lerp(0.3, 3.4, sustain);
  const envSustain = family === "pluck" ? lerp(0.05, 0.6, sustain) : lerp(0.35, 0.96, sustain);
  const envRelease = family === "pluck" ? lerp(0.08, 1.8, sustain) : lerp(0.6, 6.5, sustain);
  const lfoRate = family === "texture" ? lerp(0.05, 1.8, movement) : lerp(0.08, 6.2, movement);
  const lfoDepth = lerp(0.04, 0.68, movement);
  const chorusMix = clamp((family === "bass" ? lerp(0.02, 0.18, width) : lerp(0.1, 0.58, width)) + (profile.wetness ?? 0) * 0.16);
  const reverbMix = clamp((family === "pluck" ? lerp(0.08, 0.28, sustain) : lerp(0.12, 0.62, sustain)) + (profile.wetness ?? 0) * 0.22 + (profile.wash ?? 0) * 0.18);
  const delayMix = clamp(0.02 + Math.max(0, profile.wetness ?? 0) * 0.12 + Math.max(0, profile.wash ?? 0) * 0.08);
  const distortion = clamp(lerp(0, 0.56, noise * 0.65 + brightness * 0.35) + (profile.drive ?? 0) * 0.16);
  const noiseLevel = lerp(0, 0.34, noise);
  const cutoffNormalized = clamp((filterCutoff - 120) / (14000 - 120));
  const register = profile.pitchHz > 0 ? noteName(profile.pitchHz) : "Unknown";
  const name = buildAudioVariantName({
    family,
    index,
    brightness,
    body,
    movement,
    noise,
    width,
    attack,
    sustain,
    pitchHz: profile.pitchHz,
  });
  const topology = profile.topology || PRO_TOPOLOGIES[index % PRO_TOPOLOGIES.length];
  const limits = FAMILY_MIX_LIMITS[family] || FAMILY_MIX_LIMITS.pad;

  return {
    name,
    roleLabel,
    family: familyLabel(family),
    familyKey: family,
    pitchHz: profile.pitchHz,
    templateFile: chooseVelvetTemplate(family, generationSeed, index, { brightness, body, movement, noise, width }),
    generationSeed,
    topology,
    summary: buildAudioPresetSummary({ family, brightness, movement, width, sustain, attack, register }),
    parameterMap: {
      osc_1_level: family === "bass" ? lerp(0.78, 0.98, body) : lerp(0.48, 0.86, body),
      osc_2_level: family === "bass" ? lerp(0.18, 0.42, brightness) : lerp(0.24, 0.72, brightness),
      volume: limits.volume,
      osc_1_unison_voices: voices,
      osc_2_unison_voices: Math.max(1, voices - (family === "bass" ? 1 : 0)),
      osc_1_unison_detune: detune,
      osc_2_unison_detune: clamp(detune * 1.14, 0.02, 0.35),
      osc_1_stereo_spread: width,
      osc_2_stereo_spread: clamp(width * 0.92, 0, 1),
      filter_1_cutoff: lerp(18, 92, cutoffNormalized),
      filter_1_resonance: resonance,
      filter_1_drive: lerp(0.2, 3.2, body * 0.5 + noise * 0.5),
      filter_1_keytrack: family === "bass" ? 0.75 : lerp(0.12, 0.52, brightness),
      filter_1_mix: 1,
      env_1_attack: clamp(envAttack / 2.5, profile.accurate ? 0 : 0.001, 1),
      env_1_decay: clamp(envDecay / 3.4, 0.02, 1),
      env_1_sustain: envSustain,
      env_1_release: clamp(envRelease / 6.5, profile.accurate ? 0 : 0.03, 1),
      chorus_dry_wet: Math.min(chorusMix, family === "bass" ? 0.18 : 0.56),
      chorus_mod_depth: clamp(0.12 + width * 0.6, 0, 1),
      chorus_feedback: clamp(0.08 + movement * 0.4, 0, 0.95),
      reverb_dry_wet: Math.min(reverbMix, limits.reverb),
      reverb_size: clamp(0.3 + sustain * 0.6 + (profile.wash ?? 0) * 0.16, 0, 1),
      reverb_decay_time: clamp(0.22 + sustain * 0.72 + (profile.wash ?? 0) * 0.2, 0, 1),
      delay_dry_wet: Math.min(delayMix, limits.delay),
      delay_feedback: Math.min(clamp(0.16 + movement * 0.28 + Math.max(0, profile.wash ?? 0) * 0.16, 0, 0.95), limits.feedback),
      delay_filter_cutoff: clamp(36 + brightness * 44 + (profile.drive ?? 0) * 6, 0, 127),
      distortion_mix: Math.min(distortion, limits.distortion),
      distortion_drive: lerp(0.1, 4, clamp(distortion + Math.max(0, profile.drive ?? 0) * 0.18)),
      filter_fx_cutoff: lerp(26, 86, brightness) - (profile.drive ?? 0) * 8,
      filter_fx_resonance: clamp(0.08 + noise * 0.26 + Math.max(0, profile.drive ?? 0) * 0.12, 0, 1),
      compressor_mix: limits.compressor,
      ...topologyMap(family, topology, { movement, noise, width, brightness }),
    },
    parameters: [
      ["Oscillator", oscMode],
      ["Unison Voices", String(voices)],
      ["Detune", `${detune.toFixed(2)}`],
      ["Filter Cutoff", formatHz(filterCutoff)],
      ["Resonance", `${Math.round(resonance * 100)}%`],
      ["Env Attack", `${envAttack.toFixed(2)} s`],
      ["Env Decay", `${envDecay.toFixed(2)} s`],
      ["Env Sustain", `${Math.round(envSustain * 100)}%`],
      ["Env Release", `${envRelease.toFixed(2)} s`],
      ["LFO Rate", `${lfoRate.toFixed(2)} Hz`],
      ["LFO Depth", `${Math.round(lfoDepth * 100)}%`],
      ["Chorus Mix", `${Math.round(chorusMix * 100)}%`],
      ["Reverb Mix", `${Math.round(reverbMix * 100)}%`],
      ["Delay Mix", `${Math.round(delayMix * 100)}%`],
      ["Distortion", `${Math.round(distortion * 100)}%`],
      ["Noise Level", `${Math.round(noiseLevel * 100)}%`],
    ],
  };
}

export function shapeAudioProfile(baseProfile, recipe, index) {
  const mutationScale = 0.55 + (baseProfile.mutationAmount ?? 0.5) * 1.15;
  const spread = (fallback) => fallback * mutationScale;
  const generationSeed = baseProfile.generationSeed ?? 0;

  return {
    ...baseProfile,
    family: recipe.family || baseProfile.family,
    brightness: vary(clamp(baseProfile.brightness + (recipe.brightness ?? 0)), spread(recipe.spread ?? 0.07), index, 21, 0, 1, generationSeed),
    body: vary(clamp(baseProfile.body + (recipe.body ?? 0)), spread(recipe.spread ?? 0.06), index, 22, 0, 1, generationSeed),
    attack: vary(clamp(baseProfile.attack + (recipe.attack ?? 0)), spread(recipe.spread ?? 0.08), index, 23, 0, 1, generationSeed),
    sustain: vary(clamp(baseProfile.sustain + (recipe.sustain ?? 0)), spread(recipe.spread ?? 0.07), index, 24, 0, 1, generationSeed),
    movement: vary(clamp(baseProfile.movement + (recipe.movement ?? 0)), spread(recipe.spread ?? 0.09), index, 25, 0, 1, generationSeed),
    noise: vary(clamp(baseProfile.noise + (recipe.noise ?? 0) + (baseProfile.dirtBias ?? 0) * 0.18), spread(recipe.spread ?? 0.07), index, 26, 0, 1, generationSeed),
    width: vary(clamp(baseProfile.width + (recipe.width ?? 0) + (baseProfile.widthBias ?? 0) * 0.18), spread(recipe.spread ?? 0.08), index, 27, 0, 1, generationSeed),
    wetness: vary(clamp((baseProfile.wetness ?? 0.18) + (recipe.wetness ?? 0)), spread(recipe.spread ?? 0.05), index, 28, 0, 1, generationSeed),
    wash: vary(clamp((baseProfile.wash ?? 0.12) + (recipe.wash ?? 0)), spread(recipe.spread ?? 0.05), index, 29, 0, 1, generationSeed),
    drive: vary(clamp((baseProfile.drive ?? 0.08) + (recipe.drive ?? 0)), spread(recipe.spread ?? 0.05), index, 30, 0, 1, generationSeed),
  };
}

export function buildAudioProPack(profile, generationSeed = 0, rawOptions = {}) {
  const options = normalizeVariationOptions(rawOptions);
  if (rawOptions.accurate !== false) profile = { ...profile, accurate: true, baseProfile: profile, directionScale: directionScale(options) };
  const reference = mapAudioProfileToVital({ ...profile, generationSeed: 0, topology: "foundation" }, 0, { amountScale: 0, roleLabel: "Baseline" });
  if (profile.accurate) prepareGenerated(reference);
  const native = profile.accurate && rawOptions.nativeRecipe !== false;
  const baseline = native ? nativeIntensity(reference, reference, 0) : reference;
  const recipes = [
    { role: "Closest", brightness: -0.02, movement: -0.02, spread: 0.04, amountScale: 0.85 },
    { role: "Closest", brightness: 0.03, width: 0.04, spread: 0.04, amountScale: 0.85 },
    { role: "Darker", brightness: -0.16, body: 0.08, spread: 0.05, amountScale: 1 },
    { role: "Darker", brightness: -0.12, sustain: 0.06, noise: 0.03, drive: 0.03, spread: 0.05, amountScale: 1 },
    { role: "Brighter", brightness: 0.16, body: -0.04, wetness: 0.04, spread: 0.05, amountScale: 1 },
    { role: "Brighter", brightness: 0.12, width: 0.08, movement: 0.04, wetness: 0.06, spread: 0.05, amountScale: 1 },
    { role: "Steadier", movement: -0.18, sustain: 0.05, wash: -0.05, spread: 0.05, amountScale: 0.95 },
    { role: "Steadier", movement: -0.12, width: -0.06, body: 0.05, wetness: -0.04, spread: 0.05, amountScale: 0.95 },
    { role: "More Motion", movement: 0.2, width: 0.08, wetness: 0.03, spread: 0.06, amountScale: 1.05 },
    { role: "More Motion", movement: 0.16, brightness: 0.05, noise: 0.04, drive: 0.04, spread: 0.06, amountScale: 1.05 },
    { role: "Wider", width: 0.18, sustain: 0.04, wetness: 0.04, spread: 0.05, amountScale: 1 },
    { role: "Wider", width: 0.14, movement: 0.06, brightness: 0.04, wash: 0.05, spread: 0.05, amountScale: 1 },
    { role: "Tighter", width: -0.14, body: 0.08, wetness: -0.06, wash: -0.05, spread: 0.05, amountScale: 0.95 },
    { role: "Tighter", width: -0.1, movement: -0.06, attack: 0.05, drive: 0.03, spread: 0.05, amountScale: 0.95 },
    { role: "Textured", noise: 0.18, movement: 0.08, wash: 0.05, spread: 0.06, amountScale: 1.05 },
    { role: "Textured", noise: 0.14, brightness: -0.04, width: 0.04, drive: 0.05, spread: 0.06, amountScale: 1.05 },
  ];

  return buildDiversePack(AUDIO_PRO_PACK_COUNT, (index, retry) => {
    const seededProfile = { ...profile, generationSeed: generationSeed + retry * 7919 };
    const recipe = soundRecipe(options.sound, index, recipes[index % recipes.length]);
    const topology = PRO_TOPOLOGIES[Math.floor(index / (recipes.length / PRO_TOPOLOGIES.length)) % PRO_TOPOLOGIES.length];
    const shaped = shapeForDirection(profile, { ...shapeAudioProfile(seededProfile, recipe, index), topology }, index, options);
    const candidate = mapAudioProfileToVital(shaped, index, {
      amountScale: (recipe.amountScale ?? 1) * directionScale(options),
      roleLabel: recipe.role,
    });
    if (recipe.depth && profile.mutationAmount) {
      candidate.focusDepth = recipe.depth;
      candidate.name = candidate.name + " · " + recipe.role;
    }
    const preset = finishGeneratedVariant(candidate, reference, options, index, native);
    if (native && preset.variationReference) preset.variationReference = baseline;
    const result = native ? nativeIntensity(preset, reference, profile.mutationAmount)
      : rawOptions.settingsVersion >= 6 ? vitalIntensity(preset, reference, profile, rawOptions.settingsVersion)
      : profile.accurate ? prepareGenerated(preset) : preset;
    if (rawOptions.settingsVersion !== 10) return result;
    return tuneGenerated(result, baseline, profile, options);
  }, options.direction === "stay-close" ? 0.003 : 0.01);
}
