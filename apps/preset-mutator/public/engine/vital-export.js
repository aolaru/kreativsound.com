import { voiceVital } from "../../../preset-engine/vital.js";
import { finishVitalSettings } from "../../../preset-engine/generated.js";
import { registerSemitones, clamp, cloneJson, sanitizeFileName } from "./common.js";

export const SEED_BY_FAMILY = {
  pad: "KS Frozen Hollow.vital",
  pluck: "KS Dread Lantern.vital",
  bass: "KS Iron Wake.vital",
  texture: "KS Shadow Archive.vital",
};

function clearInheritedModulations(settings) {
  if (!Array.isArray(settings.modulations)) {
    return;
  }

  // The family seeds are expressive patches. Their LFO and macro routes must
  // not override the explicit parameter map of a newly generated preset.
  settings.modulations = settings.modulations.map((modulation) => {
    if (!modulation || typeof modulation !== "object") {
      return modulation;
    }

    return {
      ...modulation,
      destination: "",
      source: "",
    };
  });
}

export function applyParameterMapToPreset(seedData, preset) {
  const rendered = cloneJson(seedData);
  const settings = rendered.settings || {};

  for (const [key, value] of Object.entries(preset.parameterMap || {})) {
    if (key.startsWith("_")) {
      continue;
    }
    if (typeof value === "boolean") {
      settings[key] = value ? 1 : 0;
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      settings[key] = value;
    }
  }

  clearInheritedModulations(settings);
  settings.osc_1_on = 1;
  settings.osc_2_on = 1;
  settings.osc_3_on = settings.osc_3_on ? 1 : 0;
  settings.sample_on = 0;
  settings.sample_level = 0;
  settings.filter_2_on = 0;
  settings.filter_1_on = 1;
  settings.flanger_dry_wet = clamp(settings.flanger_dry_wet || 0, 0, 0.16);
  settings.phaser_dry_wet = clamp(settings.phaser_dry_wet || 0, 0, 0.16);
  settings.compressor_mix = 0;
  settings.chorus_on = settings.chorus_dry_wet > 0.01 ? 1 : 0;
  settings.reverb_on = settings.reverb_dry_wet > 0.01 ? 1 : 0;
  settings.distortion_on = settings.distortion_mix > 0.01 ? 1 : 0;
  settings.flanger_on = settings.flanger_dry_wet > 0.01 ? 1 : 0;
  settings.phaser_on = settings.phaser_dry_wet > 0.01 ? 1 : 0;
  settings.osc_1_unison_voices = Math.round(clamp(settings.osc_1_unison_voices, 1, 8));
  settings.osc_2_unison_voices = Math.round(clamp(settings.osc_2_unison_voices, 1, 8));
  if (preset.accurate) finishVitalSettings(settings, preset, true);
  if (preset.vitalRecipe) voiceVital(rendered, preset);
  const transpose = preset.vitalRecipe ? 0 : registerSemitones(preset);
  for (let oscillator = 1; oscillator <= 3; oscillator += 1) {
    const key = `osc_${oscillator}_transpose`;
    settings[key] = clamp(Number(settings[key] || 0) + transpose, -48, 48);
  }
  if (!preset.vitalRecipe) settings.preset_name = preset.name;

  rendered.settings = settings;
  rendered.author = "Preset Mutator Free";
  rendered.comments = preset.summary;
  rendered.preset_style = preset.familyKey.charAt(0).toUpperCase() + preset.familyKey.slice(1);
  rendered.macro1 = "Tone";
  rendered.macro2 = "Motion";
  rendered.macro3 = "Space";
  rendered.macro4 = "Drive";

  return rendered;
}

export function buildVitalPresetPayload(seedData, preset) {
  return {
    fileName: `${sanitizeFileName(preset.name)}.vital`,
    data: applyParameterMapToPreset(seedData, preset),
  };
}

export function createVitalPresetBlob(seedData, preset) {
  const payload = buildVitalPresetPayload(seedData, preset);
  return {
    fileName: payload.fileName,
    blob: new Blob([JSON.stringify(payload.data)], { type: "application/json;charset=utf-8" }),
  };
}
