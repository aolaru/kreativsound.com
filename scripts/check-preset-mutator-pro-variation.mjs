import { SOUND_DIRECTIONS, unavailableGenerated } from "../apps/preset-mutator-pro/public/engine/sound-direction.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decode } from "cbor-x";
import { Zstd } from "@hpcc-js/wasm-zstd";
import { buildScratchProfile, buildScratchProPack } from "../apps/preset-mutator-pro/public/engine/scratch-engine.js";
import { buildAudioProfile, buildAudioProPack } from "../apps/preset-mutator-pro/public/engine/audio-engine.js";
import { applyParameterMapToPreset } from "../apps/preset-mutator-pro/public/engine/vital-export.js";
import { applyGeneratedPresetToSerum2, generateSerum2PresetVariants, parseSerum2Container, summarizeSerum2Preset } from "../apps/preset-mutator-pro/public/engine/serum2-format.js";
import { applyGeneratedPresetToPigments, bytesToBinaryString, generatePigmentsPresetVariants, summarizePigmentsPreset } from "../apps/preset-mutator-pro/public/engine/pigments-format.js";
import { generatePresetVariants, presetSummary, parameterConfigForKey } from "../apps/preset-mutator-pro/public/engine/preset-mutate-engine.js";
import { COMPONENTS, normalizeVariationOptions, vitalComponent, serumComponent, pigmentsComponent } from "../apps/preset-mutator-pro/public/engine/variation-controls.js";

const base = new URL("../apps/preset-mutator-pro/public/", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, base));
const zstd = await Zstd.load();
const serum = parseSerum2Container(read("assets/seeds/serum2/raw/KS Serum 2 Base.SerumPreset"), { decode, decompress: (bytes) => zstd.decompress(bytes) }).data;
const pigments = bytesToBinaryString(read("assets/seeds/pigments/raw/KS Pigments Base.pgtpreset"));
const vitalCache = new Map();
function vitalSeed(preset) {
  const file = preset.templateFile;
  if (!vitalCache.has(file)) vitalCache.set(file, JSON.parse(read(`assets/seeds/vital/velvet-ruins/${file}`)));
  return vitalCache.get(file);
}
function pigmentScalars(text) {
  return Object.fromEntries([...text.matchAll(/(?:^| )(\d+) ([A-Za-z][A-Za-z\d_]*) (-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)(?= )/gi)]
    .filter((match) => Number(match[1]) === match[2].length)
    .map((match) => [match[2], Number(match[3])]));
}
function componentData(data, classify, locks) {
  return Object.fromEntries(Object.entries(data).filter(([key]) => locks[classify(key)]));
}
function assertLocked(actual, reference, classify, options, label) {
  assert.deepEqual(componentData(actual, classify, options.locks), componentData(reference, classify, options.locks), label);
}

const scratch = buildScratchProfile({ family: "pad", mood: "dark", register: "high", intent: "evolving glass", mutationAmount: 65 });
const audio = buildAudioProfile({ centroidHz: 1800, pitchHz: 146, onsetRatio: 0.3, sustainRatio: 0.7, movement: 0.35, flatness: 0.2, zeroCrossRate: 0.04, stereoWidth: 0.4, duration: 4 });
for (const [mode, build, profile] of [["scratch", buildScratchProPack, scratch], ["audio", buildAudioProPack, audio]]) {
  for (let mask = 1; mask < 16; mask += 1) {
    const options = normalizeVariationOptions({ direction: "reimagine", locks: Object.fromEntries(COMPONENTS.map((key, index) => [key, Boolean(mask & (1 << index))])) });
    const pack = build(profile, 1234, options);
    const laterPack = build(profile, 9876, options);
    assert.equal(pack.length, 32);
    const reference = pack[0].variationReference;
    assert(reference && !reference.variationReference, "References must remain bounded and independent of prior generations");
    const seed = vitalSeed(reference);
    const nativeReference = applyParameterMapToPreset(seed, reference).settings;
    const serumReference = applyGeneratedPresetToSerum2(serum, reference);
    const pigmentsReference = pigmentScalars(applyGeneratedPresetToPigments(pigments, reference));
    if (mask === 8) {
      assert(pack.some(candidate => candidate.parameterMap.chorus_feedback !== reference.parameterMap.chorus_feedback),
        "Locking effects alone must leave native filter movement available");
    }
    if ([7, 11, 13, 14].includes(mask)) {
      assert.equal(new Set(pack.map(candidate => JSON.stringify(applyGeneratedPresetToSerum2(serum, candidate)))).size, 32);
      assert.equal(new Set(pack.map(candidate => applyGeneratedPresetToPigments(pigments, { ...candidate, name: "Probe" }))).size, 32);
    }
    for (const candidate of [pack[0], pack[15], pack[31], laterPack[20]]) {
      assert.equal(candidate.templateFile, reference.templateFile, "Locked components must not inherit a different template");
      assertLocked(applyParameterMapToPreset(seed, candidate).settings, nativeReference, vitalComponent, options, `${mode}: Vital lock mask ${mask}`);
      const serumData = applyGeneratedPresetToSerum2(serum, candidate);
      assertLocked(serumData, serumReference, serumComponent, options, `${mode}: Serum lock mask ${mask}`);
      if (options.locks.filters) {
        assert.deepEqual(serumData.LFO0, serumReference.LFO0);
        assert.deepEqual(serumData.ModSlot0, serumReference.ModSlot0);
      }
      assertLocked(pigmentScalars(applyGeneratedPresetToPigments(pigments, candidate)), pigmentsReference, pigmentsComponent, options, `${mode}: Pigments lock mask ${mask}`);
    }
  }
  const close = build(profile, 1234, { direction: "stay-close" });
  const explore = build(profile, 1234, { direction: "explore" });
  const reimagine = build(profile, 1234, { direction: "reimagine" });
  assert.equal(new Set(close.map((preset) => preset.templateFile)).size, 1, "Stay close retains one sound architecture");
  assert.equal(new Set(close.map((preset) => preset.topology)).size, 1);
  assert(new Set(explore.map((preset) => preset.templateFile)).size >= 3);
  assert.equal(new Set(reimagine.map((preset) => preset.topology)).size, 4);
  assert.notDeepEqual(explore.map((p) => p.parameterMap), reimagine.map((p) => p.parameterMap));
  assert.deepEqual(reimagine, build(profile, 1234, { direction: "reimagine" }), "Direction and seed are reproducible");
}

const vital = vitalSeed(buildScratchProPack(scratch, 1234)[0]);
const strategy = { amount: 0.65, tone: 0.1, motion: 0.2, attack: 0.15, dirt: 0.1, space: 0.1 };
const sources = [
  { format: "Vital", source: { data: vital, fileName: "test.vital", summary: presetSummary(vital) }, build: generatePresetVariants, native: (preset) => preset.data.settings, classify: vitalComponent },
  { format: "Serum", source: { data: serum, metadata: {}, fileName: "test.SerumPreset", summary: summarizeSerum2Preset({ data: serum, metadata: {} }) }, build: generateSerum2PresetVariants, native: (preset) => preset.data, classify: serumComponent },
  { format: "Pigments", source: { presetText: pigments, fileName: "test.pgtx", summary: summarizePigmentsPreset(pigments) }, build: generatePigmentsPresetVariants, native: (preset) => pigmentScalars(preset.presetText), classify: pigmentsComponent },
];
for (const { format, source, build, native, classify } of sources) {
  const input = structuredClone(source);
  const sourceNative = native(source);
  for (let mask = 0; mask < 16; mask += 1) {
    const options = normalizeVariationOptions({ direction: "reimagine", locks: Object.fromEntries(COMPONENTS.map((key, index) => [key, Boolean(mask & (1 << index))])) });
    // The Pigments seed has dry inserts and zero send level.
    if (mask === 15 || (format === "Pigments" && mask === 7)) {
      assert.throws(() => build({ sourcePreset: source, strategy, variationOptions: options }), /unlock/i);
      continue;
    }
    const pack = build({ sourcePreset: source, strategy, generationSeed: 1234, variationSeed: 1234, variationOptions: options });
    assert.equal(pack.length, 32);
    for (const candidate of pack) assertLocked(native(candidate), sourceNative, classify, options, `${format}: imported lock mask ${mask}`);
    assert(pack.some((candidate) => candidate.changedParameters.length > 0), `${format}: unlocked components must still vary`);
  }
  assert.deepEqual(source, input, "Never mutate the imported source");
  const packs = Object.fromEntries(["stay-close", "explore", "reimagine"].map((direction) => [direction, build({ sourcePreset: source, strategy, generationSeed: 1234, variationSeed: 1234, variationOptions: { direction } })]));
  assert.notDeepEqual(native(packs.explore[0]), native(packs.reimagine[0]));
  for (const candidate of packs["stay-close"]) {
    if (format === "Vital") assert.equal(candidate.data.settings.env_1_attack, source.data.settings.env_1_attack);
    if (format === "Serum") assert.deepEqual(candidate.data.Env0?.plainParams?.kParamAttack, source.data.Env0?.plainParams?.kParamAttack);
    if (format === "Pigments") assert.equal(pigmentScalars(candidate.presetText).Env1_Attack, sourceNative.Env1_Attack);
  }
  if (format === "Vital") {
    const distance = (pack) => pack.reduce((sum, preset) => sum + Object.keys(sourceNative).reduce((total, key) => {
      const config = parameterConfigForKey(key);
      return total + (config && typeof sourceNative[key] === "number" ? Math.abs(preset.data.settings[key] - sourceNative[key]) / (config.high - config.low) : 0);
    }, 0), 0);
    assert(distance(packs["stay-close"]) < distance(packs.explore));
    assert(distance(packs.explore) < distance(packs.reimagine));
  }
}

const focused = Object.keys(SOUND_DIRECTIONS).filter(key => key !== "mixed");
for (const [mode, build, profile] of [["scratch", buildScratchProPack, scratch], ["audio", buildAudioProPack, audio]]) {
  for (const nativeRecipe of [true, false]) {
    const make = sound => build(profile, 1964, { settingsVersion: 7, nativeRecipe, sound });
    assert.deepEqual(make("mixed"), make(undefined));
    const baseline = build({ ...profile, mutationAmount: 0 }, 1964, { settingsVersion: 7, nativeRecipe })[0].parameterMap;
    const signatures = new Set();
    for (const sound of focused) {
      const pack = make(sound);
      assert.equal(pack.length, 32);
      const maps = pack.map(item => item.parameterMap);
      assert(maps.every(m => Object.values(m).every(Number.isFinite)));
      assert.equal(new Set(maps.map(m => JSON.stringify(m))).size, 32);
      signatures.add(JSON.stringify(maps));
      const mean = key => maps.reduce((sum, map) => sum + map[key], 0) / maps.length;
      if (sound === "brighter" || sound === "darker") {
        assert(new Set(maps.map(m => m.filter_1_cutoff)).size > 1, mode + " " + sound);
        for (const m of maps) assert(sound === "brighter" ? m.filter_1_cutoff > baseline.filter_1_cutoff : m.filter_1_cutoff < baseline.filter_1_cutoff);
      }
      if (sound === "ambient") assert(mean("env_1_release") > baseline.env_1_release);
      if (sound === "wider") assert(mean("osc_1_stereo_spread") > baseline.osc_1_stereo_spread);
      if (sound === "more-motion") assert(mean("chorus_feedback") > baseline.chorus_feedback);
      if (sound === "aggressive") assert(mean("env_1_attack") < baseline.env_1_attack);
    }
    assert.equal(signatures.size, focused.length);
  }
}
for (const { format, source, build } of sources) {
  for (const sound of focused) {
    const pack = build({ sourcePreset: source, strategy, settingsVersion: 7, generationSeed: 42, variationSeed: 42, variationOptions: { sound } });
    assert.equal(pack.length, 32);
    assert(pack.every(preset => preset.role.groupKey === sound && preset.changedParameters.length), format + " " + sound);
  }
}
// Retargeting keeps a dedicated map for Vital and one for the native pair.
for (const [build, profile] of [[buildScratchProPack, scratch], [buildAudioProPack, audio]]) {
  const make = (sound, extra = {}) => build(profile, 1964, { settingsVersion: 10, nativeRecipe: true, sound, ...extra });
  const old = make("wider", { settingsVersion: 7 })[0];
  const level = preset => applyGeneratedPresetToSerum2(serum, preset).Global0.plainParams.kParamMasterVolume;
  assert.equal(level(make("wider")[0]), level(old) * .32);
  const organic = make("organic")[0], hard = make("aggressive")[0], movement = make("more-motion")[0];
  assert(organic.parameterMap.env_1_attack > hard.parameterMap.env_1_attack);
  assert(organic.parameterMap.filter_1_drive < hard.parameterMap.filter_1_drive);
  assert(movement.sweep > 0);
  assert(applyGeneratedPresetToSerum2(serum, movement).ModSlot0.plainParams.kParamAmount >
    applyGeneratedPresetToSerum2(serum, organic).ModSlot0.plainParams.kParamAmount);
  for (const nativeRecipe of [true, false]) {
    for (const sound of focused) {
      const pack = make(sound, { nativeRecipe });
      assert(pack.every(preset => preset.tuned && preset.roleLabel === SOUND_DIRECTIONS[sound].label &&
        Object.values(preset.parameterMap).every(Number.isFinite)));
      assert.equal(new Set(pack.map(preset => JSON.stringify(preset.parameterMap))).size, 32);
    }
  }
  for (const part of COMPONENTS) {
    const locks = { [part]: true };
    for (const sound of ["brighter", "more-motion", "organic", "aggressive"]) {
      const [candidate] = make(sound, { locks });
      const ref = candidate.variationReference;
      const serumPatch = applyGeneratedPresetToSerum2(serum, candidate);
      const serumBase = applyGeneratedPresetToSerum2(serum, ref);
      assertLocked(serumPatch, serumBase, serumComponent, { locks }, sound + " Serum 2 " + part);
      assertLocked(pigmentScalars(applyGeneratedPresetToPigments(pigments, candidate)),
        pigmentScalars(applyGeneratedPresetToPigments(pigments, ref)), pigmentsComponent, { locks }, sound + " Pigments " + part);
      const [v] = make(sound, { locks, nativeRecipe: false });
      assertLocked(applyParameterMapToPreset(vitalSeed(v), v).settings,
        applyParameterMapToPreset(vitalSeed(v), v.variationReference).settings, vitalComponent, { locks }, sound + " Vital " + part);
    }
  }
}
assert(unavailableGenerated({ locks: { oscillators: true, filters: true } }, "vital", "pad").has("brighter"));
assert(unavailableGenerated({ locks: { effects: true } }, "surge-xt", "bass").has("wider"));
console.log("Pro focus checks passed for all nine directions.");

for (const mode of ["", "audio/", "mutate/"]) {
  const html = read(`${mode}index.html`).toString();
  const app = read(`${mode}app.js`).toString();
  assert.equal((html.match(/data-pro-variation-controls/g) || []).length, 1);
  assert(app.includes("mountProVariationControls"));
  assert(app.includes("Unlock at least one component"));
}
const worker = read("service-worker.js").toString();
assert(worker.includes('"./engine/variation-controls.js"'));
assert(worker.includes('"./pro-variation-controls.js"'));
assert(worker.includes('"./pro-studio.js"'));
assert(worker.includes('"./engine/sound-direction.js"'));
console.log("Pro variation checks passed: every lock combination, native exports for three synths, Scratch/Audio baselines, source preservation, directions, reproducibility, and offline assets.");
