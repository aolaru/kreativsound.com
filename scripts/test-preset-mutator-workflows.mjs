import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.MUTATOR_ORIGIN;
if (!origin) throw new Error("Set MUTATOR_ORIGIN to a local dev or preview server.");
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)) {
  throw new Error("Run this regression against localhost. It uses a mock license response.");
}
const zipModule = { exports: {} };
vm.runInNewContext(await readFile("public/vendor/jszip.min.js", "utf8"), {
  module: zipModule, exports: zipModule.exports, Uint8Array, ArrayBuffer, Buffer, setImmediate, setTimeout, clearTimeout, Promise,
});
const JSZip = zipModule.exports;
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ serviceWorkers: "block" });
await context.route("https://api.gumroad.com/v2/licenses/verify", route => route.fulfill({
  json: { success: true, purchase: { product_id: "-A9fzCUAIYZ0QZKoRvyOQA==", email: "test@example.invalid" } },
}));
await context.route(/^https:\/\/(?!api\.gumroad\.com)/, route => route.abort());
const page = await context.newPage();
let dismissNext = false;
page.on("dialog", dialog => {
  if (dialog.type() === "prompt" && dialog.message().startsWith("Collection name")) return dialog.accept("My patches");
  const dismiss = dismissNext;
  dismissNext = false;
  return dismiss ? dialog.dismiss() : dialog.accept();
});
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
page.setDefaultTimeout(60000);
const fixture = await readFile("apps/preset-mutator/public/assets/seeds/vital/raw/KS Shadow Archive.vital");
const audio = Buffer.alloc(44 + 44100 * 2);
audio.write("RIFF", 0); audio.writeUInt32LE(audio.length - 8, 4); audio.write("WAVEfmt ", 8);
audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22); audio.writeUInt32LE(44100, 24);
audio.writeUInt32LE(88200, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34); audio.write("data", 36); audio.writeUInt32LE(88200, 40);
for (let i = 0; i < 44100; i++) audio.writeInt16LE(Math.round(6000 * Math.sin(i / 44100 * Math.PI * 2 * (i < 22050 ? 220 : 880))), 44 + i * 2);
const source = (mode, renamed = false, buffer) => page.locator("#file-input").setInputFiles(mode === "audio"
  ? { name: renamed ? "renamed.wav" : "source.wav", mimeType: "audio/wav", buffer: buffer ?? audio }
  : { name: renamed ? "renamed.vital" : "source.vital", mimeType: "application/json", buffer: buffer ?? fixture });
const download = async locator => {
  const [file] = await Promise.all([page.waitForEvent("download"), locator.click()]);
  try {
    return await readFile(await file.path());
  } finally {
    await file.delete();
  }
};
const label = name => page.getByRole("button", { name, exact: true });
const open = (locator, bytes) => locator.setInputFiles({ name: "test.mutator.json", mimeType: "application/json", buffer: bytes });
async function namedPresets(bytes) {
  const zip = await JSZip.loadAsync(bytes.toString("base64"), { base64: true });
  const files = Object.values(zip.files).filter(file => !file.dir);
  return Object.fromEntries(await Promise.all(files.map(async file =>
    [file.name.split("/").at(-1), await file.async("base64")])));
}

// Build a small FXP with both binary assets and a host trailer. This catches
// length and preservation regressions without bundling any SURGICAL CZ files.
function surgeFixture() {
  const xml = Buffer.from(`<patch revision="24"><meta name="Probe &amp; Test" author="Test"/>
    <parameters><scene_active type="0" value="0"/><scenemode type="0" value="0"/>
    <a_osc1_type type="0" value="2"/><a_osc1_pitch type="2" value="0.5"/>
    <a_osc1_param0 type="2" value="0.5"><modrouting source="6" depth="0.2"/></a_osc1_param0>
    <a_env1_attack type="2" value="-3"/><a_env1_decay type="2" value="-1"/><a_env1_sustain type="2" value="0.5"/>
    <a_filter1_type type="0" value="1"/><a_filter1_cutoff type="2" value="12"/>
    <unknown type="2" value="0.42"/></parameters></patch>`);
  const table = Buffer.alloc(12 + 2 * 32 * 2);
  table.writeUInt32LE(32, 4);
  table.writeUInt16LE(2, 8);
  table.writeUInt16LE(4, 10);
  const tail = Buffer.concat([table, Buffer.alloc(16), Buffer.from("JUCEPrivateData")]);
  const header = Buffer.alloc(92);
  header.write("CcnK", 0);
  header.write("FPCh", 8);
  header.write("cjs3", 16);
  header.writeUInt32BE(92 + xml.length + tail.length - 8, 4);
  header.writeUInt32BE(32 + xml.length + tail.length, 56);
  header.write("sub3", 60);
  header.writeUInt32LE(xml.length, 64);
  header.writeUInt32LE(table.length, 68);
  return { bytes: Buffer.concat([header, xml, tail]), tail };
}
try {
  await page.goto(origin + "/preset-mutator/");
  await page.locator("[data-analytics-decline]").click();
  await label("Generate 3 Variants").click();
  await page.waitForFunction(() => document.querySelectorAll(".preset-card").length === 3);
  const scratchSettings = JSON.parse(await download(label("Save variation settings")));
  assert.equal(scratchSettings.settingsVersion, 7);
  const firstScratch = page.locator(".preset-card .download-button").first();
  const scratchBytes = await download(firstScratch);
  const release = JSON.parse(scratchBytes).settings.env_1_release ** 4;
  assert((await page.locator(".preset-card .param-list").first().innerText()).includes(release.toFixed(2) + " s"));
  const oldScratch = { ...scratchSettings, settingsVersion: 1 };
  await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify(oldScratch)));
  await page.getByText("Saved variation reopened.").waitFor();
  assert.deepEqual(JSON.parse(await download(label("Save variation settings"))), oldScratch);
  assert.notDeepEqual(await download(firstScratch), scratchBytes);
  await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify(scratchSettings)));
  assert.deepEqual(await download(firstScratch), scratchBytes);
  console.log("PASS Free Scratch matches displayed release and restores old and current recipes");

  await page.goto(origin + "/preset-mutator/audio/");
  await source("audio");
  await page.locator("#analysis-passage").waitFor();
  await page.getByLabel("Start (seconds)").fill("0.55");
  await page.getByLabel("End (seconds)").fill("0.95");
  await label("Generate 3 Variants").click();
  await page.waitForFunction(() => document.querySelectorAll(".preset-card").length === 3);
  assert.match(await page.locator("#analysis-metrics").textContent(), /880 Hz/);
  const passageSettings = await download(label("Save variation settings"));
  assert.equal(JSON.parse(passageSettings).settingsVersion, 8);
  assert.deepEqual(JSON.parse(passageSettings).settings.passage, { start: .55, end: .95 });
  const freeAudio = await download(page.locator(".preset-card .download-button").first());
  await page.goto(origin + "/preset-mutator/audio/");
  await open(page.locator("[data-variation-file]"), passageSettings);
  await page.getByText(/Choose the original audio file/).waitFor();
  assert(await label("Choose original source").isVisible());
  await source("audio", true);
  await page.getByText("Saved variation reopened.").waitFor();
  assert.equal(await page.getByLabel("Start (seconds)").inputValue(), "0.55");
  assert.deepEqual(await download(page.locator(".preset-card .download-button").first()), freeAudio);
  await label("Use whole clip").click();
  const savedPrevious = JSON.parse(await download(label("Save variation settings")));
  assert.deepEqual(savedPrevious.settings.passage, { start: .55, end: .95 });
  await label("Restore displayed settings").click();
  assert.equal(await page.getByLabel("Start (seconds)").inputValue(), "0.55");
  const oldAudio = { ...JSON.parse(passageSettings), settingsVersion: 2 };
  delete oldAudio.settings.analysis;
  await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify(oldAudio)));
  await page.getByText("Saved variation reopened.").waitFor();
  assert.deepEqual(JSON.parse(await download(label("Save variation settings"))), oldAudio);
  assert.notDeepEqual(await download(page.locator(".preset-card .download-button").first()), freeAudio);
  await label("Generate New Set").click();
  await page.waitForFunction(() => document.querySelector("#result-set-label").textContent.includes("2 of 2"));
  assert.equal(JSON.parse(await download(label("Save variation settings"))).settingsVersion, 8);
  await label("View Previous Set").click();
  assert.deepEqual(JSON.parse(await download(label("Save variation settings"))), oldAudio);
  console.log("PASS Free Audio analyzes the selected passage and recreates its preset after source relinking");

  await page.goto(origin + "/preset-mutator/mutate/");
  await source("mutate");
  await label("Generate 3 Variants").click();
  await page.waitForFunction(() => document.querySelectorAll(".preset-card").length === 3);
  const freePresetSettings = await download(label("Save variation settings"));
  const currentVital = JSON.parse(freePresetSettings);
  assert.equal(currentVital.settingsVersion, 7);
  assert.equal(currentVital.settings.controls.preservePitch, true);
  assert.equal(currentVital.settings.presetName, "source");
  const legacyControls = { ...currentVital.settings.controls };
  delete legacyControls.preservePitch;
  const freePreset = await download(page.locator(".preset-card .download-button").nth(1));
  const inspector = page.locator(".preset-card").nth(1);
  await inspector.locator("summary").click();
  const cutoff = inspector.locator(".pm-full .pm-reading").filter({ hasText: "filter 1 cutoff" });
  assert.equal(Number(await cutoff.locator("b").textContent()), Number(JSON.parse(freePreset).settings.filter_1_cutoff.toFixed(4)));
  assert.ok(JSON.parse(freePreset).settings.filter_1_cutoff < JSON.parse(fixture).settings.filter_1_cutoff);
  for (const settingsVersion of [1, 2, 3]) {
    const legacy = { ...currentVital, settingsVersion, settings: { ...currentVital.settings, controls: legacyControls } };
    delete legacy.settings.presetName;
    if (settingsVersion === 3) legacy.settings.controls = currentVital.settings.controls;
    await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify(legacy)));
    await page.getByText("Saved variation reopened.").waitFor();
    assert.deepEqual(JSON.parse(await download(label("Save variation settings"))), legacy);
    assert.notDeepEqual(await download(page.locator(".preset-card .download-button").nth(1)), freePreset);
  }
  const previousVital = { ...currentVital, settingsVersion: 6 };
  await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify(previousVital)));
  await page.getByText("Saved variation reopened.").waitFor();
  assert.deepEqual(JSON.parse(await download(label("Save variation settings"))), previousVital);
  await open(page.locator("[data-variation-file]"), freePresetSettings);
  await page.getByText("Saved variation reopened.").waitFor();
  assert.deepEqual(await download(page.locator(".preset-card .download-button").nth(1)), freePreset);
  await page.locator("#preserve-pitch").uncheck();
  await label("Generate New Set").click();
  await page.waitForFunction(() => document.querySelector("#result-set-label").textContent.includes("2 of 2"));
  const pitchSettings = await download(label("Save variation settings"));
  assert.equal(JSON.parse(pitchSettings).settings.controls.preservePitch, false);
  await page.locator("#preserve-pitch").check();
  await open(page.locator("[data-variation-file]"), pitchSettings);
  await page.waitForFunction(() => !document.querySelector("#preserve-pitch").checked);
  console.log("PASS Free Preset uses distinct focused roles and reopens original and updated engine versions");

  const checks = await page.evaluate(async () => {
    const { writeSurgeProgram, parseSurgePatch, generateSurgeVariants, writeSurgeVariant } =
      await import("/preset-engine/surge-format.js");
    const { directedValue } = await import("/preset-engine/mutation.js");
    const { createRng, hashString } = await import("/preset-mutator/engine/common.js");
    const param = (value, type = 2) => ({ value, type });
    const source = (extra = {}) => parseSurgePatch(writeSurgeProgram({ name: "Test", family: "pad", summary: "",
      parameters: { fx_bypass: param(0, 0), a_fb_config: param(7, 0), a_pan2: param(-.4),
        a_env1_attack: param(-3), a_filter1_type: param(0, 0), a_filter1_cutoff: param(40), ...extra } }), "test.fxp", { filterMotion: true });
    const change = (patch, key, options) => generateSurgeVariants({ source: patch, seed: 782,
      roles: [{ key, nameSuffix: key }], directedValue, strategy: { amount: .5 },
      rngFor: str => createRng(hashString(str)), nameFile: name => name, ...options })[0];
    const sweep = { source: 17, depth: 5 };
    const filtered = { a_filter1_type: param(1, 0), a_filter1_cutoff: { ...param(36), modulation: sweep },
      a_lfo0_rate: param(-1), a_lfo0_magnitude: param(1) };
    const motion = params => change(source({ ...filtered, ...params }), "more-motion",
      { settingsVersion: 10, roles: [{ key: "more-motion", goals: { motion: 1.85 }, tuned: true }] });
    const patch = source();
    const dark = change(patch, "darker");
    const next = parseSurgePatch(writeSurgeVariant(dark), "next.fxp");
    const again = change(next, "darker");
    const legacy = change(patch, "darker", { settingsVersion: 3 });
    const wet = source({ fx1_type: param(11, 0), fx1_p9: param(.3), fx1_p8: param(0) });
    const bypass = source({ fx_bypass: param(1, 0) });
    const zero = change(patch, "darker", { strategy: { amount: 0 } });
    return {
      eq: dark.eq.slot === 16 && dark.eq.gain < 0 && !next.targets.has("a_filter1_cutoff"),
      reuse: !again.eq && again.data.settings.fx16_p6 < dark.eq.gain,
      occupied: change(source({ fx16_type: param(2, 0) }), "darker").eq.slot === 15,
      disabled: change(bypass, "darker").directionUnavailable,
      locks: ["filters", "effects"].every(lock => change(patch, "darker", { locks: { [lock]: true } }).directionUnavailable),
      widthDb: change(wet, "wider").data.settings.fx1_p8 > 0,
      oldWidth: !change(wet, "wider", { settingsVersion: 6 }).changedParameters.includes("fx1_p8"),
      lockedWidth: !change(wet, "wider", { locks: { effects: true } }).changedParameters.includes("fx1_p8"),
      width: change(patch, "wider").data.settings.a_pan2 < -.4,
      saturated: change(source({ a_pan2: param(1) }), "wider").directionUnavailable,
      noMotion: change(patch, "more-motion").directionUnavailable,
      filterRate: motion({}).data.settings.a_lfo0_rate > -1,
      protectedRate: !motion({ a_pitch: { ...param(0), modulation: sweep } }).changedParameters.includes("a_lfo0_rate"),
      syncedRate: !motion({ a_lfo0_rate: { ...param(-1), attributes: { temposync: 1 } } }).changedParameters.includes("a_lfo0_rate"),
      zero: !zero.eq && !zero.changedParameters.length,
      legacy: !legacy.eq && !legacy.changedParameters.includes("a_pan2"),
    };
  });
  for (const [key, passed] of Object.entries(checks)) assert.equal(passed, true, key);
  console.log("PASS Surge XT filterless patches, EQ reuse, width, unavailable directions and legacy controls");

  for (const [mode, path] of [["scratch", ""], ["mutate", "mutate/"], ["audio", "audio/"]]) {
    const url = origin + "/preset-mutator-pro/" + path;
    await page.goto(url);
    if (mode === "scratch") {
      assert.equal(await label("Open batch settings").isEnabled(), false);
      await page.locator("#paid-feature-key").fill("test-key");
      await label("Activate Pro").click();
      await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
    } else {
      if (mode === "mutate") {
        await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
        assert.equal(await page.locator("#status").innerText(), "Pro is active. Load a preset to begin.");
      }
      await source(mode);
    }
    await page.getByRole("radio", { name: "Stay close" }).check();
    await page.getByRole("checkbox", { name: "Filters", exact: true }).check();
    await page.locator("#generate-pack").click();
    await page.waitForFunction(() => document.querySelectorAll("[data-shortlist]").length === 32);
    await page.locator("[data-shortlist]:visible").first().check();
    await page.locator("[data-shortlist]:visible").nth(1).check();
    const batch = await download(label("Save batch settings"));
    const data = JSON.parse(batch);
    assert.equal(data.tool, "preset-mutator-pro");
    assert.equal(data.settingsVersion, 10);
    if (mode === "mutate") assert.equal(data.settings.controls.preservePitch, true);
    assert.equal(data.settings.mode, mode);
    assert.equal(data.settings.synth, "vital");
    assert.equal(data.settings.direction, "stay-close");
    assert.equal(data.settings.locks.filters, true);
    assert.equal(data.settings.selected.length, 2);
    assert.equal(data.sources.length, mode === "scratch" ? 0 : 1);
    const before = await namedPresets(await download(label("Export selected")));
    const fullBefore = await namedPresets(await download(page.locator("#download-pack")));
    assert.equal(Object.keys(before).length, 2);
    assert.equal(Object.keys(fullBefore).length, 32);
    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
    await open(page.locator("[data-pro-batch] input[type=file]"), batch);
    if (mode !== "scratch") {
      await page.getByText(/Choose the original source file/).waitFor();
      const different = Buffer.from(mode === "audio" ? audio : fixture);
      different[different.length - 2] ^= 1;
      await source(mode, true, different);
      await page.getByText(/This source does not match/).waitFor();
      await source(mode, true);
    }
    await page.getByText("Saved Pro batch reopened.").waitFor();
    assert.equal(await page.locator("[data-shortlist]:checked").count(), 2);
    const after = await namedPresets(await download(label("Export selected")));
    const fullAfter = await namedPresets(await download(page.locator("#download-pack")));
    assert.deepEqual(after, before);
    assert.deepEqual(fullAfter, fullBefore);
    const oldBatch = { ...data, settingsVersion: 1 };
    delete oldBatch.settings.analysis;
    delete oldBatch.settings.presetName;
    delete oldBatch.settings.controls.preservePitch;
    await open(page.locator("[data-pro-batch] input[type=file]"), Buffer.from(JSON.stringify(oldBatch)));
    if (mode === "mutate") assert(await page.locator("#download-pack").isEnabled());
    assert.deepEqual(JSON.parse(await download(label("Save batch settings"))), oldBatch);
    assert.equal(await page.locator("[data-shortlist]:checked").count(), 2);
    const oldSelected = await namedPresets(await download(label("Export selected")));
    assert.notDeepEqual(Object.values(oldSelected), Object.values(before));
    console.log("PASS Pro", mode, "restores all 32 native presets and the two-item shortlist");
  }
  for (const edition of ["preset-mutator", "preset-mutator-pro"]) {
    const pro = edition.endsWith("-pro");
    const save = label(pro ? "Save batch settings" : "Save variation settings");
    const input = page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]");
    const first = page.locator(".preset-card .download-button:visible").first();
    for (const synth of ["serum2", "pigments"]) {
      await page.goto(origin + "/" + edition + "/");
      if (pro) await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
      await page.locator(`[data-synth-target="${synth}"]`).click();
      await (pro ? page.locator("#generate-pack") : label("Generate 3 Variants")).click();
      const native = await download(first);
      assert.equal(native.subarray(0, synth === "serum2" ? 8 : 2).toString(), synth === "serum2" ? "XferJson" : "PK");
      const settings = await download(save);
      assert.equal(JSON.parse(settings).settings.synth, synth);
      assert.equal(JSON.parse(settings).settingsVersion, pro ? 10 : 5);
      await page.locator('[data-synth-target="vital"]').click();
      assert.equal(JSON.parse(await download(save)).settingsVersion, pro ? 10 : 7);
      await page.locator(`[data-synth-target="${synth}"]`).click();
      assert.deepEqual(await download(first), native);
      if (synth === "pigments") {
        const darker = async () => {
          if (pro) {
            const group = page.locator(".pm-group");
            const label = (await group.locator("option").allTextContents()).find(text => text.startsWith("Darker"));
            await group.selectOption({ label });
          }
          const card = page.locator(".preset-card:visible").filter({ has: page.locator(".pm-role", { hasText: "Darker" }) }).first();
          const data = await download(card.locator(".download-button"));
          if (pro) await page.locator(".pm-group").selectOption({ index: 0 });
          return data;
        };
        const revised = await darker();
        const v4 = { ...JSON.parse(settings), settingsVersion: 4 };
        await open(input, Buffer.from(JSON.stringify(v4)));
        await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
        assert.deepEqual(JSON.parse(await download(save)), v4);
        assert.deepEqual(await download(first), native);
        assert.notDeepEqual(await darker(), revised);
        await open(input, settings);
        await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
        assert.deepEqual(await darker(), revised);
      }
      const previous = { ...JSON.parse(settings), settingsVersion: pro ? 2 : 3 };
      await open(input, Buffer.from(JSON.stringify(previous)));
      await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
      assert.notDeepEqual(await download(first), native);
      assert.deepEqual(JSON.parse(await download(save)), previous);
      await open(input, settings);
      await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
      assert.deepEqual(await download(first), native);

      await page.goto(origin + "/" + edition + "/mutate/");
      if (pro) await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
      const sourceFile = { name: synth === "serum2" ? "test.SerumPreset" : "test.pgtx", mimeType: "application/octet-stream", buffer: native };
      await page.locator("#file-input").setInputFiles(sourceFile);
      await (pro ? page.locator("#generate-pack") : label("Generate 3 Variants")).click();
      const mutated = await download(first);
      assert(await page.locator("#preserve-pitch").isHidden());
      const saved = await download(save);
      await open(input, saved);
      await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
      assert.deepEqual(await download(first), mutated);
      assert.equal(JSON.parse(saved).settingsVersion, pro ? 10 : synth === "pigments" ? 5 : 4);

      await page.goto(origin + "/" + edition + "/audio/");
      await source("audio");
      await page.locator("#analysis-passage").waitFor();
      await page.locator("#synth-select").selectOption(synth);
      await page.locator("#passage-start").fill(".55");
      await page.locator("#passage-end").fill(".95");
      await page.locator(".mutator-suite-action").click();
      const clip = await download(first);
      const audioSettings = await download(save);
      assert.equal(JSON.parse(audioSettings).settingsVersion, pro ? 10 : 8);
      assert.deepEqual(JSON.parse(audioSettings).settings.passage, { start: .55, end: .95 });
      if (synth === "serum2") {
        const original = { ...JSON.parse(audioSettings), settingsVersion: 4 };
        delete original.settings.analysis;
        await open(input, Buffer.from(JSON.stringify(original)));
        await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
        assert.deepEqual(JSON.parse(await download(save)), original);
        assert.notDeepEqual(await download(first), clip);
      }
      await open(input, audioSettings);
      await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
      assert.deepEqual(await download(first), clip);
      console.log("PASS", edition, synth, "Scratch, Preset and selected Audio downloads survive settings round trips");
    }
  }
  for (const pro of [false, true]) {
    const url = origin + "/preset-mutator" + (pro ? "-pro" : "") + "/";
    await page.goto(url);
    if (pro) await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
    const target = page.locator('[data-synth-target="surge-xt"]');
    const save = label(pro ? "Save batch settings" : "Save variation settings");
    const recipeInput = page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]");
    await target.click();
    assert.equal(await page.locator("html").getAttribute("data-synth"), "surge-xt");
    assert.doesNotMatch(await page.locator("body").textContent(), /\bbeta\b/i);
    await page.locator("#family-select").selectOption("texture");
    await page.locator("#register-select").selectOption("low");
    await page.locator("#intent-text").fill("Glass & Ghost");
    await page.locator(".pm-number").fill("77");
    await page.locator(".pm-number").press("Enter");
    if (pro) {
      await page.getByRole("checkbox", { name: "Envelopes" }).check();
      await page.getByRole("radio", { name: "Reimagine" }).check();
    }
    await page.locator(".mutator-suite-action").click();
    await page.waitForFunction(n => document.querySelectorAll(".preset-card").length === n, pro ? 32 : 3);
    const exportButton = page.locator(".preset-card:visible .download-button").first();
    assert.match(await exportButton.innerText(), /\.fxp/i);
    const original = await download(exportButton);
    const xmlEnd = 92 + original.readUInt32LE(64);
    const xml = original.subarray(92, xmlEnd).toString();
    assert.equal(original.subarray(0, 4).toString(), "CcnK");
    assert.equal(original.readUInt32LE(68), original.length - xmlEnd);
    assert(original.readUInt32LE(68) > 12);
    assert.match(xml, /name="Glass &amp; Ghost 1" author="Kreativ Sound"/);
    assert.match(xml, /a_octave type="0" value="-1"/);
    assert.match(xml, /tempoOnSave v="120"/);
    if (pro) {
      await page.locator(".preset-card:visible [data-shortlist]").first().check();
      const pack = await namedPresets(await download(page.locator("#download-pack")));
      assert.equal(Object.keys(pack).length, 32);
      assert(Object.keys(pack).every(name => name.endsWith(".fxp")));
      const envelope = /<a_env1_attack [^>]+>/.exec(xml)[0];
      assert(Object.values(pack).every(encoded => Buffer.from(encoded, "base64").includes(envelope)));
    }
    await page.locator('[data-synth-target="vital"]').click();
    assert.match(await exportButton.innerText(), /\.fxp/i);
    assert.deepEqual(await download(exportButton), original);
    const recipe = await download(save);
    const saved = JSON.parse(recipe);
    assert.equal(saved.settingsVersion, pro ? 10 : 7);
    assert.equal(saved.settings.synth, "surge-xt");
    assert.deepEqual(saved.sources, []);
    assert.equal(saved.settings.controls.intent, "Glass & Ghost");
    assert.equal(saved.settings.controls.amount, 77);
    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector("[data-open], [data-open-variation]").disabled);
    await open(recipeInput, recipe);
    await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.", { exact: true }).waitFor();
    assert.equal(await target.getAttribute("aria-pressed"), "true");
    assert.deepEqual(await download(exportButton), original);
    if (pro) {
      assert.equal(await page.locator("[data-shortlist]:checked").count(), 1);
      const shortlist = await namedPresets(await download(label("Export selected")));
      assert.deepEqual(Buffer.from(Object.values(shortlist)[0], "base64"), original);
    }
    console.log("PASS", pro ? "Pro" : "Free", "Surge XT Scratch uses original patches and reopens without a source");
  }
  for (const pro of [false, true]) {
    const url = origin + "/preset-mutator" + (pro ? "-pro" : "") + "/audio/";
    const target = page.locator("#synth-select");
    const save = label(pro ? "Save batch settings" : "Save variation settings");
    const input = page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]");
    const patch = page.locator(".preset-card .download-button:visible").first();
    const reopened = page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.", { exact: true });
    await page.goto(url);
    await source("audio");
    await page.locator("#analysis-passage").waitFor();
    await target.selectOption("surge-xt");
    assert.equal(await page.locator("html").getAttribute("data-synth"), "surge-xt");
    assert.doesNotMatch(await page.locator("body").textContent(), /\bbeta\b/i);
    await page.locator("#input-mode").selectOption("texture");
    await page.locator("#passage-start").fill(".55");
    await page.locator("#passage-end").fill(".95");
    if (pro) await page.getByRole("checkbox", { name: "Envelopes" }).check();
    await page.locator(".mutator-suite-action").click();
    await page.waitForFunction(count => document.querySelectorAll(".preset-card").length === count, pro ? 32 : 3);
    assert.match(await page.locator("#analysis-metrics").textContent(), /880 Hz/);
    assert.match(await patch.innerText(), /\.fxp/);
    const first = await download(patch);
    const xmlEnd = 92 + first.readUInt32LE(64);
    const xml = first.toString("utf8", 92, xmlEnd);
    assert.equal(first.toString("ascii", 0, 4), "CcnK");
    assert.match(xml, /name="KS Polar Dust Audio 1" author="Kreativ Sound"/);
    assert.match(xml, /a_octave type="0" value="1"/);
    assert.equal(first.readUInt32LE(68), 8204);
    assert.equal(first.length, xmlEnd + 8204);

    let pack;
    if (pro) {
      await page.locator("[data-shortlist]:visible").first().check();
      pack = await namedPresets(await download(page.locator("#download-pack")));
      assert.equal(Object.keys(pack).length, 32);
      assert(Object.keys(pack).every(name => name.endsWith(".fxp")));
      const envelope = /<a_env1_attack [^>]+>/.exec(xml)[0];
      assert(Object.values(pack).every(bytes => Buffer.from(bytes, "base64").includes(envelope)));
    }
    await target.selectOption("vital");
    assert.deepEqual(await download(patch), first);
    await label("Restore displayed settings").click();
    assert.equal(await target.inputValue(), "surge-xt");
    const variation = await download(save);
    const saved = JSON.parse(variation);
    assert.equal(saved.settingsVersion, pro ? 10 : 8);
    assert.equal(saved.settings.synth, "surge-xt");
    assert.deepEqual(saved.settings.passage, { start: .55, end: .95 });
    assert.equal(saved.sources.length, 1);
    assert.equal(saved.sources[0].role, "audio");

    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector("[data-open], [data-open-variation]").disabled);
    await open(input, variation);
    await label("Choose original source").waitFor();
    await source("audio", true);
    await reopened.waitFor();
    assert.equal(await target.inputValue(), "surge-xt");
    assert.equal(await page.locator("#passage-start").inputValue(), "0.55");
    assert.deepEqual(await download(patch), first);
    if (pro) {
      assert.equal(await page.locator("[data-shortlist]:checked").count(), 1);
      assert.deepEqual(await namedPresets(await download(page.locator("#download-pack"))), pack);
    }

    // Same family, controls, source, and seed. Change only the selected audio.
    saved.settings.passage = { start: .05, end: .45 };
    await open(input, Buffer.from(JSON.stringify(saved)));
    await page.waitForFunction(() => document.querySelector("#analysis-metrics").textContent.includes("220 Hz"));
    const second = await download(patch);
    const secondXml = second.toString("utf8", 92, 92 + second.readUInt32LE(64));
    assert.match(secondXml, /a_octave type="0" value="0"/);
    assert.notEqual(/<a_filter1_cutoff [^>]+>/.exec(secondXml)[0], /<a_filter1_cutoff [^>]+>/.exec(xml)[0]);
    assert.deepEqual(second.subarray(92 + second.readUInt32LE(64)), first.subarray(xmlEnd));

    await label("Use whole clip").click();
    await page.locator(".mutator-suite-action").click();
    await page.getByText(pro ? "32 Pro variants ready." : "3 variants ready. Download the ones that feel closest to your track.", { exact: true }).first().waitFor();
    const wholePatch = await download(patch);
    const wholeVariation = await download(save);
    const wholeSaved = JSON.parse(wholeVariation);
    assert.equal(wholeSaved.settingsVersion, pro ? 10 : 8);
    assert.equal(wholeSaved.settings.synth, "surge-xt");
    assert(!Object.hasOwn(wholeSaved.settings, "passage"));
    await open(input, wholeVariation);
    await reopened.waitFor();
    assert.deepEqual(await download(patch), wholePatch);
    console.log("PASS", pro ? "Pro" : "Free", "Surge XT Audio maps distinct passages and restores native exports");
  }
  for (const pro of [false, true]) {
    const url = origin + "/preset-mutator" + (pro ? "-pro" : "") + "/mutate/";
    await page.goto(url);
    if (pro) await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
    const { bytes, tail } = surgeFixture();
    const input = page.locator("#file-input");
    const patch = { name: "test.fxp", mimeType: "application/octet-stream", buffer: bytes };
    await input.setInputFiles({ ...patch, buffer: bytes.subarray(0, 94) });
    await page.getByText("The Surge XT file size does not match its header.").waitFor();
    await input.setInputFiles(patch);
    await page.locator("#surge-pitch-note").waitFor();
    assert.equal(await page.locator("html").getAttribute("data-synth"), "surge-xt");
    assert.doesNotMatch(await page.locator("body").textContent(), /\bbeta\b/i);
    await page.locator(".pm-number").fill("80");
    await page.locator(".pm-number").press("Enter");
    if (pro) await page.getByRole("checkbox", { name: "Envelopes" }).check();
    await page.locator(".mutator-suite-action").click();
    await page.waitForFunction(n => document.querySelectorAll(".preset-card").length === n, pro ? 32 : 3);
    const variant = page.locator(".preset-card .download-button:visible").first();
    const mutated = await download(variant);
    assert.equal(mutated.readUInt32BE(4), mutated.length - 8);
    assert.equal(mutated.readUInt32BE(56), mutated.length - 60);
    const xmlEnd = 92 + mutated.readUInt32LE(64);
    assert.deepEqual(mutated.subarray(xmlEnd), tail);
    const xml = mutated.subarray(92, xmlEnd).toString();
    assert.match(xml, /Probe &amp; Test \/ Closest/);
    assert.match(xml, /a_osc1_pitch type="2" value="0\.5"/);
    assert.match(xml, /modrouting source="6" depth="0\.2"/);
    assert.match(xml, /unknown type="2" value="0\.42"/);
    if (pro) {
      assert.match(xml, /a_env1_attack type="2" value="-3"/);
      await page.locator("[data-shortlist]:visible").first().check();
      const shortlist = await namedPresets(await download(label("Export selected")));
      assert.equal(Object.keys(shortlist).length, 1);
      assert.match(Object.keys(shortlist)[0], /\.fxp$/);
      assert.deepEqual(Buffer.from(Object.values(shortlist)[0], "base64"), mutated);
    }
    const recipe = await download(label(pro ? "Save batch settings" : "Save variation settings"));
    assert.equal(JSON.parse(recipe).settingsVersion, pro ? 10 : 7);
    assert.equal(JSON.parse(recipe).settings.synth, "surge-xt");
    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector("[data-open], [data-open-variation]").disabled);
    await open(page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]"), recipe);
    await label("Choose original source").waitFor();
    await input.setInputFiles({ ...patch, name: "renamed.fxp" });
    await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
    assert.deepEqual(await download(variant), mutated);
    console.log("PASS", pro ? "Pro" : "Free", "Surge XT parameters, binary assets, and recipe round trip");
  }
  // Check the rendered workspace, since the base styles also set synth colors.
  for (const edition of ["preset-mutator", "preset-mutator-pro"]) {
    await page.goto(origin + "/" + edition + "/");
    const root = page.locator("html");
    const initialTheme = await root.getAttribute("data-theme");
    for (const theme of ["light", "dark"]) {
      if (await root.getAttribute("data-theme") !== theme) await page.locator("#theme-toggle").click();
      const fills = new Set();
      for (const [synth, color] of Object.entries({
        serum2: "rgb(84, 178, 250)",
        pigments: theme === "light" ? "rgb(79, 139, 255)" : "rgb(0, 193, 250)",
        "surge-xt": "rgb(255, 147, 0)",
        vital: "rgb(170, 136, 255)",
      })) {
        await page.locator(`[data-synth-target="${synth}"]`).click();
        await page.waitForFunction(expected =>
          getComputedStyle(document.querySelector(".mode-tab.is-active")).backgroundColor === expected,
          color, { timeout: 3000 });
        const gradients = await page.evaluate(() => {
          const image = selector => getComputedStyle(document.querySelector(selector)).backgroundImage;
          return {
            backdrop: image("body"), knob: image(".preset-knob-ring"), tab: image(".mode-tab.is-active"),
            synth: image("[data-synth-target][aria-pressed=true]"), generate: image(".mutator-suite-action"),
          };
        });
        assert.match(gradients.backdrop, /radial-gradient/);
        assert.match(gradients.knob, /conic-gradient/);
        assert.match(gradients.tab, /linear-gradient/);
        assert.equal(gradients.synth, gradients.tab);
        assert.equal(gradients.generate, gradients.tab);
        fills.add(gradients.tab);
        const colors = await page.locator(".control-grid output").evaluateAll(nodes => nodes.map(el => getComputedStyle(el).color));
        assert.equal(new Set(colors).size, synth === "pigments" ? 5 : 1);
      }
      assert.equal(fills.size, 4, "Each synth needs its own gradient");
    }
    if (await root.getAttribute("data-theme") !== initialTheme) await page.locator("#theme-toggle").click();
    console.log("PASS", edition, "synth colors and theme switching");
  }
  // Workspace controls are presentation state only. Use a short numeric fixture
  // here so these UI checks don't need a second large native batch export.
  for (const pro of [false, true]) {
    const base = origin + "/preset-mutator" + (pro ? "-pro" : "") + "/";
    await page.goto(base);
    if (pro) await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
    const generate = page.locator(".mutator-suite-action");
    const amount = page.locator(".pm-number");
    const knob = page.locator(".preset-knob-control");
    const restore = label("Restore displayed settings");
    const save = label(pro ? "Save batch settings" : "Save variation settings");
    const trait = name => page.locator('[data-intent-keyword="' + name + '"]');
    const intent = page.locator("#intent-text");
    const recipe = page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]");
    await intent.fill("Aurora deep shimmer still mono industrial");
    assert.equal(await trait("glass").getAttribute("aria-pressed"), "true");
    assert.equal(await trait("dark").getAttribute("aria-pressed"), "false");
    assert.match(await page.locator("#character-note").innerText(), /Opposing/);
    await trait("dark").click();
    await trait("wide").press("Space");
    assert.equal(await intent.inputValue(), "Aurora still industrial dark wide");
    await label("Clear traits").click();
    assert.equal(await intent.inputValue(), "Aurora");
    await intent.fill("A".repeat(120));
    await trait("wide").click();
    assert.equal(await intent.inputValue(), "A".repeat(120));
    const originalIntent = "Afterglow, moving wide narrow";
    await intent.fill(originalIntent);
    await generate.click();
    await page.locator(".preset-card").first().waitFor();
    const scratch = await download(save);
    await trait("steady").click();
    await restore.click();
    assert.equal(await intent.inputValue(), originalIntent);
    await label("Clear traits").click();
    await open(recipe, scratch);
    await page.waitForFunction(value => document.querySelector("#intent-text").value === value, originalIntent);
    assert.equal(await trait("evolving").getAttribute("aria-pressed"), "true");
    assert.equal(await trait("wide").getAttribute("aria-pressed"), "true");

    await page.goto(base + "audio/");
    await source("audio");
    await page.locator("#analysis-passage").waitFor();
    const start = page.locator("#passage-start");
    const end = page.locator("#passage-end");
    const wave = page.locator("#waveform");
    const waveformFill = () => wave.evaluate(canvas => getComputedStyle(canvas.parentElement).backgroundImage);
    const originalFill = await waveformFill();
    assert.match(originalFill, /linear-gradient/);
    const synthSelect = page.locator("#synth-select");
    const originalSynth = await synthSelect.inputValue();
    await synthSelect.selectOption(originalSynth === "vital" ? "serum2" : "vital");
    assert.notEqual(await waveformFill(), originalFill);
    await synthSelect.selectOption(originalSynth);
    assert.equal(await waveformFill(), originalFill);
    const region = page.locator("#passage-region");
    const play = page.locator("#play-toggle");
    const loop = page.locator("#passage-loop");
    async function drag(from, to) {
      await wave.scrollIntoViewIfNeeded();
      const box = await wave.boundingBox();
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * from, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, y, { steps: 5 });
      await page.mouse.up();
    }
    const near = async (field, expected) => assert(Math.abs(Number(await field.inputValue()) - expected) < .008);
    await drag(.45, .05);
    await near(start, .05);
    await near(end, .45);
    await drag(.45, .38);
    await near(end, .38);
    await drag(.05, .1);
    await near(start, .1);
    await drag(.25, .75);
    await near(start, .6);
    await near(end, .88);
    assert(await region.isVisible());
    await end.fill(".2");
    assert(await generate.isDisabled() && await play.isDisabled());
    await start.fill(".55");
    await end.fill(".95");
    await loop.check();
    await play.click();
    await label("Stop").waitFor();
    await page.waitForTimeout(600);
    assert.equal(await play.innerText(), "Stop");
    const position = Number(await page.locator(".pm-seek").inputValue());
    assert(position >= .55 && position <= .95);
    await play.click();
    await loop.uncheck();
    await play.click();
    await label("Stop").waitFor();
    await label("Play selection").waitFor();
    await generate.click();
    await page.locator(".preset-card").first().waitFor();
    assert.match(await page.locator("#analysis-metrics").textContent(), /880 Hz/);
    if (pro) await page.locator("[data-shortlist]:visible").first().check();
    const native = page.locator(".preset-card .download-button:visible").first();
    const expected = await download(native);
    await label("Use whole clip").click();
    assert(await region.isHidden());
    const saved = await download(save);
    assert.equal(JSON.parse(saved).settingsVersion, pro ? 10 : 8);
    assert.deepEqual(JSON.parse(saved).settings.passage, { start: .55, end: .95 });
    await restore.click();
    assert(await region.isVisible());
    assert.equal(await start.inputValue(), "0.55");
    await page.goto(base + "audio/");
    await page.waitForFunction(() => !document.querySelector("[data-open], [data-open-variation]").disabled);
    await open(recipe, saved);
    await label("Choose original source").waitFor();
    await source("audio", true);
    await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
    assert.equal(await end.inputValue(), "0.95");
    assert(await region.isVisible());
    if (pro) assert.equal(await page.locator("[data-shortlist]:checked").count(), 1);
    assert.deepEqual(await download(native), expected);
    await page.setViewportSize({ width: 320, height: 768 });
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    await label("Use whole clip").click();
    await drag(.1, .7);
    await near(start, .1);
    await near(end, .7);
    await source("audio");
    await region.waitFor({ state: "hidden" });
    assert.equal(await start.inputValue(), "");
    await page.setViewportSize({ width: 1280, height: 768 });
    console.log("PASS", pro ? "Pro" : "Free", "character edits, waveform gestures, loop, passage analysis and native round trip");

    await page.goto(base);
    await amount.fill("67");
    await amount.press("Enter");
    assert.equal(await knob.getAttribute("aria-valuenow"), "67");
    await knob.press("ArrowRight");
    assert.equal(await amount.inputValue(), "68");
    await label("Center all").click();
    assert(await page.locator(".control-grid input").evaluateAll(fields => fields.every(field => field.value === "0")));
    await generate.click();
    await page.locator(".preset-card").first().waitFor();
    assert(await restore.isHidden());
    await label("Subtle").click();
    assert.equal(await amount.inputValue(), "20");
    assert(await restore.isVisible());
    assert.equal(JSON.parse(await download(save)).settings.controls.amount, 68);
    await restore.click();
    assert.equal(await amount.inputValue(), "68");
    assert(await restore.isHidden());
    if (pro) {
      const shown = page.locator(".preset-card:visible");
      assert.equal(await shown.count(), 4);
      await page.locator("[data-shortlist]:visible").first().check();
      await page.locator(".pm-group").selectOption("Darker");
      await page.locator("[data-shortlist]:visible").first().check();
      await label("★ Shortlist").click();
      assert.equal(await shown.count(), 2);
      await label("Grid view").click();
      assert.equal(await shown.count(), 2);
      await label("List view").click();
      await shown.first().locator("summary").click();
      await shown.first().locator(".preset-diagnostic-button").click();
      await page.locator("dialog[open]").waitFor();
      await page.keyboard.press("Escape");
      const filters = page.getByRole("checkbox", { name: "Filters", exact: true });
      const locked = await filters.isChecked();
      await filters.setChecked(!locked);
      await restore.click();
      assert.equal(await filters.isChecked(), locked);
      dismissNext = true;
      await generate.click();
      assert(!dismissNext);
      assert.equal(await page.locator("[data-shortlist]:checked").count(), 2);
      assert.equal(JSON.parse(await download(save)).settings.selected.length, 2);
    }
    await page.goto(base + "mutate/");
    const uploaded = { name: "test.vital", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
      preset_name: "<img src=x onerror=window.badName=true>",
      settings: { filter_1_on: 1, filter_1_cutoff: 70, env_1_attack: 0.3, env_1_release: 0.6, osc_1_on: 1, osc_1_level: 0.8 },
    })) };
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".upload").press("Enter")]);
    await chooser.setFiles(uploaded);
    await generate.click();
    await page.locator(".preset-card").first().waitFor();
    assert.equal(await page.locator(".pm-name img").count(), 0);
    assert(await page.locator(".pm-name").first().evaluate(title => title.textContent.includes("<img")));
    const replace = label("Replace preset");
    const [replacement] = await Promise.all([page.waitForEvent("filechooser"), replace.click()]);
    if (pro) {
      await page.locator("[data-shortlist]:visible").first().check();
      dismissNext = true;
      await replacement.setFiles(uploaded);
      await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
      assert(!dismissNext);
      assert.equal(await page.locator("[data-shortlist]:checked").count(), 1);
    } else {
      await replacement.setFiles(uploaded);
      await page.locator("#presets-panel").waitFor({ state: "hidden" });
    }
    for (const mode of ["", "mutate/", "audio/"]) {
      await page.goto(base + mode);
      if (pro) await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
      for (const width of [1280, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 768 });
        await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
        const box = await generate.boundingBox();
        assert(box.y + box.height <= 768 && box.y >= 0, base + mode + " generation visibility " + width);
      }
    }
    await page.setViewportSize({ width: 1280, height: 768 });
    console.log("PASS", pro ? "Pro" : "Free", "workspace controls, displayed settings, replacement, and responsive layout");
  }
  // Demo work is isolated from both editors. No activation or export is
  // needed to listen, lock the envelope, or preview a shortlist.
  await page.evaluate(() => {
    localStorage.removeItem("preset-mutator-pro-license");
    localStorage.removeItem("preset-mutator-pro-variation-controls-v1");
  });
  for (const edition of ["preset-mutator", "preset-mutator-pro"]) {
    for (const path of ["", "audio/", "mutate/"]) {
      await page.goto(origin + "/" + edition + "/" + path);
      if (await page.locator("[data-analytics-decline]").isVisible()) await page.locator("[data-analytics-decline]").click();
      await page.locator("[data-try-pro]").click();
      const demo = page.locator(".pm-dialog");
      await demo.locator("#demo-group").selectOption("");
      assert.equal(await demo.locator(".pm-samples button").count(), 32);
      await demo.locator("#demo-env").check();
      await demo.locator("#demo-group").selectOption("");
      const attacks = await demo.locator(".pm-samples button").allTextContents();
      assert.equal(new Set(attacks.map(text => text.match(/Amp attack (\d+ ms)/)[1])).size, 1);
      await demo.locator(".pm-samples button").nth(2).click();
      await demo.locator("#demo-stars").click();
      assert.equal(await demo.locator(".pm-samples button").count(), 1);
      assert.equal(await demo.locator("li").count(), 1);
      if (!path) {
        for (const family of ["pad", "pluck"]) {
          await demo.locator("#demo-project").selectOption(family);
          await demo.locator("#demo-a").click();
          await page.waitForFunction(() => document.querySelector(".pm-dialog audio").currentTime > .1);
          await demo.locator("#demo-b").click();
          await page.waitForFunction(() => document.querySelector(".pm-dialog audio").currentSrc.endsWith("-1.mp3")
            && document.querySelector(".pm-dialog audio").readyState >= 2);
        }
      }
      await page.setViewportSize({ width: 320, height: 680 });
      assert(await demo.evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1280, height: 800 });
      assert.equal(await page.locator(".preset-card").count(), 0);
      if (edition.endsWith("pro")) assert(await page.locator("#generate-pack").isDisabled());
    }
  }
  console.log("PASS six account-free demos, recordings, locks and preview-only shortlists");

  const pigments = await import("../apps/preset-mutator/public/engine/pigments-format.js");
  const seed = await readFile("apps/preset-mutator/public/assets/seeds/pigments/raw/KS Pigments Base.pgtpreset");
  const bank = { name: "test.pgtx", mimeType: "application/zip", buffer: Buffer.from(pigments.buildZip(["One", "Two"].map(name => ({
    name: "Pigments/User/Bank/" + name,
    data: pigments.binaryStringToBytes(pigments.renamePigmentsPreset(pigments.bytesToBinaryString(seed), name)),
  })))) };
  for (const mode of ["scratch", "audio", "mutate"]) {
    const path = mode === "scratch" ? "" : mode + "/";
    await page.goto(origin + "/preset-mutator/" + path);
    if (mode === "mutate") {
      await page.locator("#file-input").setInputFiles(bank);
      await page.locator("dialog[open] select").selectOption("1");
      await label("Load preset").click();
      await page.waitForFunction(() => document.querySelector("#preset-name").textContent === "Two");
    } else {
      if (mode === "audio") await page.locator("#synth-select").selectOption("surge-xt");
      else await page.locator('[data-synth-target="surge-xt"]').click();
      if (mode === "audio") {
        await source("audio");
        await page.locator("#analysis-passage").waitFor();
        await page.locator("#passage-start").fill("0.55");
        await page.locator("#passage-end").fill("0.95");
      }
    }
    await page.locator(".pm-number").fill("63");
    await page.locator(".pm-number").press("Enter");
    await page.locator(".mutator-suite-action").click();
    const reference = await download(page.locator(".preset-card .download-button").nth(1));
    if (mode === "mutate") {
      const file = await download(label("Save variation settings"));
      assert.equal(JSON.parse(file).sources[0].entryIndex, 1);
      await page.reload();
      await open(page.locator("[data-variation-file]"), file);
      await label("Choose original source").waitFor();
      await page.locator("#file-input").setInputFiles(bank);
      await page.getByText("Saved variation reopened.").waitFor();
      assert.equal(await page.locator("#preset-name").textContent(), "Two");
      assert.deepEqual(await download(page.locator(".preset-card .download-button").nth(1)), reference);
    }
    await label("Subtle").click();
    if (mode === "scratch") {
      await label("Dismiss").click();
      assert(await page.locator(".pm-transfer").isHidden());
      await label("Show Pro options").click();
    }
    await page.locator(".pm-transfer select").selectOption("1");
    const [child] = await Promise.all([page.waitForEvent("popup"), label("Continue in Pro").click()]);
    child.setDefaultTimeout(15000);
    child.on("pageerror", e => console.error(e));
    await child.locator(".pm-transfer a").waitFor();
    assert.equal(child.url(), origin + "/preset-mutator-pro/" + path);
    assert.equal(await child.locator(".pm-number").inputValue(), "63");
    assert(await child.locator("#generate-pack").isDisabled());
    if (mode === "audio") assert.equal(await child.locator("#passage-start").inputValue(), "0.55");
    if (mode === "mutate") assert.equal(await child.locator("#preset-name").textContent(), "Two");
    else assert.equal(await child.locator("#synth-select").inputValue(), "surge-xt");
    const [copy] = await Promise.all([child.waitForEvent("download"), child.locator(".pm-transfer a").click()]);
    assert.deepEqual(await readFile(await copy.path()), reference);
    await child.locator("#paid-feature-key").fill("test-key");
    await child.locator("#paid-feature-key").press("Enter");
    await child.locator("#generate-pack").click();
    await child.waitForFunction(() => document.querySelectorAll(".preset-card").length === 32);
    if (mode === "scratch") {
      const [refined] = await Promise.all([child.waitForEvent("popup"),
        child.getByRole("button", { name: "Use reference as a new preset source" }).click()]);
      await refined.getByText(/Reference loaded as your preset source/).waitFor();
      await refined.locator("#generate-pack").click();
      await refined.waitForFunction(() => document.querySelectorAll(".preset-card").length === 32);
      await refined.close();
    }
    if (mode === "mutate") {
      const [saved] = await Promise.all([child.waitForEvent("download"), child.locator("[data-save]").click()]);
      const data = await readFile(await saved.path());
      assert.equal(JSON.parse(data).sources[0].entryIndex, 1);
      await child.reload();
      await child.waitForFunction(() => !document.querySelector("[data-open]").disabled);
      await open(child.locator("[data-pro-batch] input[type=file]"), data);
      await child.getByText("Choose original source").waitFor();
      await child.locator("#file-input").setInputFiles(bank);
      await child.getByText("Saved Pro batch reopened.").waitFor();
      assert.equal(await child.locator("#preset-name").textContent(), "Two");
    }
    await child.close();
    await page.evaluate(() => localStorage.removeItem("preset-mutator-pro-license"));
    console.log("PASS", mode, "handoff with original bytes, displayed state and subsequent activation");
  }
  // Changing the playback device must not affect a newly saved Audio set.
  for (const edition of ["preset-mutator", "preset-mutator-pro"]) {
    const pro = edition.endsWith("pro");
    let recipe, reference;
    // Save as Serum 2, reopen and switch to Vital, then reopen the saved Vital recipe.
    for (const rate of [44100, 48000, 48000]) {
      const probe = await context.newPage();
      await probe.addInitScript(rate => {
        window.AudioContext = class extends AudioContext { constructor() { super({ sampleRate: rate }); } };
      }, rate);
      await probe.goto(origin + "/" + edition + "/audio/");
      if (pro && rate === 44100) {
        await probe.locator("#paid-feature-key").fill("test-key");
        await probe.locator("#paid-feature-key").press("Enter");
      }
      await probe.waitForFunction(() => !document.querySelector("[data-open], [data-open-variation]").disabled);
      if (recipe) {
        await open(probe.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]"), recipe);
        await probe.getByText("Choose original source").waitFor();
      }
      await probe.locator("#file-input").setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: audio });
      if (!recipe) await probe.locator(".mutator-suite-action").click();
      const fetchDownload = async selector => {
        const [file] = await Promise.all([probe.waitForEvent("download"), probe.locator(selector).first().click()]);
        return readFile(await file.path());
      };
      if (recipe && JSON.parse(recipe).settings.synth === "serum2") {
        await probe.locator(".preset-card .download-button").first().waitFor();
        await probe.locator("#synth-select").selectOption("vital");
        recipe = await fetchDownload("[data-save], [data-save-variation]");
        assert.equal(JSON.parse(recipe).settings.synth, "vital");
      }
      const native = await fetchDownload(".preset-card .download-button");
      if (reference) assert.deepEqual(native, reference);
      else {
        reference = native;
        await probe.locator("#synth-select").selectOption("serum2");
        recipe = await fetchDownload("[data-save], [data-save-variation]");
        assert.equal(JSON.parse(recipe).settings.synth, "serum2");
        assert.equal(JSON.parse(recipe).settings.analysis.rate, 44100);
      }
      await probe.close();
    }
    console.log("PASS", edition, "identical Vital export at 44.1 and 48 kHz after Serum 2 retarget and resave");
  }

  for (const pro of [false, true]) {
    const base = origin + "/preset-mutator" + (pro ? "-pro" : "") + "/";
    for (const path of ["", "mutate/", "audio/"]) {
      await page.goto(base + path);
      if (pro) await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
      if (path) await source(path.slice(0, -1));
      await page.locator(".pm-number").fill("0");
      await page.locator(".pm-number").press("Enter");
      await page.locator(".mutator-suite-action").click();
      await page.locator(".is-single .preset-card").waitFor();
      assert(await label("Generate baseline").isVisible());
      assert.equal(await page.locator(".preset-card").count(), 1);
      assert.equal(await page.locator("[data-shortlist]").count(), 0);
      assert(await page.locator(".pm-exports").isHidden());
      const save = page.locator(pro ? "[data-save]" : "[data-save-variation]");
      const input = page.locator(pro ? "[data-pro-batch] input[type=file]" : "[data-variation-file]");
      const recipe = await download(save);
      const data = JSON.parse(recipe);
      assert.equal(data.settingsVersion, pro ? 10 : 8);
      await open(input, recipe);
      await page.getByText(pro ? "Saved Pro batch reopened." : "Saved variation reopened.").waitFor();
      assert.equal(await page.locator(".preset-card").count(), 1);
      if (pro && !path) {
        data.settingsVersion = 7;
        data.settings.selected = [2, 31];
        await open(input, Buffer.from(JSON.stringify(data)));
        await page.waitForFunction(() => document.querySelectorAll("[data-shortlist]:checked").length === 2);
        assert.deepEqual(JSON.parse(await download(save)), data);
      }
    }
  }
  console.log("PASS one baseline in six modes, including old 32-item batch with saved indices");

  await page.goto(origin + "/preset-mutator-pro/");
  await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
  for (const target of ["vital", "serum2", "pigments", "surge-xt"]) {
    await page.locator('[data-synth-target="' + target + '"]').click();
    for (const active of ["oscillators", "effects", "envelopes", "filters"]) {
      for (const key of ["oscillators", "effects", "envelopes", "filters"]) {
        await page.locator('[data-component-lock="' + key + '"]').setChecked(key !== active);
      }
      await page.locator("#generate-pack").click();
      await page.waitForFunction(label => document.querySelector(".pm-role")?.textContent.endsWith(label + " variations"),
        ({ oscillators: "Oscillator", effects: "Effects", envelopes: "Envelope", filters: "Filter" })[active]);
      const values = await page.locator(".preset-card .param-list").allTextContents();
      assert.equal(values.length, 32);
      assert(new Set(values).size > 1, target + " " + active + " must expose varying controls");
      if (active === "envelopes") assert.doesNotMatch(await page.locator(".pm-group").textContent(), /Wider/);
    }
    console.log("PASS", target, "four single-component locks show changing readings");
  }
  await page.evaluate(() => localStorage.removeItem("preset-mutator-pro-variation-controls-v1"));
  await page.locator(".pm-forget").click();
  assert.equal(await page.evaluate(() => localStorage.getItem("preset-mutator-pro-license")), null);
  assert.equal(await page.evaluate(() => localStorage.getItem("preset-mutator-pro-verified-license")), null);
  // Each test uses a fresh context. Never touch the user's license or library.
  {
    const base = origin + "/preset-mutator-pro/";
    const card = page.locator(".preset-card:visible").first();
    const native = card.locator(".download-button");
    const sound = page.locator("#sound-direction");
    const batch = page.locator("[data-pro-batch] input[type=file]");
    const save = page.locator("[data-save]");
    const studio = page.locator(".pm-studio");
    const choose = async key => {
      await sound.selectOption(key);
      await page.locator("#generate-pack").click();
      await page.waitForFunction(() => !document.querySelector("[data-save]").disabled);
      await card.waitFor();
      assert.equal(await page.locator(".preset-card").count(), 32);
    };
    const keep = async () => {
      await card.locator("[data-favorite]").click();
      await card.getByText("Saved ♥").waitFor();
    };
    await page.goto(base);
    assert(await label("Mutation Studio").isDisabled());
    await page.locator("#paid-feature-key").fill("test-key");
    await page.locator("#paid-feature-key").press("Enter");
    await page.waitForFunction(() => !document.querySelector("[data-open]").disabled);
    await choose("darker");
    const dark = await download(native);
    await card.locator("[data-pin]").click();
    await keep();
    await card.locator("[data-shortlist]").check();
    const data = await download(save);
    assert.equal(JSON.parse(data).settingsVersion, 10);
    assert.equal(JSON.parse(data).settings.sound, "darker");
    await choose("brighter");
    const bright = await download(native);
    assert(JSON.parse(dark).settings.filter_1_cutoff < JSON.parse(bright).settings.filter_1_cutoff);
    await keep();
    await card.locator("[data-pin]").click();
    await studio.waitFor();
    assert.equal(await studio.locator(".pm-compare-cell").count(), 2);
    await label("Close").click();
    await label("Undo batch").click();
    assert.equal(await sound.inputValue(), "darker");
    assert(await card.locator("[data-shortlist]").isChecked());
    assert.deepEqual(await download(native), dark);
    await label("Redo").click();
    assert.deepEqual(await download(native), bright);
    await open(batch, data);
    await page.getByText("Saved Pro batch reopened.").waitFor();
    assert.deepEqual(await download(native), dark);
    const previousFocus = JSON.parse(data);
    previousFocus.settingsVersion = 9;
    await open(batch, Buffer.from(JSON.stringify(previousFocus)));
    await page.getByText("Saved Pro batch reopened.").waitFor();
    assert.deepEqual(JSON.parse(await download(save)), previousFocus);
    await open(batch, data);
    await page.getByText("Saved Pro batch reopened.").waitFor();
    const invalid = JSON.parse(data);
    invalid.settings.sound = "unknown";
    await open(batch, Buffer.from(JSON.stringify(invalid)));
    await page.getByText(/Invalid sound direction/).waitFor();
    assert.deepEqual(await download(native), dark);
    await label("Undo batch").click();
    await choose("organic");
    assert(await label("Redo").isDisabled());
    await sound.selectOption("brighter");
    for (const name of ["Filters", "Oscillators"]) await page.getByRole("checkbox", { name, exact: true }).check();
    assert(await sound.locator('option[value="brighter"]').isDisabled());
    await page.locator("#generate-pack").click();
    await page.locator("#status").filter({ hasText: /Choose an available sound direction/ }).waitFor();
    for (const name of ["Filters", "Oscillators"]) await page.getByRole("checkbox", { name, exact: true }).uncheck();
    assert(await sound.locator('option[value="brighter"]').isEnabled());
    console.log("PASS Studio comparison, directions, shortlist history, undo, redo and branch replacement");

    await page.goto(base + "audio/");
    await label("Mutation Studio").click();
    const rows = studio.locator(".pm-library-row");
    await rows.nth(1).waitFor();
    const zip = await namedPresets(await download(label("Export 2 to ZIP")));
    assert.deepEqual(Object.values(zip).sort(), [dark, bright].map(x => x.toString("base64")).sort());
    await page.setViewportSize({ width: 320, height: 768 });
    assert(await studio.evaluate(el => el.scrollWidth <= el.clientWidth));
    const [child] = await Promise.all([page.waitForEvent("popup"), rows.first().getByText("Mutate", { exact: true }).click()]);
    await child.getByText(/Reference loaded as/).waitFor({ timeout: 10000 });
    const [file] = await Promise.all([child.waitForEvent("download"), child.getByText(/Download original result/).click()]);
    assert.deepEqual(await readFile(await file.path()), bright);
    await child.close();
    await rows.first().getByText("Move", { exact: true }).click();
    await studio.locator("select").selectOption({ label: "My patches" });
    assert.equal(await rows.count(), 1);
    await rows.first().getByText("Remove", { exact: true }).click();
    await studio.getByText("Export 1 to ZIP").waitFor();
    assert.deepEqual(await download(rows.first().getByText("Download", { exact: true })), dark);
    await label("Close").click();
    await page.setViewportSize({ width: 1280, height: 768 });
    console.log("PASS cross-mode local favorites, collections, removal, ZIP and exact refinement source");

    for (const mode of ["audio", "mutate"]) {
      await page.goto(base + mode + "/");
      await source(mode);
      await choose("ambient");
      const recipe = await download(save);
      assert.equal(JSON.parse(recipe).settingsVersion, 10);
      const before = await download(native);
      await choose("aggressive");
      await label("Undo batch").click();
      assert.deepEqual(await download(native), before);
      await open(batch, recipe);
      await page.getByText("Saved Pro batch reopened.").waitFor();
      assert.deepEqual(await download(native), before);
      console.log("PASS", mode, "focused batch restoration and undo");
    }
    for (const synth of ["serum2", "pigments", "surge-xt"]) {
      await page.goto(base);
      await page.locator('[data-synth-target="' + synth + '"]').click();
      await choose("warmer");
      const [file] = await Promise.all([page.waitForEvent("download"), native.click()]);
      const bytes = await readFile(await file.path());
      const settings = await download(save);
      await open(batch, settings);
      await page.getByText("Saved Pro batch reopened.").waitFor();
      assert.deepEqual(await download(native), bytes);
      await page.goto(base + "mutate/");
      await page.locator("#file-input").setInputFiles({ name: file.suggestedFilename(), mimeType: "application/octet-stream", buffer: bytes });
      await choose("experimental");
      const result = await download(native);
      await open(batch, await download(save));
      await page.getByText("Saved Pro batch reopened.").waitFor();
      assert.deepEqual(await download(native), result);
      await page.goto(base + "audio/");
      await source("audio");
      await page.locator("#synth-select").selectOption(synth);
      await choose("wider");
      const audioExport = await download(native);
      await open(batch, await download(save));
      await page.getByText("Saved Pro batch reopened.").waitFor();
      assert.deepEqual(await download(native), audioExport);
      console.log("PASS", synth, "focused native Scratch, Preset and Audio round trips");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
