import { checkPresetRegressions } from "./check-preset-mutator-regressions.mjs";
import { access, readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decode, Encoder } from "cbor-x";
import { Zstd } from "@hpcc-js/wasm-zstd";

import {
  buildAudioFreePack,
  buildAudioPresetSummary,
  buildAudioProfile,
} from "../apps/preset-mutator/public/engine/audio-engine.js";
import {
  buildPresetMutateStrategy,
  generatePresetVariants,
  parameterConfigForKey,
  presetSummary,
  safeScalarParameterKeys,
} from "../apps/preset-mutator/public/engine/preset-mutate-engine.js";
import {
  buildScratchFreePack,
  buildScratchProfile,
} from "../apps/preset-mutator/public/engine/scratch-engine.js";
import { buildVitalPresetPayload } from "../apps/preset-mutator/public/engine/vital-export.js";
import {
  buildGeneratedSerum2Document,
  buildSerum2Container,
  generateSerum2PresetVariants,
  parseSerum2Container,
  summarizeSerum2Preset,
} from "../apps/preset-mutator/public/engine/serum2-format.js";
import {
  applyGeneratedPresetToPigments,
  buildPigmentsBank,
  generatePigmentsPresetVariants,
  parsePigmentsBank,
  readPigmentsParameter,
} from "../apps/preset-mutator/public/engine/pigments-format.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uiDir = path.join(rootDir, "apps/preset-mutator/public");
const seedDir = path.join(rootDir, "apps/preset-mutator/public/assets/seeds/vital/raw");
const serumSeedPath = path.join(rootDir, "apps/preset-mutator/public/assets/seeds/serum2/raw/KS Serum 2 Base.SerumPreset");
const pigmentsSeedPath = path.join(rootDir, "apps/preset-mutator/public/assets/seeds/pigments/raw/KS Pigments Base.pgtpreset");
const toolReleases = JSON.parse(await readFile(path.join(rootDir, "src/data/tool-releases.json"), "utf8"));
const releaseVersion = `v${toolReleases.presetMutatorFree.version}`;

const failures = [];

const modePages = [
  { name: "Scratch root", html: "index.html", app: "app.js", requiredImports: ["scratch-engine.js", "vital-export.js", "serum2-export.js", "pigments-export.js"] },
  { name: "Scratch route", html: "index.html", app: "scratch/app.js", requiredImports: ["../app.js"] },
  { name: "Audio", html: "audio/index.html", app: "audio/app.js", requiredImports: ["audio-engine.js", "vital-export.js", "serum2-export.js", "pigments-export.js"] },
  { name: "Preset", html: "mutate/index.html", app: "mutate/app.js", requiredImports: ["preset-mutate-engine.js", "serum2-format.js", "serum2-export.js", "pigments-format.js", "pigments-export.js"] },
];

const generatedParameterRanges = {
  osc_1_level: [0, 1],
  osc_2_level: [0, 1],
  volume: [0, 16000],
  osc_1_unison_voices: [1, 8],
  osc_2_unison_voices: [1, 8],
  osc_1_unison_detune: [0, 1],
  osc_2_unison_detune: [0, 1],
  osc_1_stereo_spread: [0, 1],
  osc_2_stereo_spread: [0, 1],
  filter_1_cutoff: [0, 127],
  filter_1_resonance: [0, 1],
  filter_1_drive: [0, 4],
  filter_1_keytrack: [0, 1],
  filter_1_mix: [0, 1],
  env_1_attack: [0, 1],
  env_1_decay: [0, 1],
  env_1_sustain: [0, 1],
  env_1_release: [0, 1],
  chorus_dry_wet: [0, 1],
  chorus_mod_depth: [0, 1],
  chorus_feedback: [0, 0.95],
  reverb_dry_wet: [0, 1],
  reverb_size: [0, 1],
  reverb_decay_time: [0, 1],
  delay_dry_wet: [0, 1],
  delay_feedback: [0, 0.95],
  delay_filter_cutoff: [0, 127],
  distortion_mix: [0, 1],
  distortion_drive: [0, 4.5],
  filter_fx_cutoff: [0, 127],
  filter_fx_resonance: [0, 1],
  sample_on: [0, 1],
  noise_on: [0, 1],
  noise_level: [0, 1],
};

function fail(message) {
  failures.push(message);
}

function assert(condition, message) {
  if (!condition) {
    fail(message);
  }
}

function validateRange(label, key, value, [low, high]) {
  assert(typeof value === "number" && Number.isFinite(value), `${label}: ${key} is not a finite number`);
  assert(value >= low && value <= high, `${label}: ${key}=${value} is outside ${low}..${high}`);
}

function validatePresetShape(data, label) {
  assert(data && typeof data === "object" && !Array.isArray(data), `${label}: preset is not an object`);
  assert(data.settings && typeof data.settings === "object" && !Array.isArray(data.settings), `${label}: missing settings object`);
  assert(typeof data.preset_name === "string" || typeof data.preset_style === "string", `${label}: missing preset name/style`);

  for (const [key, value] of Object.entries(data.settings || {})) {
    if (typeof value === "number") {
      assert(Number.isFinite(value), `${label}: ${key} is not finite`);
    }
  }
}

function validateGeneratedPresetModel(preset, label) {
  assert(preset.name && typeof preset.name === "string", `${label}: missing generated preset name`);
  assert(preset.summary && typeof preset.summary === "string", `${label}: missing generated summary`);
  assert(preset.familyKey && typeof preset.familyKey === "string", `${label}: missing family key`);
  assert(preset.roleLabel && typeof preset.roleLabel === "string", `${label}: missing role label`);
  assert(preset.parameterMap && typeof preset.parameterMap === "object", `${label}: missing parameter map`);
  assert(Array.isArray(preset.parameters) && preset.parameters.length >= 4, `${label}: missing visible parameter facts`);

  for (const [key, range] of Object.entries(generatedParameterRanges)) {
    validateRange(label, key, preset.parameterMap[key], range);
  }
}

function validateRenderedGeneratedPreset(seed, preset, label) {
  const payload = buildVitalPresetPayload(seed, preset);
  assert(payload.fileName.endsWith(".vital"), `${label}: rendered filename should be .vital`);
  validatePresetShape(payload.data, `${label}: rendered`);

  const settings = payload.data.settings;
  const activeModulations = Array.isArray(settings.modulations)
    ? settings.modulations.filter((modulation) => modulation?.destination || modulation?.source)
    : [];
  assert(activeModulations.length === 1 && activeModulations[0].source === "lfo_1" &&
    activeModulations[0].destination === "filter_1_cutoff", `${label}: only the generated filter route should remain`);
  assert(settings.osc_3_on === (preset.parameterMap.osc_3_on ? 1 : 0), `${label}: generated preset should apply the selected third-oscillator architecture`);
  assert(settings.sample_on === 0 && settings.sample_level === 0, `${label}: generated preset should disable inherited samples`);
  assert(settings.filter_2_on === 0, `${label}: generated preset should disable the unused second filter`);

  for (const [key, range] of Object.entries(generatedParameterRanges)) {
    if (key.startsWith("noise_")) {
      assert(!Object.hasOwn(settings, key), "Internal noise controls must not be written to Vital");
      continue;
    }
    const native = /^env_1_(attack|decay|release)$/.test(key) ? [0, 2.37842] : range;
    validateRange(`${label}: rendered`, key, settings[key], native);
  }
}

function validateMutatedVariant(variant, label) {
  validatePresetShape(variant.data, label);
  assert(variant.changedParameters.length > 0, `${label}: no parameters changed`);
  assert(variant.downloadName.endsWith(".vital"), `${label}: download name should be .vital`);
  assert(variant.role?.label && typeof variant.role.label === "string", `${label}: missing role label`);
  assert(variant.groupLabel && typeof variant.groupLabel === "string", `${label}: missing group label`);

  for (const key of variant.changedParameters) {
    const config = /^modulation_\d+_amount$/.test(key) ? { low: -1, high: 1 } :
      /^lfo_\d+_frequency$/.test(key) ? { low: -5, high: 6 } : parameterConfigForKey(key);
    assert(Boolean(config), `${label}: ${key} is not a safe mutation parameter`);
    if (!config) {
      continue;
    }
    validateRange(label, key, variant.data.settings[key], [config.low, config.high]);
  }
}

async function readText(relativePath) {
  return readFile(path.join(uiDir, relativePath), "utf8");
}

async function sourceExists(relativePath) {
  try {
    await access(path.join(uiDir, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function loadSeed(file) {
  return JSON.parse(await readFile(path.join(seedDir, file), "utf8"));
}

async function checkPages() {
  assert(!(await sourceExists("scratch/index.html")), "Scratch route HTML should be generated from index.html during sync, not duplicated in source.");

  for (const page of modePages) {
    const html = await readText(page.html);
    const app = await readText(page.app);
    const renderedApp = page.name === "Scratch route" ? await readText("app.js") : app;
    assert(html.includes("id=\"mutation-knob\""), `${page.name}: missing Mutation Amount knob mount`);
    assert(html.includes("local-trust-strip"), `${page.name}: missing compact local trust strip`);
    assert(!html.includes("hero-cover"), `${page.name}: hero cover should not be present in app UI`);
    assert(!html.includes("<h1></h1>"), `${page.name}: empty h1 found`);
    assert(html.includes("Generate 3 Variants"), `${page.name}: main action should use simple variants language`);
    assert(html.includes(releaseVersion), `${page.name}: release version should be ${releaseVersion}`);
    assert(!html.includes("Generate 3 Free Variants"), `${page.name}: old free-mode action copy is still visible`);
    assert(html.includes("Preset Mutator Pro"), `${page.name}: Pro upgrade should be visible`);
    assert(html.includes("Get Preset Mutator Pro for $19.95"), `${page.name}: Pro Gumroad CTA is missing`);
    assert(html.includes("https://kreativ.gumroad.com/l/preset-mutator"), `${page.name}: Pro Gumroad URL is missing`);
    assert(html.includes("Already purchased? Open Preset Mutator Pro"), `${page.name}: Pro access label is missing`);
    assert(html.includes('href="/preset-mutator-pro/"'), `${page.name}: direct Pro app URL is missing`);
    assert(!html.includes("license token"), `${page.name}: license-token copy should not be visible`);
    assert(!html.includes("Pay with PayPal"), `${page.name}: PayPal CTA should not be visible in the free app`);
    assert(!html.includes("Download 32-Pack"), `${page.name}: 32-pack download should not be visible`);
    assert(!html.includes("purchase code"), `${page.name}: purchase-code copy should not be visible`);
    assert(html.includes("advanced-controls"), `${page.name}: fine-tune controls should use progressive disclosure`);
    assert(html.includes("result-set-toolbar"), `${page.name}: result-set comparison controls are missing`);
    assert(html.includes('href="/preset-mutator/changelog/"'), `${page.name}: changelog link is missing from the footer`);
    assert(!renderedApp.includes("Hear Direction Preview"), `${page.name}: generated preview action should not be visible`);
    assert(!renderedApp.includes("preview_preset"), `${page.name}: generated preview analytics should not ship`);
    assert(html.includes('role="status"'), `${page.name}: generation status should be announced accessibly`);
    assert(!app.includes("AA-Pro-32-DGTW9930"), `${page.name}: hard-coded Pro unlock code is still present`);
    assert(!app.includes("PURCHASE_CODE"), `${page.name}: hard-coded purchase-code constant is still present`);
    assert(!app.includes("verifyLicenseToken"), `${page.name}: license verification should not ship in the free app`);
    assert(!app.includes("generate_pro"), `${page.name}: Pro generation analytics should not ship`);
    assert(!app.includes("download_pack"), `${page.name}: pack download analytics should not ship`);
    assert(!app.includes("Quality notes"), `${page.name}: generated results should not claim heuristic quality notes`);
    assert(!app.includes("quality_score"), `${page.name}: analytics should not emit heuristic quality scores`);
    for (const rangeInput of html.match(/<input[^>]*type="range"[^>]*>/g) || []) {
      assert(rangeInput.includes("aria-label="), `${page.name}: range input is missing an accessible name`);
    }

    for (const requiredImport of page.requiredImports) {
      assert(app.includes(requiredImport), `${page.name}: app is not using ${requiredImport}`);
    }
  }

  const mutateHtml = await readText("mutate/index.html");
  assert(!mutateHtml.includes("trust-panel"), "Preset mode: Local Processing panel should stay removed");
  assert(!mutateHtml.includes("insight-panel"), "Preset mode: tips panel should stay removed");
  assert(mutateHtml.includes("Load Example Preset"), "Preset mode: included example preset action is missing");
  assert(mutateHtml.includes(".SerumPreset"), "Preset mode: Serum 2 upload support is missing");
  assert(mutateHtml.includes(".pgtx"), "Preset mode: Pigments bank upload support is missing");
  assert(mutateHtml.includes("vendor/cbor-x.min.js"), "Preset mode: CBOR codec is missing");

  const scratchHtml = await readText("index.html");
  assert(scratchHtml.includes("Character"), "Scratch mode: character controls are missing");
  assert(scratchHtml.includes('id="intent-text"'), "Scratch mode: custom keyword input is missing");
  assert(scratchHtml.includes("data-intent-keyword"), "Scratch mode: quick direction keywords are missing");
  assert(scratchHtml.includes('data-intent-keyword="wide"'), "Scratch mode: Wide character keyword is missing");
  assert(scratchHtml.includes('id="synth-select"'), "Scratch mode: synth target selector is missing");
  assert(scratchHtml.includes("data-synth-target"), "Scratch mode: segmented synth target control is missing");
  assert(scratchHtml.includes('value="serum2"'), "Scratch mode: Serum 2 target is missing");
  assert(scratchHtml.includes('value="pigments"'), "Scratch mode: Pigments target is missing");
  assert(scratchHtml.includes('data-synth-target="pigments"'), "Scratch mode: Pigments target control is missing");

  const audioHtml = await readText("audio/index.html");
  assert(audioHtml.includes("Try Example Sound"), "Audio mode: included example sound action is missing");
  assert(audioHtml.includes('id="synth-select"'), "Audio mode: synth target selector is missing");
  assert(audioHtml.includes('value="serum2"'), "Audio mode: Serum 2 target is missing");
  assert(audioHtml.includes('value="pigments"'), "Audio mode: Pigments target is missing");

  const changelogHtml = await readText("changelog/index.html");
  assert(changelogHtml.includes("Preset Mutator Free Changelog"), "Changelog: page title is missing");
  assert(changelogHtml.includes(releaseVersion), "Changelog: current version is missing");
  assert(changelogHtml.includes("Current release"), "Changelog: current release marker is missing");

  const serviceWorker = await readText("service-worker.js");
  assert(serviceWorker.includes("cacheShellAssets"), "Service worker: install should use tolerant asset caching");
  assert(!serviceWorker.includes("cache.addAll"), "Service worker: cache.addAll should not block install");
  assert(!serviceWorker.includes("./engine/license.js"), "Service worker: license verifier asset should not be cached");
  assert(!serviceWorker.includes("./engine/audio-preview.js"), "Service worker: removed preview asset should not be cached");
  assert(serviceWorker.includes("./changelog/index.html"), "Service worker: changelog should be cached");
  assert(serviceWorker.includes("./engine/serum2-format.js"), "Service worker: Serum 2 format engine should be cached");
  assert(serviceWorker.includes("./engine/pigments-format.js"), "Service worker: Pigments format engine should be cached");
  assert(serviceWorker.includes("./vendor/zstd.js"), "Service worker: Serum 2 Zstandard codec should be cached");
  assert(serviceWorker.includes("KS%20Serum%202%20Base.SerumPreset"), "Service worker: Serum 2 seed should be cached");
  assert(serviceWorker.includes("KS%20Pigments%20Base.pgtpreset"), "Service worker: Pigments seed should be cached");
}

function checkScratchEngine(seedByFamily) {
  const profile = buildScratchProfile({
    family: "pad",
    mood: "dark",
    register: "mid",
    intent: "dark evolving key for a tense intro",
    mutationAmount: 72,
    brightness: -12,
    motion: 34,
    attack: -8,
    width: 18,
    texture: 24,
  });
  const freePack = buildScratchFreePack(profile);
  const alternatePack = buildScratchFreePack(profile, 1);
  const neutralWidth = buildScratchProfile({ family: "pad", mood: "dark", register: "mid" }).width;
  const wideWidth = buildScratchProfile({ family: "pad", mood: "dark", register: "mid", intent: "wide" }).width;

  assert(freePack.length === 3, `Scratch engine: expected 3 free presets, found ${freePack.length}`);
  assert(wideWidth > neutralWidth, "Scratch engine: Wide character should increase the generated width profile");
  assert(freePack.map((preset) => preset.roleLabel).join("|") === "Closest|Darker|More Motion", "Scratch engine: free roles are inconsistent");
  assert(new Set(freePack.map((preset) => preset.architecture)).size === 3, "Scratch engine: each free role should use a distinct sound architecture");
  assert(JSON.stringify(freePack[0].parameterMap) !== JSON.stringify(alternatePack[0].parameterMap), "Scratch engine: a new variation seed should produce a distinct set");
  assert(freePack.every((preset) => preset.parameterMap.volume === 7200), "Scratch engine: generated presets should use the normalized output level");
  assert(freePack.every((preset) => preset.parameterMap.filter_1_cutoff >= 42), "Scratch engine: non-bass presets should retain the open-filter baseline");

  for (const [index, preset] of freePack.entries()) {
    const label = `Scratch engine preset ${index + 1}`;
    validateGeneratedPresetModel(preset, label);
    validateRenderedGeneratedPreset(seedByFamily[preset.familyKey], preset, label);
  }
}

function checkAudioEngine(seedByFamily) {
  const analysis = {
    rms: 0.18,
    peak: 0.62,
    zeroCrossRate: 0.045,
    onsetRatio: 0.22,
    sustainRatio: 0.66,
    movement: 0.34,
    centroidHz: 2450,
    flatness: 0.18,
    stereoWidth: 0.52,
    pitchHz: 146,
    duration: 4.2,
  };
  const profile = buildAudioProfile(analysis, {
    inputMode: "auto",
    brightnessBias: -10,
    movementBias: 28,
    attackBias: 14,
    dirtBias: 18,
    widthBias: 20,
    mutationAmount: 68,
  });
  const freePack = buildAudioFreePack(profile);
  const alternatePack = buildAudioFreePack(profile, 1);

  assert(freePack.length === 3, `Audio engine: expected 3 free presets, found ${freePack.length}`);
  assert(freePack.map((preset) => preset.roleLabel).join("|") === "Closest|Darker|More Motion", "Audio engine: free roles are inconsistent");
  assert(new Set(freePack.map((preset) => preset.architecture)).size === 3, "Audio engine: each free role should use a distinct sound architecture");
  const longerProfile = buildAudioProfile({ ...analysis, duration: 12 }, { inputMode: "auto" });
  assert(longerProfile.sustain > profile.sustain && longerProfile.wash > profile.wash, "Audio engine: duration should influence sustained space decisions");
  assert(JSON.stringify(freePack[0].parameterMap) !== JSON.stringify(alternatePack[0].parameterMap), "Audio engine: a new variation seed should produce a distinct set");
  assert(buildAudioPresetSummary({ family: "pad", brightness: 0.5, movement: 0.4, width: 0.5, sustain: 0.5, attack: 0.8, register: "C3" }).includes("harder attack"), "Audio engine: high attack summary should say harder attack");

  for (const [index, preset] of freePack.entries()) {
    const label = `Audio engine preset ${index + 1}`;
    validateGeneratedPresetModel(preset, label);
    validateRenderedGeneratedPreset(seedByFamily[preset.familyKey], preset, label);
  }
}

function checkPresetMutationEngine(seedFile, seedData) {
  const summary = presetSummary(seedData);
  const scalarKeys = safeScalarParameterKeys(seedData.settings);
  assert(summary.scalarKeys.length === scalarKeys.length, `${seedFile}: summary scalar key count does not match safe key scan`);
  assert(scalarKeys.length >= 8, `${seedFile}: expected at least 8 safe mutation parameters, found ${scalarKeys.length}`);

  const strategy = buildPresetMutateStrategy({
    amount: 74,
    tone: -18,
    motion: 42,
    attack: 12,
    space: 24,
    dirt: 28,
  });
  const sourcePreset = { data: seedData, summary, fileName: seedFile };
  const freeVariants = generatePresetVariants({
    sourcePreset,
    strategy,
    controls: { amount: 74, tone: -18, motion: 42, attack: 12, space: 24, dirt: 28 },
  });
  const alternateVariants = generatePresetVariants({
    sourcePreset,
    strategy,
    controls: { amount: 74, tone: -18, motion: 42, attack: 12, space: 24, dirt: 28 },
    variationSeed: 1,
  });

  assert(freeVariants.length === 3, `${seedFile}: expected 3 free mutation variants, found ${freeVariants.length}`);
  assert(freeVariants.map((variant) => variant.role.label).join("|") === "Closest|Darker|More Motion", `${seedFile}: free mutation roles are inconsistent`);
  assert(freeVariants[2].changedParameters.some((key) => /^(osc_3|flanger|phaser|delay)_/.test(key)), `${seedFile}: More Motion should target expressive parameter areas`);
  assert(JSON.stringify(freeVariants[0].data.settings) !== JSON.stringify(alternateVariants[0].data.settings), `${seedFile}: a new variation seed should produce distinct mutations`);

  for (const [index, variant] of freeVariants.entries()) {
    validateMutatedVariant(variant, `${seedFile}: mutation variant ${index + 1}`);
  }
}

async function checkSerum2Engine() {
  const zstd = await Zstd.load();
  const encoder = new Encoder({ useRecords: false, variableMapSize: true });
  const codecs = {
    decode,
    encode: (value) => encoder.encode(value),
    compress: (bytes, level) => zstd.compress(bytes, level),
    decompress: (bytes) => zstd.decompress(bytes),
    md5: (bytes) => createHash("md5").update(bytes).digest("hex"),
  };
  const seedBytes = new Uint8Array(await readFile(serumSeedPath));
  const seedDocument = parseSerum2Container(seedBytes, codecs);
  assert(seedDocument.metadata.product === "Serum2", "Serum 2 engine: seed metadata should identify Serum 2");
  assert(seedDocument.data.fileType === "SerumPreset", "Serum 2 engine: seed payload should be a Serum preset");

  const profile = buildScratchProfile({
    family: "pad",
    mood: "dark",
    register: "mid",
    intent: "bright evolving glass",
    mutationAmount: 68,
    motion: 24,
    width: 18,
  });
  const [preset] = buildScratchFreePack(profile, 1);
  const document = buildGeneratedSerum2Document(seedDocument, preset);
  const output = buildSerum2Container(document, codecs);
  const roundTrip = parseSerum2Container(output, codecs);
  const summary = summarizeSerum2Preset(roundTrip);
  assert(new TextDecoder().decode(output.subarray(0, 8)) === "XferJson", "Serum 2 engine: output is missing the XferJson header");
  assert(roundTrip.metadata.presetName === preset.name, "Serum 2 engine: generated name did not survive round trip");
  assert(roundTrip.metadata.presetAuthor === "Preset Mutator Free", "Serum 2 engine: generated author is incorrect");
  assert(summary.scalarKeys.length >= 12, `Serum 2 engine: expected mapped parameters, found ${summary.scalarKeys.length}`);
  assert(roundTrip.data.ModSlot0?.plainParams !== "default", "Serum 2 engine: moving presets should keep one filter-motion route");

  const strategy = buildPresetMutateStrategy({ amount: 70, tone: 15, motion: 30, attack: -10, space: 20, dirt: 12 });
  const sourcePreset = { ...roundTrip, summary, fileName: `${preset.name}.SerumPreset` };
  const variants = generateSerum2PresetVariants({ sourcePreset, strategy, variationSeed: 1 });
  assert(variants.length === 3, `Serum 2 engine: expected 3 mutation variants, found ${variants.length}`);
  assert(variants.every((variant) => variant.downloadName.endsWith(".SerumPreset")), "Serum 2 engine: mutation downloads should use .SerumPreset");
  assert(variants.every((variant) => variant.changedParameters.length >= 8), "Serum 2 engine: mutation variants should change useful parameters");

  const focused = generateSerum2PresetVariants({ sourcePreset, strategy, variationSeed: 1, focused: true });
  assert(focused[1].data.VoiceFilter0.plainParams.kParamFreq < sourcePreset.data.VoiceFilter0.plainParams.kParamFreq,
    "Serum 2 focused Darker variant should lower the cutoff");
  assert(focused[2].data.LFO0.plainParams.kParamRate > sourcePreset.data.LFO0.plainParams.kParamRate &&
    focused[2].data.ModSlot0.plainParams.kParamAmount > sourcePreset.data.ModSlot0.plainParams.kParamAmount,
    "Serum 2 focused More Motion should change both active modulation depth and free-running rate");
  for (const variant of [...variants, ...focused]) {
    const variantBytes = buildSerum2Container({ metadata: variant.metadata, data: variant.data }, codecs);
    const parsedVariant = parseSerum2Container(variantBytes, codecs);
    assert(parsedVariant.metadata.presetName === variant.name, `Serum 2 engine: ${variant.name} failed binary round trip`);
  }
}

async function checkPigmentsEngine() {
  const seedBytes = new Uint8Array(await readFile(pigmentsSeedPath));
  assert(seedBytes.length > 100000, "Pigments engine: the Pigments 7 seed is missing or incomplete");

  const profile = buildScratchProfile({
    family: "pad",
    mood: "dark",
    register: "mid",
    intent: "wide evolving glass",
    mutationAmount: 64,
    width: 28,
  });
  const [preset] = buildScratchFreePack(profile, 2);
  const presetText = applyGeneratedPresetToPigments(seedBytes, preset);
  const output = buildPigmentsBank(presetText, preset.name);
  const roundTrip = await parsePigmentsBank(output, `${preset.name}.pgtx`);

  assert(new TextDecoder().decode(output.subarray(0, 2)) === "PK", "Pigments engine: output is not a .pgtx ZIP container");
  assert(roundTrip.summary.name === preset.name, "Pigments engine: generated name did not survive round trip");
  assert(roundTrip.summary.author === "Kreativ Sound", "Pigments engine: generated author is incorrect");
  assert(roundTrip.summary.scalarKeys.length >= 16, `Pigments engine: expected mapped parameters, found ${roundTrip.summary.scalarKeys.length}`);
  assert(readPigmentsParameter(roundTrip.presetText, "Filter1_Cutoff") > 0, "Pigments engine: filter mapping is missing");
  assert(roundTrip.presetText.includes("4 Type 3 Pad"), "Pigments engine: generated family metadata is missing");

  const strategy = buildPresetMutateStrategy({ amount: 68, tone: -16, motion: 32, attack: -8, space: 24, dirt: 34 });
  const variants = generatePigmentsPresetVariants({ sourcePreset: roundTrip, strategy, variationSeed: 2 });
  assert(variants.length === 3, `Pigments engine: expected 3 mutation variants, found ${variants.length}`);
  assert(variants.every((variant) => variant.changedParameters.length >= 16), "Pigments engine: mutation variants should change useful parameters");
  assert(variants.every((variant) => variant.changedParameters.some((key) => /FM|ClusterDW|Waveshaper_Drive/.test(key))), "Pigments engine: dirt controls should reach active drive parameters");

  const focused = generatePigmentsPresetVariants({ sourcePreset: roundTrip, strategy, variationSeed: 2, focused: true });
  assert(focused[1].changedParameters.includes("Filter1_Cutoff") &&
    focused[1].changedParameters.some(key => key.includes("_VA3Osc_")) &&
    !focused[1].changedParameters.some(key => key.includes("HarmonicOsc")),
    "Pigments focused Darker variant should change both filter and oscillator");
  assert(focused[2].changedParameters.includes("LFO1_RateUnSynced") &&
    focused[2].changedParameters.includes("Modulations_F1 Cutoff_LFO 1_Amount"),
    "Pigments focused More Motion should change both rate and depth");
  for (const variant of [...variants, ...focused]) {
    const variantBytes = buildPigmentsBank(variant.presetText, variant.name);
    const parsedVariant = await parsePigmentsBank(variantBytes, `${variant.name}.pgtx`);
    assert(parsedVariant.summary.name === variant.name, `Pigments engine: ${variant.name} failed .pgtx round trip`);
  }
}

async function checkEngines() {
  const seedFiles = (await readdir(seedDir)).filter((file) => file.endsWith(".vital")).sort();
  assert(seedFiles.length >= 4, `Expected at least 4 Vital seed presets, found ${seedFiles.length}`);

  const seedByFamily = {
    pad: await loadSeed("KS Frozen Hollow.vital"),
    pluck: await loadSeed("KS Dread Lantern.vital"),
    bass: await loadSeed("KS Iron Wake.vital"),
    texture: await loadSeed("KS Shadow Archive.vital"),
  };

  for (const file of seedFiles) {
    const seed = await loadSeed(file);
    validatePresetShape(seed, `Seed ${file}`);
    checkPresetMutationEngine(file, seed);
  }

  checkScratchEngine(seedByFamily);
  checkAudioEngine(seedByFamily);
}

await checkPages();
await checkEngines();
await checkSerum2Engine();
await checkPigmentsEngine();

if (failures.length) {
  console.error("Preset Mutator Free QA failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Preset Mutator Free QA passed.");

await checkPresetRegressions("preset-mutator");
await import("./check-preset-mutator-diagnostics.mjs");
