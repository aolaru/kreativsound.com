import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const browser = await chromium.launch({ channel: process.env.WAVE_TEST_BROWSER || "chrome", headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const songUrl = pathToFileURL(path.join(root, "apps/wave-mutator/public/song-mutator/index.html")).href;
  await page.goto(songUrl);
  const result = await page.evaluate(async () => {
    const ctx = new AudioContext({ sampleRate: 44100 });
    const source = ctx.createBuffer(2, 88200, 44100);
    for (let ch = 0; ch < 2; ch++) {
      const samples = source.getChannelData(ch);
      for (let i = 0; i < samples.length; i++) samples[i] = .22 * Math.sin(i * .037 + ch * .4) + (i % 6000 < 35 ? .25 : 0);
    }
    const original = source.getChannelData(0).slice();
    const changes = [];
    for (const style of ["dreamlike", "ambient", "ghostly", "trashed"]) {
      const rendered = await renderSong(source, style, 65);
      let difference = 0;
      const samples = rendered.buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        if (!Number.isFinite(samples[i])) throw new Error(`${style}: non-finite sample`);
        difference += Math.abs(samples[i] - original[i]);
      }
      if (difference / samples.length < .005) throw new Error(`${style}: no audible change`);
      changes.push((difference / samples.length).toFixed(3));
    }
    if (new Set(changes).size !== 4) throw new Error("Style outputs unexpectedly match");
    if (!original.every((value, i) => value === source.getChannelData(0)[i])) throw new Error("Source changed");
    const zero = await renderSong(source, "dreamlike", 0);
    if (Math.abs(zero.buffer.getChannelData(0)[200] - original[200]) > 1 / 8388608) throw new Error("Zero intensity changed source beyond quantization");
    const view = new DataView(await encodeSongWav(zero.buffer).arrayBuffer());
    if (view.getUint16(22, true) !== 2 || view.getUint16(34, true) !== 24 || view.getUint32(24, true) !== 44100 || view.getUint32(40, true) !== source.length * 6) throw new Error("Invalid WAV format");
    const packed = view.getUint8(44) | view.getUint8(45) << 8 | view.getUint8(46) << 16;
    if ((packed << 8 >> 8) / 8388608 !== zero.buffer.getChannelData(0)[0]) throw new Error("Preview differs from WAV");
    await loadFile(new File([encodeSongWav(source)], "track.wav", { type: "audio/wav" }));
    if (!song.source) throw new Error("Import failed");
    await render();
    if (!song.result || ui.export.disabled) throw new Error("Render not available for export");
    ui.intensity.value = "40";
    ui.intensity.dispatchEvent(new Event("input"));
    if (song.result || !ui.export.disabled) throw new Error("Stale render can be exported");
    return changes;
  });

  const sourceBytes = Buffer.from(await page.evaluate(async () => {
    const source = new AudioBuffer({ numberOfChannels: 2, sampleRate: 44100, length: 44100 });
    for (let channel = 0; channel < 2; channel++) {
      const samples = source.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i * .037 + channel) * .22;
    }
    return Array.from(new Uint8Array(await encodeSongWav(source).arrayBuffer()));
  }));
  const chooseWav = (name, buffer = sourceBytes) =>
    page.locator("#song-file").setInputFiles({ name, mimeType: "audio/wav", buffer });
  const openSettings = (buffer) => page.locator("#song-variation-file").setInputFiles({
    name: "variation.mutator.json", mimeType: "application/json", buffer,
  });
  const download = async (label) => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label }).click()]);
    return readFile(await file.path());
  };
  const save = page.getByRole("button", { name: "Save variation settings" });
  const exportWav = () => download("Download 24-bit WAV");
  const render = async () => {
    await page.getByRole("button", { name: "Render variation" }).click();
    await page.getByText(/^Variation ready/).waitFor();
  };

  await page.goto(songUrl);
  assert.equal(await save.isEnabled(), false);
  await chooseWav("source.wav");
  await page.getByText("Ready. Choose a style and render a variation.").waitFor();
  await page.getByRole("button", { name: /Trashed/ }).click();
  await page.getByRole("slider", { name: /Intensity/ }).fill("62");
  const rawSettings = await download("Save variation settings");
  const settings = JSON.parse(rawSettings.toString("utf8"));
  assert.deepEqual(settings, {
    format: "kreativ-sound-mutator-settings",
    version: 1,
    tool: "song-mutator",
    settingsVersion: 1,
    settings: { style: "trashed", intensity: 62 },
    sources: [{
      role: "mix", sizeBytes: sourceBytes.length,
      sha256: createHash("sha256").update(sourceBytes).digest("hex"),
    }],
  });
  await render();
  const originalRender = await exportWav();

  await page.goto(songUrl);
  await openSettings(rawSettings);
  await page.getByText("Settings read. Choose the original WAV above to reopen the variation.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Render variation" }).isEnabled(), false);
  const wrongWav = Buffer.from(sourceBytes);
  wrongWav[50] ^= 1;
  await chooseWav("source.wav", wrongWav);
  await page.getByText(/This WAV does not match/).waitFor();
  assert.equal(await save.isEnabled(), false);
  await chooseWav("renamed.wav");
  await page.getByText("Variation settings opened. Render to hear the result.").waitFor();
  assert.equal(await page.getByRole("button", { name: /Trashed/ }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByRole("slider", { name: /Intensity/ }).inputValue(), "62");
  await render();
  assert.deepEqual(await exportWav(), originalRender);

  for (const [invalid, error] of [
    [Buffer.from("{"), "This file is not valid JSON."],
    [Buffer.from(JSON.stringify({ ...settings, tool: "wave-mutator" })), "This settings file is for a different Mutator tool."],
    [Buffer.from(JSON.stringify({ ...settings, version: 2 })), "This version of the Mutator Suite settings format is unsupported."],
    [Buffer.from(JSON.stringify({ ...settings, settingsVersion: 2 })), "This version of Song Mutator settings is unsupported."],
    [Buffer.from(JSON.stringify({ ...settings, settings: { style: "trashed", intensity: "0" } })), "The variation needs a valid style and an intensity from 0 to 100."],
    [Buffer.alloc(64 * 1024 + 1), "Choose a settings file no larger than 64 KiB."],
  ]) {
    await openSettings(invalid);
    await page.getByText(error, { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Download 24-bit WAV" }).isEnabled(), true);
  }
  await openSettings(rawSettings);
  await page.getByText("Variation settings opened. Render to hear the result.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Download 24-bit WAV" }).isEnabled(), false);
  await render();
  await openSettings(Buffer.from(JSON.stringify({
    ...settings,
    sources: [{ ...settings.sources[0], sha256: "0".repeat(64) }],
  })));
  await page.getByRole("button", { name: "Cancel opening" }).click();
  assert.deepEqual(await exportWav(), originalRender);

  if (errors.length) throw new Error(errors.join("\n"));
  console.log("Song Mutator audio and workflow checks passed:", result.join(", "));
  console.log("Variation settings round-trip, source verification, and invalid imports passed.");
} finally {
  await browser.close();
}
