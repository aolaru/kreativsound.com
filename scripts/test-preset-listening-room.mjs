import assert from "node:assert/strict";
// Run against the built site with MUTATOR_ORIGIN set to the preview server.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = new URL("/", process.env.MUTATOR_ORIGIN).href;
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1200, height: 940 } });
const url = base + "tools/preset-mutator/listen/";
const errors = [],
  downloaded = new Set();
// Observe real Web Audio starts without replacing the decoder or playback.
p.on("pageerror", (err) => errors.push(err.message));
p.on("response", (r) => {
  if (r.url().includes("preset-listen") && r.ok()) downloaded.add(r.url());
});
p.setDefaultTimeout(30000);
await p.addInitScript(() => {
  window.starts = [];
  const play = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.starts.push([
      this.buffer.duration,
      this.buffer.numberOfChannels,
      args[1],
      this.loop,
      this.context.state,
    ]);
    return play.apply(this, args);
  };
});
const clickStart = async (selector) => {
  const count = await p.evaluate(() => window.starts.length);
  await p.click(selector);
  await p.waitForFunction((k) => window.starts.length > k, count);
  const last = await p.evaluate(() => window.starts.at(-1));
  assert(Math.abs(last[0] - 10) < 0.05 && last[1] === 2);
  return last;
};
const pos = () => p.locator("#position").evaluate((e) => e.valueAsNumber);
const waitPos = (n) => p.waitForFunction((t) => document.getElementById("position").valueAsNumber > t, n);
const decline = async () => {
  if (await p.locator("[data-analytics-decline]").isVisible())
    await p.locator("[data-analytics-decline]").click();
};
try {
  await p.goto(url);
  await decline();
  await p.waitForFunction(() => {
    const thumbnails = [...document.querySelectorAll(".mode-selection img")];
    return thumbnails.length === 3 && thumbnails.every((img) => img.complete && img.naturalWidth > 0);
  });
  await p.waitForFunction(() =>
    performance.getEntriesByType("resource").some((r) => r.name.endsWith("serum2-more-motion.mp3")),
  );
  assert.equal(downloaded.size, 1);
  assert.equal(await p.evaluate(() => window.starts.length), 0);
  await clickStart("#play");
  await waitPos(0.35);
  await clickStart("#loop");
  for (const [mode, label] of [
    ["scratch", "Scratch"],
    ["preset", "Preset"],
    ["audio", "Audio"],
  ]) {
    const prefix = mode === "scratch" ? "" : mode + "-";
    const reference = mode === "audio" ? "Reference" : "Original";
    await clickStart(`[data-mode="${mode}"]`);
    for (const [synth, name] of [
      ["serum2", "Serum 2"],
      ["vital", "Vital"],
      ["pigments", "Pigments"],
      ["surge-xt", "Surge XT"],
    ]) {
      await clickStart(`[data-synth="${synth}"]`);
      assert.equal(await p.textContent("#instrument"), `${name} · ${label}`);
      const before = await pos();
      const start = await clickStart("#original");
      assert((start[2] - before + 10) % 10 < 0.8);
      assert.equal(await p.innerText("#sound"), reference);
      assert(downloaded.has(`${base}preset-listen/${synth}-${prefix}original.mp3`));
      await clickStart("#variation");
      for (const direction of [
        "darker",
        "brighter",
        "warmer",
        "wider",
        "more-motion",
        "ambient",
        "aggressive",
        "organic",
        "experimental",
      ]) {
        const selector = `[data-direction="${direction}"]`;
        const info = await clickStart(selector);
        assert(info[3]);
        assert.equal(await p.innerText("#sound"), await p.innerText(selector + " strong"));
        assert.equal(await p.innerText("#message"), "");
        const params = new URL(p.url()).searchParams;
        assert.equal(params.get("mode"), mode);
        assert.equal(params.get("direction"), direction);
        assert(downloaded.has(`${base}preset-listen/${synth}-${prefix}${direction}.mp3`));
      }
      console.log("PASS", synth, mode, "reference + nine directions");
    }
  }
  assert.equal(downloaded.size, 120);
  await p.click("#play");
  const paused = await pos();
  await p.waitForTimeout(250);
  assert.equal(await pos(), paused);
  await p.click("#position");
  await p.locator("#position").press("Home");
  await p.locator("#position").press("ArrowRight");
  assert.equal(await pos(), 0.01);
  for (const at of [0, 3.72, 6.67]) assert.equal((await clickStart('[data-at="' + at + '"]'))[2], at);
  await p.locator("#position").evaluate((el) => {
    el.value = "9.75";
    el.dispatchEvent(new Event("input"));
  });
  await p.waitForFunction(() => document.querySelector("#position").valueAsNumber < 1);
  await clickStart("#loop");
  await p.locator("#position").evaluate((el) => {
    el.value = "9.82";
    el.dispatchEvent(new Event("input"));
  });
  await p.waitForFunction(() => document.querySelector("#play").innerText.trim() === "Play");
  assert.equal((await clickStart("#restart"))[2], 0);
  console.log("PASS pause / seek / markers / loop / restart");
  await p.reload();
  assert.equal(await p.innerText("#sound"), "More Experimental");
  assert.equal(await p.textContent("#instrument"), "Surge XT · Audio");
  await p.route("**/vital-audio-experimental.mp3", (r) => r.abort(), { times: 1 });
  await p.click("[data-synth=vital]");
  await p.getByText(/Couldn’t load/).waitFor();
  await clickStart("#play");
  assert.equal(await p.innerText("#message"), "");
  await p.evaluate(() => {
    for (const btn of document.querySelectorAll("[data-direction]")) btn.click();
    document.querySelector("[data-direction=brighter]").click();
  });
  await waitPos(0.5);
  assert.equal(await p.innerText("#sound"), "Brighter");
  assert.equal(await p.innerText("#message"), "");
  console.log("PASS share, retry and rapid switching");
  await p.setViewportSize({ width: 320, height: 680 });
  await p.goto(url + "?synth=pigments&direction=wider");
  assert.equal(await p.textContent("#instrument"), "Pigments · Scratch");
  assert.equal(await p.innerText("#sound"), "Wider");
  await p.click('[data-mode="preset"]');
  assert.equal(await p.textContent("#instrument"), "Pigments · Preset");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.goto(base + "preset-mutator/#demo");
  await p.click("#demo-a");
  await p.waitForFunction(() => document.querySelector("audio")?.currentTime > 0.08);
  const [child] = await Promise.all([
    p.waitForEvent("popup"),
    p.click('.pm-dialog a[href="/tools/preset-mutator/listen/"]'),
  ]);
  await child.waitForSelector("#player");
  assert(await p.locator(".pm-dialog audio").evaluate((a) => a.paused));
  assert.equal(child.url(), url);
  await child.close();
  await p.setViewportSize({ width: 320, height: 680 });
  assert(await p.locator(".pm-dialog").evaluate((d) => d.scrollWidth <= d.clientWidth));
  console.log("PASS existing demo stops during handoff");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
