import { voiceVital } from "../../../preset-engine/vital.js";
import { finishVitalSettings } from "../../../preset-engine/generated.js";
import { registerSemitones, clamp, cloneJson, sanitizeFileName } from "./common.js";
import { restoreLockedVitalComponents } from "./variation-controls.js";

export const SEED_BY_FAMILY = {
  pad: "KS Frozen Hollow.vital",
  pluck: "KS Dread Lantern.vital",
  bass: "KS Iron Wake.vital",
  texture: "KS Shadow Archive.vital",
};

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

  if (Number.isFinite(settings.osc_1_unison_voices)) {
    settings.osc_1_unison_voices = Math.round(clamp(settings.osc_1_unison_voices, 1, 8));
  }
  if (Number.isFinite(settings.osc_2_unison_voices)) {
    settings.osc_2_unison_voices = Math.round(clamp(settings.osc_2_unison_voices, 1, 8));
  }
  if (preset.accurate) finishVitalSettings(settings, preset, false);
  if (preset.vitalRecipe) voiceVital(rendered, preset);
  const transpose = preset.vitalRecipe ? 0 : registerSemitones(preset);
  for (let oscillator = 1; oscillator <= 3; oscillator += 1) {
    const key = `osc_${oscillator}_transpose`;
    settings[key] = clamp(Number(settings[key] || 0) + transpose, -48, 48);
  }
  if (preset.variationReference && preset.componentLocks) {
    const reference = applyParameterMapToPreset(seedData, preset.variationReference);
    restoreLockedVitalComponents(settings, reference.settings, preset.componentLocks);
  }
  if (!preset.vitalRecipe) settings.preset_name = preset.name;

  rendered.settings = settings;
  rendered.author = "Preset Mutator";
  rendered.comments = preset.summary;
  rendered.preset_name = preset.name;
  rendered.preset_style = preset.familyKey.charAt(0).toUpperCase() + preset.familyKey.slice(1);
  rendered.macro1 ||= "Tone";
  rendered.macro2 ||= "Motion";
  rendered.macro3 ||= "Space";
  rendered.macro4 ||= "Drive";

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
