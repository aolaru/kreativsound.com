import { generatedParameters, targetPack, targetPreset } from "../apps/preset-engine/generated.js";
import { buildSurgeScratchPack, buildSurgeAudioPack } from "../apps/preset-engine/surge-scratch.js";
import { pigmentFields } from "../apps/preset-engine/pigments.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { decode } from "cbor-x";
import { Zstd } from "@hpcc-js/wasm-zstd";

const zstd = await Zstd.load();
const analysis = { centroidHz: 1300, pitchHz: 98, onsetRatio: .25, sustainRatio: .68,
  movement: .34, flatness: .12, stereoWidth: .42, zeroCrossRate: .05, duration: 4 };

export async function checkRecipes(edition) {
  const pro = edition.endsWith("-pro");
  const base = new URL(`../apps/${edition}/public/`, import.meta.url);
  const [scratch, audio, vital, serum, pigments, mutation] = await Promise.all(
    ["scratch-engine", "audio-engine", "vital-export", "serum2-format", "pigments-format", "preset-mutate-engine"]
      .map(name => import(new URL(`engine/${name}.js`, base))));
  const read = path => readFile(new URL("assets/seeds/" + path, base));
  const [v, s, p] = await Promise.all([read("vital/raw/KS Frozen Hollow.vital"),
    read("serum2/raw/KS Serum 2 Base.SerumPreset"), read("pigments/raw/KS Pigments Base.pgtpreset")]);
  const seed = JSON.parse(v);
  const serumSource = serum.parseSerum2Container(s, { decode, decompress: b => zstd.decompress(b) });
  const presetText = pigments.bytesToBinaryString(p);
  const scratchProfile = scratch.buildScratchProfile({ family: "pad", mood: "dark", register: "mid" });
  const audioProfile = audio.buildAudioProfile(analysis);
  const scratchPack = scratch.buildScratchFreePack ?? scratch.buildScratchProPack;
  const audioPack = audio.buildAudioFreePack ?? audio.buildAudioProPack;
  for (const make of [buildSurgeScratchPack, buildSurgeAudioPack]) {
    for (const family of ["pad", "pluck", "bass", "texture"]) {
      const build = (settingsVersion, locks) => make({ ...scratchProfile, family, mutationAmount: .5 }, 14,
        { settingsVersion, locks, count: pro ? 32 : 3, nameFile: name => name, rngFor: () => () => .5 });
      const old = build(6);
      const pack = build(7);
      assert(!old[0].parameters.a_osc1_param4);
      for (const { parameters: p } of pack) {
        for (const osc of [1, 2]) for (let i = 0; i < 7; i++) {
          assert(Number.isFinite(p["a_osc" + osc + "_param" + i].value));
        }
        assert.equal(p.a_osc1_param1.value, { pad: .5, bass: .5, pluck: 2, texture: 0 }[family]);
        assert.equal(p.a_osc2_param3.attributes.deactivated, 1);
      }
      assert(pack[2].parameters.a_lfo0_rate.value > old[2].parameters.a_lfo0_rate.value);
      if (pro) {
        assert(pack[5].parameters.fx1_p8.value > pack[0].parameters.fx1_p8.value);
        const locked = build(7, { oscillators: true, effects: true });
        for (const { parameters } of locked) for (const key of Object.keys(parameters)) {
          if (/^(a_osc|fx1_|a_pan2)/.test(key)) assert.deepEqual(parameters[key], locked[0].parameters[key]);
        }
      }
    }
  }
  const sourcePreset = { data: seed, fileName: "test.vital" };
  const strategy = mutation.buildPresetMutateStrategy({ amount: 45 });
  const input = { strategy, generationSeed: 1234, variationSeed: 1234 };
  const imported = options => [
    mutation.generatePresetVariants({ ...input, ...options, sourcePreset }),
    serum.generateSerum2PresetVariants({ ...input, ...options, sourcePreset: serumSource }),
    pigments.generatePigmentsPresetVariants({ ...input, ...options, sourcePreset: { presetText } }),
  ];
  // Fingerprint native payloads from the pre-upgrade release, including both Free Preset recipes.
  const hash = createHash("sha256");
  const add = data => hash.update(JSON.stringify(data));
  for (const pack of [scratchPack(scratchProfile, 1, { accurate: false }), audioPack(audioProfile, 1, { accurate: false })]) {
    for (const preset of pack) {
      add(vital.applyParameterMapToPreset(seed, preset));
      add(serum.applyGeneratedPresetToSerum2(serumSource.data, preset));
      add(pigments.applyGeneratedPresetToPigments(presetText, preset));
    }
  }
  for (const focused of pro ? [false] : [false, true]) {
    for (const pack of imported({ focused, accurate: false })) for (const item of pack) add([item.data, item.metadata, item.presetText]);
  }
  // The legacy Math.sin seed gives slightly different doubles in different
  // V8 versions. Both snapshots were measured on the original release.
  const legacy = pro ? [
    "10a179aed3c697c7a7373d27c894978e3ab226c40c928e63571f8f69225f5ac9",
    "ee74503ca1af9a1a582e93d1b8a76a57338b0194e7d24906207780e64e1ed22f",
  ] : ["57643aa0a0657f0bf37104f6501417e70e7994385e46a116c078260671c410b4"];
  const fingerprint = hash.digest("hex");
  assert(legacy.includes(fingerprint), `Unexpected legacy native exports ${fingerprint}`);

  const previous = scratchPack(scratchProfile, 1, { nativeRecipe: false })[0];
  const oldSerum = serum.buildGeneratedSerum2Document(serumSource, previous);
  assert.equal(oldSerum.metadata.version, 5);
  assert.equal(oldSerum.data.ModSlot0.source[0], 16);
  assert("kParamDetuneWid" in oldSerum.data.Oscillator0.plainParams);
  assert(pigments.applyGeneratedPresetToPigments(presetText, previous).includes("A Random bleepy SFX."));

  for (const [build, profile] of [[scratchPack, scratchProfile], [audioPack, audioProfile]]) {
    const baseline = build({ ...profile, mutationAmount: 0 }, 7);
    const nativeData = model => serum.applyGeneratedPresetToSerum2(serumSource.data, model);
    const pgData = model => pigments.applyGeneratedPresetToPigments(presetText, { ...model, name: "Probe" });
    const reference = baseline[0];
    for (const candidate of [...baseline, build({ ...profile, mutationAmount: 0 }, 83)[1]]) {
      assert.deepEqual(nativeData(candidate), nativeData(reference));
      assert.equal(pgData(candidate), pgData(reference));
    }
    const recipe = settingsVersion => targetPack(build, profile, 7, { nativeRecipe: true, settingsVersion });
    const old = recipe(4);
    const current = recipe(5);
    const render = item => vital.applyParameterMapToPreset(seed, item);
    const previousVital = recipe(6);
    const latest = recipe(7);
    assert.deepEqual(previousVital.map(x => x.nativePreset), current.map(x => x.nativePreset));
    const byRole = (items, role) => items.find(x => x.roleLabel === role).parameterMap;
    const dark = byRole(latest, "Darker");
    assert(dark.filter_1_cutoff < byRole(latest, "Closest").filter_1_cutoff);
    const motion = byRole(latest, "More Motion");
    assert(motion._frameSweep > 0);
    assert(!byRole(previousVital, "More Motion")._frameSweep);
    assert(render(latest.find(x => x.roleLabel === "More Motion")).settings.modulations.some(route =>
      route.source === "lfo_1" && route.destination === "osc_1_wave_frame"));
    if (pro) {
      assert(byRole(latest, "Wider").chorus_dry_wet > byRole(latest, "Closest").chorus_dry_wet);
      assert(byRole(latest, "Brighter").filter_1_cutoff > byRole(latest, "Closest").filter_1_cutoff);
    }
    assert.deepEqual(latest.map(x => x.nativePreset), current.map(x => x.nativePreset),
      "Retargeting a new set must retain the saved Serum and Pigments recipes");
    const zero = seed => build({ ...profile, mutationAmount: 0 }, seed, { nativeRecipe: false, settingsVersion: 7 });
    const first = zero(1)[0];
    for (const item of zero(12)) {
      assert.deepEqual(item.parameterMap, first.parameterMap);
      assert.equal(item.templateFile, first.templateFile);
      assert.equal(item.roleLabel, "Baseline");
    }
    const sounds = new Set();
    for (const item of latest) {
      const { preset_name, settings } = render(item);
      assert.equal(preset_name, item.name);
      assert.equal(settings.osc_1_transpose % 12 || 0, 0);
      assert.equal(settings.osc_1_on, 1);
      assert.equal(settings.filter_1_on, 1);
      assert.equal(settings.filter_2_on, 0);
      assert.equal(settings.filter_fx_on, 0);
      assert.equal(settings.sample_on, 0);
      assert.equal(settings.lfo_1_sync_type, 0);
      assert.equal(settings.lfo_1_sync, 0);
      for (let i = 1; i <= 4; i++) {
        assert(settings.modulations.some(({ source, destination }, j) =>
          source === "macro_control_" + i && destination && settings["modulation_" + (j + 1) + "_amount"]));
      }
      sounds.add(JSON.stringify(item.parameterMap));
    }
    assert.equal(sounds.size, latest.length);
    if (pro) {
      const locked = build(profile, 14, { settingsVersion: 7, nativeRecipe: false, locks: { filters: true } });
      for (const item of locked) {
        const s = render(item).settings;
        assert.equal(s.filter_1_cutoff, first.parameterMap.filter_1_cutoff);
        assert.equal(s.filter_1_cutoff, item.parameterMap.filter_1_cutoff);
        assert.equal(s.modulation_1_amount, render(first).settings.modulation_1_amount);
      }
    }
    const darkIndex = current.findIndex(item => targetPreset(item, "pigments").roleLabel === "Darker");
    assert(darkIndex >= 0);
    for (const index of [0, darkIndex]) {
      const earlier = targetPreset(old[index], "pigments");
      const updated = targetPreset(current[index], "pigments");
      assert.deepEqual(nativeData(updated), nativeData(earlier));
      if (!index) {
        assert.equal(pgData(updated), pgData(earlier));
        continue;
      }
      const before = pigmentFields(pgData(earlier));
      const after = pigmentFields(pgData(updated));
      assert.equal(before.get("MasterVolume").value, after.get("MasterVolume").value);
      for (const key of ["Filter1_Cutoff", "Filter1_Resonance", "Modulations_F1 Cutoff_LFO 1_Amount"]) {
        assert(after.get(key).value < before.get(key).value, key);
      }
      assert.equal(generatedParameters(updated, "pigments")[0][1], Math.round(after.get("Filter1_Cutoff").value * 100) + "%");
      for (const key of ["Engine1_VA3Osc_FMGain", "Engine1_VA3Osc_NoiseGain"]) {
        assert(after.get(key).value <= before.get(key).value);
      }
    }
    const generated = build(profile, 7);
    assert.equal(new Set(generated.map(item => JSON.stringify(nativeData(item)))).size, generated.length);
    assert.equal(new Set(generated.map(pgData)).size, generated.length);
    const model = generated[0];
    const doc = serum.buildGeneratedSerum2Document(serumSource, model);
    const data = doc.data;
    for (const key of ["presetName", "presetAuthor", "presetDescription", "version", "tags"]) {
      assert.deepEqual(data[key], doc.metadata[key]);
    }
    for (const i of [0, 1]) {
      const osc = data["Oscillator" + i].plainParams;
      assert(!("kParamDetuneWid" in osc));
      assert.equal(osc.kParamUnisonStereo, osc.kParamUnison > 1 ? model.parameterMap["osc_" + (i + 1) + "_stereo_spread"] * 100 : 0);
    }
    assert([0, 1].includes(data.VoiceFilter0.plainParams.kParamKeyTrack));
    assert.deepEqual([0, 1, 2, 3, 4].map(i => data["ModSlot" + i].source[0]), [6, 25, 26, 27, 28]);
    assert(data.FXRack0.FX[0].FXDelay && data.FXRack0.FX[1].FXReverb);
    assert(data.Global0.plainParams.kParamMasterVolume <= .35);
    const pg = pgData(model);
    assert(!pg.includes("A Random bleepy SFX."));
    const fields = pigmentFields(pg);
    assert.equal(fields.get("Engine2_VA3Osc_Osc1Range").value, .5);
    assert.equal(fields.get("FX_BusSend_Bypass").value, 1);
    assert(fields.get("FX1_Dry_Wet").value > 0 && fields.get("FX2_Dry_Wet").value > 0);
    assert(fields.get("Modulations_F1 Cutoff_LFO 1_Amount").value > .5);
    assert.equal(pigments.summarizePigmentsPreset(pg).modulationCount, 5);
    for (const [key, field] of fields) {
      if (key.startsWith("Modulations_") && /Octave|Fine|Pitch/.test(key)) assert.equal(field.value, .5, key);
    }
  }
  // Check real Scratch/Audio exports, including the filter copied from
  // a locked Pro baseline. Version 4 must keep the original switch.
  for (const [build, profile] of [
    [scratchPack, scratch.buildScratchProfile({ family: "pad", register: "high", mood: "dark" })],
    [audioPack, audio.buildAudioProfile({ ...analysis, pitchHz: 880 }, { inputMode: "pad" })],
  ]) {
    for (const locks of pro ? [{}, { filters: true }] : [{}]) {
      const exportDark = settingsVersion => {
        const pack = targetPack(build, profile, 7, { nativeRecipe: true, settingsVersion, locks });
        const model = pack.map(item => targetPreset(item, "serum2")).find(item => item.roleLabel === "Darker");
        return serum.applyGeneratedPresetToSerum2(serumSource.data, model);
      };
      const original = exportDark(4);
      const revised = exportDark(5);
      assert(revised.Oscillator0.plainParams.kParamOctave >= 0);
      assert.equal(original.VoiceFilter0.plainParams.kParamKeyTrack, 0);
      assert.equal(revised.VoiceFilter0.plainParams.kParamKeyTrack, 1);
      original.VoiceFilter0.plainParams.kParamKeyTrack = 1;
      assert.deepEqual(revised, original);
    }
  }
  const generatedSource = pigments.applyGeneratedPresetToPigments(presetText, scratchPack(scratchProfile, 1)[0]);
  const sourceFields = pigmentFields(generatedSource);
  const variants = settingsVersion => pigments.generatePigmentsPresetVariants({ ...input, settingsVersion,
    sourcePreset: { presetText: generatedSource, fileName: "probe.pgtx" } });
  const earlier = variants(4);
  const updated = variants(5);
  assert.equal(earlier[0].presetText, updated[0].presetText);
  const darker = updated.filter(item => (item.role.groupKey ?? item.role.key) === "darker");
  assert(darker.length);
  for (const item of darker) {
    const result = pigmentFields(item.presetText);
    assert(result.get("Filter1_Cutoff").value < sourceFields.get("Filter1_Cutoff").value);
    for (const key of ["Filter1_Resonance", "Engine1_VA3Osc_NoiseGain", "Engine1_VA3Osc_FMGain",
      "Modulations_F1 Cutoff_LFO 1_Amount"]) {
      assert(result.get(key).value <= sourceFields.get(key).value, key);
    }
  }
  const longName = "Écho 🌗".repeat(12) + " 32";
  const named = pigments.renamePigmentsPreset(presetText, longName);
  const bank = await pigments.parsePigmentsBank(pigments.buildPigmentsBank(named, longName));
  assert(bank.summary.name.endsWith(" 32") && !bank.summary.name.includes("�"));
  assert(bank.entryName.endsWith(bank.summary.name));
  assert(Buffer.byteLength(bank.summary.name) <= 64);
  assert(!bank.summary.scalarKeys.some(k => /^(FX7_|Engine1_HarmonicOsc)/.test(k)));
  const shared = serum.buildGeneratedSerum2Document(serumSource, scratchPack(scratchProfile, 1)[0]);
  shared.data.ModSlot5 = { ...structuredClone(shared.data.ModSlot0), destModuleTypeString: "Oscillator", destModuleParamName: "kParamOctave" };
  shared.data.Oscillator0.plainParams.kParamDetuneWid = 46;
  shared.data.Oscillator0.plainParams.kParamUnisonStereo = -55;
  const edits = serum.generateSerum2PresetVariants({ ...input, sourcePreset: shared });
  for (const item of edits) {
    assert.deepEqual(item.data.LFO0, shared.data.LFO0);
    assert.deepEqual(item.data.ModSlot5, shared.data.ModSlot5);
    assert.equal(item.data.Oscillator0.plainParams.kParamDetuneWid, 46);
    assert(item.data.Oscillator0.plainParams.kParamUnisonStereo < 0);
  }
  assert(edits.some(item => item.data.Oscillator0.plainParams.kParamUnisonStereo !== -55));
  const limited = { ...shared, data: { VoiceFilter0: { plainParams: { kParamEnable: 1, kParamFreq: .03 } } } };
  const neutral = serum.generateSerum2PresetVariants({ ...input, sourcePreset: limited });
  assert(neutral.some(item => item.directionUnavailable));
  assert.equal(new Set(neutral.map(item => item.data.VoiceFilter0.plainParams.kParamFreq)).size, neutral.length);

  for (const pack of [scratchPack(scratchProfile, 1), audioPack(audioProfile, 1)]) {
    const closest = pack[0].parameterMap;
    for (const preset of pack) {
      const m = preset.parameterMap;
      const native = vital.applyParameterMapToPreset(seed, preset).settings;
      for (const [phase, range] of [["attack", 2.5], ["decay", 3.4], ["release", 6.5]]) {
        const key = "env_1_" + phase;
        assert(Math.abs(native[key] ** 4 - m[key] * range) < 1e-8, "Vital envelope in seconds");
      }
      const labels = Object.fromEntries(preset.parameters);
      assert.equal(labels["Reverb Mix"], Math.round(native.reverb_dry_wet * 100) + "%");
      for (const fx of ["phaser", "flanger", "delay", "reverb", "chorus"]) {
        assert.equal(native[fx + "_on"], Number(native[fx + "_dry_wet"] > 0));
      }
      if (preset.roleLabel === "Darker") assert(m.filter_1_cutoff < closest.filter_1_cutoff);
      if (preset.roleLabel === "Brighter") assert(m.filter_1_cutoff > closest.filter_1_cutoff);
      if (preset.roleLabel === "More Motion") assert(m.chorus_feedback > closest.chorus_feedback);
    }
    const model = pack[0];
    const serumData = serum.applyGeneratedPresetToSerum2(serumSource.data, model);
    const pg = pigments.applyGeneratedPresetToPigments(presetText, model);
    const facts = synth => Object.fromEntries(generatedParameters(model, synth));
    assert.equal(facts("serum2")["Env Release"], serumData.Env0.plainParams.kParamRelease.toFixed(2) + " s");
    assert.equal(facts("pigments")["Env Attack"], Math.round(pigments.readPigmentsParameter(pg, "Env1_Attack") * 100) + "%");
  }
  const [vitalPack, serumPack, pigmentsPack] = imported({ strategy: { ...strategy, amount: .01 },
    variationOptions: { direction: "stay-close" } });
  assert(serumPack.every(item => item.changedParameters.length), "Low intensity Serum presets should change");
  for (const item of serumPack) {
    assert.equal(item.data.Env0.plainParams.kParamRelease, serumSource.data.Env0.plainParams.kParamRelease);
  }
  for (const item of pigmentsPack) {
    for (const key of ["Env1_Sustain", "Filter1_Cutoff", "FX1_Delay_Feedback"]) {
      assert.equal(pigments.readPigmentsParameter(item.presetText, key), pigments.readPigmentsParameter(presetText, key));
    }
  }
  assert(vitalPack.every(item => !item.changedParameters.some(key => /transpose|_tune$/.test(key))));
  const settings = { osc_1_on: 1, osc_1_transpose: 0, osc_2_on: 1, osc_2_transpose: 0, osc_2_tune: .1,
    filter_1_on: 1, filter_1_cutoff: 70, filter_2_on: 0, filter_2_cutoff: 50, env_1_attack: .5,
    reverb_on: 0, reverb_dry_wet: .4, chorus_on: 1, chorus_mod_depth: .3,
    distortion_on: 1, distortion_mix: .4, osc_1_stereo_spread: .4, modulation_1_amount: -.3,
    modulations: [{ source: "lfo_1", destination: "filter_1_cutoff" }] };
  const probe = (attack, options = {}) => mutation.generatePresetVariants({ ...input,
    sourcePreset: { data: { settings }, fileName: "probe.vital" }, strategy: { ...strategy, amount: .75, attack }, ...options });
  for (const attack of [-1, 1]) {
    for (const item of probe(attack)) {
      const result = item.data.settings;
      assert((result.env_1_attack - .5) * attack < 0);
      assert.equal(result.osc_2_transpose, 0);
      assert.equal(result.osc_2_tune, .1);
      assert.equal(result.reverb_dry_wet, .4);
      assert.equal(result.filter_2_cutoff, 50);
      switch (item.role.groupKey ?? item.role.key) {
        case "darker": assert(result.filter_1_cutoff < 70); break;
        case "brighter": assert(result.filter_1_cutoff > 70); break;
        case "more-motion": assert(result.modulation_1_amount < -.3); break;
        case "steadier": assert(result.modulation_1_amount > -.3); break;
        case "cleaner": assert(result.distortion_mix < .4); break;
        case "dirtier": assert(result.distortion_mix > .4); break;
        case "wider": assert(result.osc_1_stereo_spread > .4); break;
      }
    }
  }
  const dark = (extra, options = {}) => probe(0, { settingsVersion: 6, ...options,
    sourcePreset: { data: { settings: { ...settings, filter_1_blend: 2, ...extra } },
      fileName: "Night Glass.vital", variationSourceKey: "identical" } })
    .find(v => (v.role.groupKey ?? v.role.key) === "darker");
  const unavailable = dark({});
  assert.equal(unavailable.data.settings.filter_1_cutoff, 70);
  assert.equal(unavailable.directionUnavailable, true);
  assert.match(unavailable.name, /^Night Glass \/ Variation/);
  const shelf = { eq_on: 1, eq_high_mode: 0, eq_high_gain: 0 };
  const shelfResult = dark(shelf, { presetName: "Original" });
  assert(shelfResult.data.settings.eq_high_gain < 0);
  assert.match(shelfResult.name, /^Original \/ Darker/);
  assert.equal(dark(shelf, { strategy: { ...strategy, amount: 0 } }).data.settings.eq_high_gain, 0);
  if (pro) assert(dark(shelf, { variationOptions: { locks: { effects: true } } }).directionUnavailable);
  const focus = (role, version, locks = {}) => probe(0, {
    settingsVersion: version, variationOptions: { locks },
    sourcePreset: { data: { settings: { ...settings, stereo_mode: 1, stereo_routing: 0, osc_1_frame_spread: -.4 } },
      fileName: "probe.vital" },
  }).find(item => (item.role.groupKey ?? item.role.key) === role).data.settings;
  const moving = focus("more-motion", 7);
  assert(moving.modulation_1_amount < focus("more-motion", 6).modulation_1_amount);
  assert(moving.osc_1_frame_spread < -.4);
  if (pro) {
    assert(focus("steadier", 7).osc_1_frame_spread <= 0);
    for (let generationSeed = 0; generationSeed < 4; generationSeed++) {
      const strong = probe(0, { settingsVersion: 7, generationSeed, strategy: { ...strategy, amount: 1 },
        variationOptions: { direction: "reimagine" } });
      for (const item of strong.filter(v => v.role.groupKey === "steadier")) {
        assert(item.data.settings.modulation_1_amount <= 0);
      }
    }
    assert.equal(focus("wider", 6).stereo_routing, 0);
    assert(focus("wider", 7).stereo_routing > 0);
    assert.equal(focus("wider", 7, { effects: true }).stereo_routing, 0);
  }
  const shifts = probe(0, { preservePitch: false }).map(v => v.data.settings.osc_2_transpose);
  assert.equal(shifts[0], 0);
  assert(shifts.some(Boolean) && shifts.every(value => [0, -12, 12].includes(value)));
  if (pro) {
    for (const variationOptions of [{ direction: "stay-close" }, { locks: { oscillators: true } }]) {
      assert(probe(0, { preservePitch: false, variationOptions }).every(v => !v.data.settings.osc_2_transpose));
    }
  }
  console.log(edition, "passed legacy export, envelope, display, low intensity, pitch and active module checks.");
}
