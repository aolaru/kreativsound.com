import { mountFree as mount } from "/preset-upgrade.js";
import { buildSurgeScratchPack, surgeScratchReadings } from "../../preset-engine/surge-scratch.js";
import { buildScratchProfile } from "./engine/scratch-engine.js";
import { createRng, hashString } from "./engine/common.js";
export { chooseEntry } from "/preset-upgrade.js";

export const mountFree = options => mount({
  ...options, buildScratchProfile, buildSurgeScratchPack, surgeScratchReadings, createRng, hashString,
});
