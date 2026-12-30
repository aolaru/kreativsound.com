import {
  applyGeneratedPresetToPigments,
  buildPigmentsBank,
  parsePigmentsBank,
} from "./pigments-format.js";
import { slugifyFilename } from "./common.js";

export { parsePigmentsBank };

export function createPigmentsPresetBlob(seedText, preset) {
  const presetText = applyGeneratedPresetToPigments(seedText, preset);
  const bytes = buildPigmentsBank(presetText, preset.name, !preset.nativeRecipe);
  return {
    fileName: `${slugifyFilename(preset.name, "Preset Mutator Pro Pigments")}.pgtx`,
    blob: new Blob([bytes], { type: "application/zip" }),
  };
}

export function createPigmentsVariantBlob(variant) {
  const bytes = buildPigmentsBank(variant.presetText, variant.name, !variant.nativeRecipe);
  return {
    fileName: `${slugifyFilename(variant.name, "Preset Mutator Pro Pigments Variant")}.pgtx`,
    blob: new Blob([bytes], { type: "application/zip" }),
  };
}
