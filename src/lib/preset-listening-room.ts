// The same timed performance is recorded for every sound. Keep the playhead
// on a single audio clock, including when a new selection is still loading.
const root = document.querySelector<HTMLElement>("#player")!;
const get = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
const synths = [...root.querySelectorAll<HTMLButtonElement>("[data-synth]")];
const modes = [...root.querySelectorAll<HTMLButtonElement>("[data-mode]")];
const directions = [...root.querySelectorAll<HTMLButtonElement>("[data-direction]")];
const seek = root.querySelector<HTMLInputElement>("#position")!;
const canvas = root.querySelector("canvas")!;
const play = get("play");
const loop = get("loop");
const status = document.getElementById("message")!;
const duration = Number(seek.max);
const params = new URLSearchParams(location.search);
let synth = synths.find(b => b.dataset.synth === params.get("synth")) ?? synths[1];
let mode = modes.find(b => b.dataset.mode === params.get("mode")) ?? modes[0];
let direction = directions.find(b => b.dataset.direction === params.get("direction")) ?? directions[4];
let original = false;
let context: AudioContext;
let source: AudioBufferSourceNode | undefined;
let gain: GainNode | undefined;
let clip: AudioBuffer | undefined;
let playing = false;
let offset = 0;
let started = 0;
let frame = 0;
let loading: AbortController | undefined;
const buffers = new Map<string, AudioBuffer>();

function position() {
  if (!source) return offset;
  const elapsed = Math.max(0, context.currentTime - started);
  return source.loop ? elapsed % duration : Math.min(duration, elapsed);
}

function display() {
  const pos = position();
  seek.value = String(pos);
  seek.setAttribute("aria-valuetext", pos.toFixed(1) + " seconds");
  get("time").textContent = "0:" + String(Math.floor(pos)).padStart(2, "0") + " / 0:10";
  cancelAnimationFrame(frame);
  if (source) frame = requestAnimationFrame(display);
}

function waveform() {
  const ctx = canvas.getContext("2d")!;
  const scale = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * scale;
  canvas.height = h * scale;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff38";
  ctx.fillRect(0, h/2, w, 1);
  if (!clip || !w) return;
  const left = clip.getChannelData(0), right = clip.getChannelData(1);
  const gradient = ctx.createLinearGradient(0, 0, w, 0);
  gradient.addColorStop(0, synth.dataset.tone!);
  gradient.addColorStop(1, synth.dataset.shine!);
  ctx.fillStyle = gradient;
  const step = left.length / w;
  for (let x = 0; x < w; x += 3) {
    let peak = 0;
    const end = Math.min(left.length, (x + 3) * step);
    for (let i = Math.floor(x * step); i < end; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    const height = Math.min(h, Math.sqrt(peak) * h * 1.26);
    ctx.fillRect(x, (h - height)/2, 2, Math.max(height, 1));
  }
}

function silence() {
  if (!source || !gain) return;
  // Fade the old voice over the first few milliseconds of its replacement.
  const now = context.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0, now, .003);
  source.onended = null;
  source.stop(now + .02);
  source = undefined;
  gain = undefined;
}

function setPlaying(value: boolean) {
  playing = value;
  play.classList.toggle("playing", value);
  play.querySelector("strong")!.textContent = value ? "Pause" : "Play";
  if (!value) {
    offset = position();
    silence();
    display();
  }
}

function start(at: number) {
  silence();
  offset = at >= duration ? 0 : at;
  if (playing && clip) {
    source = context.createBufferSource();
    source.buffer = clip;
    source.loop = loop.getAttribute("aria-pressed") === "true";
    source.loopEnd = duration;
    gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(1, context.currentTime + .012);
    source.connect(gain).connect(context.destination);
    source.onended = () => {
      source = undefined;
      offset = 0;
      setPlaying(false);
    };
    started = context.currentTime - offset;
    source.start(0, offset);
  }
  display();
}

async function select() {
  for (const btn of synths) btn.setAttribute("aria-pressed", String(btn === synth));
  for (const btn of modes) btn.setAttribute("aria-pressed", String(btn === mode));
  for (const btn of directions) btn.setAttribute("aria-pressed", String(btn === direction));
  get("original").setAttribute("aria-pressed", String(original));
  get("variation").setAttribute("aria-pressed", String(!original));
  root.style.setProperty("--tone", synth.dataset.tone!);
  root.style.setProperty("--shine", synth.dataset.shine!);
  const referenceLabel = mode.dataset.mode === "audio" ? "Reference" : "Original";
  get("original").querySelector("span")!.textContent = referenceLabel;
  get("instrument").textContent = synth.textContent + " · " + mode.textContent?.trim();
  get("source-example").textContent = mode.dataset.description!;
  get("sound").textContent = original ? referenceLabel : direction.querySelector("strong")!.textContent;
  get("tip").textContent = direction.dataset.tip!;
  loading?.abort();
  const controller = loading = new AbortController();
  // Scratch retains the URLs used by the first release of the listening room.
  const prefix = mode.dataset.mode === "scratch" ? "" : mode.dataset.mode + "-";
  const key = synth.dataset.synth + "-" + prefix + (original ? "original" : direction.dataset.direction);
  offset = position();
  silence();
  clip = buffers.get(key);
  status.textContent = "";
  waveform();
  display();
  if (!clip) {
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) status.textContent = "Loading recording…";
    }, 400);
    try {
      const response = await fetch("/preset-listen/" + key + ".mp3", { signal: controller.signal });
      if (!response.ok) throw new Error();
      const bytes = await response.arrayBuffer();
      const decoder = context ?? new OfflineAudioContext(2, 1, 44100);
      const decoded = await decoder.decodeAudioData(bytes);
      if (controller.signal.aborted) return;
      clip = decoded;
      // Bound decoded audio memory on mobile. Other files stay in the HTTP cache.
      if (buffers.size >= 6) buffers.delete(buffers.keys().next().value!);
      buffers.set(key, decoded);
      status.textContent = "";
      waveform();
    } catch {
      if (controller.signal.aborted) return;
      setPlaying(false);
      status.textContent = "Couldn’t load the recording. Press Play to retry.";
      return;
    } finally {
      clearTimeout(timer);
      if (loading === controller) loading = undefined;
    }
  } else {
    loading = undefined;
  }
  if (playing) start(offset);
}

function begin() {
  try {
    context ??= new AudioContext();
    context.resume().catch(() => {
      setPlaying(false);
      status.textContent = "Audio paused. Press Play to resume.";
    });
    setPlaying(true);
    if (clip) {
      status.textContent = "";
      start(offset);
    } else if (!loading) select();
  } catch {
    setPlaying(false);
    status.textContent = "Use a browser with Web Audio support to listen.";
  }
}

function choose() {
  const url = new URL(location.href);
  url.searchParams.set("mode", mode.dataset.mode!);
  url.searchParams.set("synth", synth.dataset.synth!);
  url.searchParams.set("direction", direction.dataset.direction!);
  history.replaceState(null, "", url);
  select();
}

for (const btn of synths) btn.onclick = () => { synth = btn; choose(); };
for (const btn of modes) btn.onclick = () => { mode = btn; choose(); };
for (const btn of directions) btn.onclick = () => { original = false; direction = btn; choose(); };
get("original").onclick = () => { if (!original) { original = true; select(); } };
get("variation").onclick = () => { if (original) { original = false; select(); } };
play.onclick = () => playing ? setPlaying(false) : begin();
get("restart").onclick = () => { offset = 0; begin(); };
seek.oninput = () => start(Number(seek.value));
for (const button of root.querySelectorAll<HTMLButtonElement>("[data-at]")) {
  button.onclick = () => { offset = Number(button.dataset.at); begin(); };
}
loop.onclick = () => {
  const enabled = loop.getAttribute("aria-pressed") !== "true";
  loop.setAttribute("aria-pressed", String(enabled));
  if (source) start(position());
};
window.addEventListener("pagehide", () => setPlaying(false));
new ResizeObserver(waveform).observe(canvas);
select();
