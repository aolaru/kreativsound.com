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
page.on("dialog", dialog => dialog.accept());
const errors = [];
page.on("pageerror", error => { errors.push(error.message); console.error(error); });
page.setDefaultTimeout(20000);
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
  return readFile(await file.path());
};
const label = name => page.getByRole("button", { name, exact: true });
const open = (locator, bytes) => locator.setInputFiles({ name: "test.mutator.json", mimeType: "application/json", buffer: bytes });
async function namedPresets(bytes) {
  const zip = await JSZip.loadAsync(bytes.toString("base64"), { base64: true });
  const files = Object.values(zip.files).filter(file => !file.dir);
  return Object.fromEntries(await Promise.all(files.map(async file =>
    [file.name.split("/").at(-1), await file.async("base64")])));
}
try {
  await page.goto(origin + "/preset-mutator/audio/");
  await source("audio");
  await page.locator("#analysis-passage").waitFor();
  await page.getByLabel("Start (seconds)").fill("0.55");
  await page.getByLabel("End (seconds)").fill("0.95");
  await label("Generate 3 Variants").click();
  await page.waitForFunction(() => document.querySelectorAll(".preset-card").length === 3);
  assert.match(await page.locator("#analysis-metrics").textContent(), /880 Hz/);
  const passageSettings = await download(label("Save variation settings"));
  assert.deepEqual(JSON.parse(passageSettings).settings.passage, { start: .55, end: .95 });
  const freeAudio = await download(page.locator(".preset-card .download-button").first());
  await page.goto(origin + "/preset-mutator/audio/");
  await open(page.locator("[data-variation-file]"), passageSettings);
  await page.getByText(/Choose the original audio file/).waitFor();
  await source("audio", true);
  await page.getByText("Saved variation reopened.").waitFor();
  assert.equal(await page.getByLabel("Start (seconds)").inputValue(), "0.55");
  assert.deepEqual(await download(page.locator(".preset-card .download-button").first()), freeAudio);
  await label("Use whole clip").click();
  const savedPrevious = JSON.parse(await download(label("Save variation settings")));
  assert.deepEqual(savedPrevious.settings.passage, { start: .55, end: .95 });
  console.log("PASS Free Audio analyzes the selected passage and recreates its preset after source relinking");

  await page.goto(origin + "/preset-mutator/mutate/");
  await source("mutate");
  await label("Generate 3 Variants").click();
  await page.waitForFunction(() => document.querySelectorAll(".preset-card").length === 3);
  const freePresetSettings = await download(label("Save variation settings"));
  const v2 = JSON.parse(freePresetSettings);
  assert.equal(v2.settingsVersion, 2);
  const freePreset = await download(page.locator(".preset-card .download-button").nth(1));
  assert.ok(JSON.parse(freePreset).settings.filter_1_cutoff < JSON.parse(fixture).settings.filter_1_cutoff);
  await open(page.locator("[data-variation-file]"), Buffer.from(JSON.stringify({ ...v2, settingsVersion: 1 })));
  await page.getByText("Saved variation reopened.").waitFor();
  assert.equal(JSON.parse(await download(label("Save variation settings"))).settingsVersion, 1);
  assert.notDeepEqual(await download(page.locator(".preset-card .download-button").nth(1)), freePreset);
  await open(page.locator("[data-variation-file]"), freePresetSettings);
  await page.getByText("Saved variation reopened.").waitFor();
  assert.deepEqual(await download(page.locator(".preset-card .download-button").nth(1)), freePreset);
  console.log("PASS Free Preset uses distinct focused roles and reopens original and updated engine versions");

  for (const [mode, path] of [["scratch", ""], ["mutate", "mutate/"], ["audio", "audio/"]]) {
    const url = origin + "/preset-mutator-pro/" + path;
    await page.goto(url);
    if (mode === "scratch") {
      assert.equal(await label("Open batch settings").isEnabled(), false);
      await page.locator("#paid-feature-key").fill("test-key");
      await label("Activate Pro").click();
      await page.waitForFunction(() => !document.querySelector("[data-pro-batch] [data-open]").disabled);
    } else {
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
    console.log("PASS Pro", mode, "restores all 32 native presets and the two-item shortlist");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
