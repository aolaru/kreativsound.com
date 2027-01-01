// Fixed example projects and a same-origin, in-memory transfer between tabs.
// User files never enter demo data, URLs, persistent storage or analytics.
const find = selector => document.querySelector(selector);
const paths = { scratch: "", audio: "audio/", preset: "mutate/" };
function modal(title, content) {
  const box = document.createElement("dialog");
  box.className = "pm-dialog";
  box.setAttribute("aria-label", title);
  // Only static markup. All project data is inserted as plain text.
  box.innerHTML = content;
  document.body.append(box);
  box.addEventListener("close", () => box.remove(), { once: true });
  return box;
}

export function chooseEntry(names) {
  const box = modal("Choose a Pigments preset", `
    <form method="dialog">
      <h2>Choose a Pigments preset</h2>
      <label>Bank entry <select autofocus></select></label>
      <div class="pm-inline"><button class="pm-button" value="open">Load preset</button>
        <button class="pm-button" value="cancel">Cancel</button></div>
    </form>`);
  const select = box.querySelector("select");
  for (const [i, name] of names.entries()) select.add(new Option((i + 1) + " · " + name.slice(9), String(i)));
  box.showModal();
  return new Promise(resolve => box.addEventListener("close", () => {
    resolve(box.returnValue === "open" ? select.selectedIndex : null);
  }, { once: true }));
}

function demo({ buildScratchProfile, buildSurgeScratchPack, surgeScratchReadings, createRng, hashString, analyticsEvent }) {
  // Fixed profiles and seed. Return display data only, with no export path.
  function samplePack(family, locks, scale) {
    const profile = buildScratchProfile({ family, mood: "dark", register: "mid", mutationAmount: 50 });
    return buildSurgeScratchPack(profile, 42, {
      count: 32, scale, locks, nameFile: name => name, rngFor: key => createRng(hashString(key)),
    }).map(item => ({ name: item.name, group: item.roleLabel, readings: surgeScratchReadings(item) }));
  }
  analyticsEvent("pro_demo_open");
  const box = modal("Preset Mutator Pro demo", `
    <div class="pm-inline"><span class="pm-gold">PRO DEMO</span>
      <button class="pm-button pm-close" autofocus>Close</button></div>
    <h2>Explore a Surge XT sound</h2>
    <label>Example project <select id="demo-project">
      <option value="pad">KS Veil Choir · Pad</option><option value="pluck">KS Glass Tines · Pluck</option>
    </select></label>
    <p>Compare two recordings from Surge XT. These fixed examples play independently of the controls below.</p>
    <div class="pm-inline">
      <button class="pm-button" id="demo-a" aria-pressed="true">A · Closest</button>
      <button class="pm-button" id="demo-b" aria-pressed="false">B · Darker</button>
      <select aria-label="Recording B" id="demo-clip">
        <option value="1">Darker</option><option value="2">More Motion</option>
        <option value="3">Brighter</option><option value="5">Wider</option>
      </select>
    </div>
    <audio controls preload="none" aria-label="Surge XT recording"></audio>
    <p role="status" id="demo-audio"></p>
    <a class="pm-button" href="/tools/preset-mutator/listen/" target="_blank" rel="noopener">Hear all nine directions on four synths ↗</a>
    <h3>Try the 32-preset workflow</h3>
    <p>Choose a direction and lock the envelopes to hold attack constant. Each edit starts a new example batch and clears its stars.</p>
    <div class="pm-inline">
      <select aria-label="Demo direction" id="demo-direction">
        <option value=".35">Stay close</option><option value="1" selected>Explore</option><option value="1.6">Reimagine</option>
      </select>
      <label><input type="checkbox" id="demo-env"> Lock envelopes</label>
      <label><input type="checkbox" id="demo-filter"> Lock filters</label>
    </div>
    <div class="pm-inline"><select aria-label="Demo group" id="demo-group"></select>
      <button class="pm-button" id="demo-stars" aria-pressed="false">★ Shortlist</button>
      <span role="status" id="demo-count"></span></div>
    <div class="pm-samples"></div>
    <details><summary>Preview ZIP contents</summary><p>Example filenames only. Activate Pro to create and export your own batches.</p>
      <ul></ul></details>
    <div class="pm-inline"><a class="pm-button" href="/tools/preset-mutator/#preset-mutator-compare-title" target="_blank" rel="noopener">Compare editions · $19.95 once</a>
      <button class="pm-button pm-close">Back to my project</button></div>`);
  const get = selector => box.querySelector(selector);
  for (const button of box.querySelectorAll(".pm-close")) button.onclick = () => box.close();
  const audio = get("audio"), family = get("#demo-project");
  function recording(b, start = true) {
    const position = audio.ended || !start ? 0 : audio.currentTime;
    get("#demo-a").setAttribute("aria-pressed", String(!b));
    get("#demo-b").setAttribute("aria-pressed", String(b));
    get("#demo-audio").textContent = "";
    get("#demo-b").textContent = "B · " + get("#demo-clip").selectedOptions[0].text;
    audio.src = "/preset-demo/" + family.value + "-" + (b ? get("#demo-clip").value : 0) + ".mp3";
    audio.currentTime = position;
    if (start) audio.play().catch(error => {
      if (error.name !== "AbortError") get("#demo-audio").textContent = "Recording unavailable. Check your connection or press Play.";
    });
  }
  audio.onplay = () => analyticsEvent("pro_demo_listen");
  get('a[href="/tools/preset-mutator/listen/"]').onclick = () => audio.pause();
  audio.onerror = () => {
    if (box.open) get("#demo-audio").textContent = "Recording unavailable. Check your connection.";
  };
  box.addEventListener("close", () => { audio.pause(); audio.removeAttribute("src"); audio.load(); });
  get("#demo-a").onclick = () => recording(false);
  get("#demo-b").onclick = () => recording(true);
  get("#demo-clip").onchange = () => recording(true);
  let rows, only;
  const stars = new Set(), group = get("#demo-group"), shortlist = get("#demo-stars");
  function render() {
    if (!stars.size) only = false;
    shortlist.disabled = !stars.size;
    shortlist.setAttribute("aria-pressed", String(only));
    group.disabled = only;
    const visible = rows.filter(row => only ? stars.has(row) : !group.value || group.value === row.group);
    get("#demo-count").textContent = visible.length + " shown · " + stars.size + " starred";
    get(".pm-samples").replaceChildren(...visible.map(row => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", String(stars.has(row)));
      const title = document.createElement("strong");
      title.textContent = (stars.has(row) ? "★ " : "☆ ") + row.name + " · " + row.group;
      button.append(title, row.readings.slice(0, 3).map(([k, v]) => k + " " + v).join(" · "));
      button.onclick = () => {
        if (stars.has(row)) stars.delete(row);
        else stars.add(row);
        render();
        (get(".pm-samples").children[visible.indexOf(row)] ?? group).focus({ preventScroll: true });
      };
      return button;
    }));
    get("ul").replaceChildren(...(stars.size ? [...stars] : rows).map(row => {
      const item = document.createElement("li");
      item.textContent = row.name + ".fxp";
      return item;
    }));
  }
  function refresh() {
    const locks = { envelopes: get("#demo-env").checked, filters: get("#demo-filter").checked };
    rows = samplePack(family.value, locks, Number(get("#demo-direction").value));
    stars.clear();
    const previous = group.value;
    const groups = new Set(rows.map(row => row.group));
    group.replaceChildren(...Array.from(groups, name => new Option(name, name)), new Option("All 32", ""));
    if (groups.has(previous) || (previous === "" && group.dataset.ready)) group.value = previous;
    group.dataset.ready = "1";
    render();
  }
  group.onchange = render;
  shortlist.onclick = () => { only = !only; render(); };
  family.onchange = () => { recording(false, false); refresh(); };
  for (const field of box.querySelectorAll("input, #demo-direction")) field.onchange = refresh;
  recording(false, false);
  refresh();
  box.showModal();
}

function mountDemo(options) {
  find("[data-try-pro]").onclick = () => demo(options);
  if (location.hash === "#demo") {
    history.replaceState(null, "", location.pathname + location.search);
    demo(options);
  }
}

// Transfer only to the window opened by this click, after its controller
// has loaded. Never broadcast source data to other tabs.
export function send(mode, payload, status, button, analyticsEvent) {
  const child = window.open("/preset-mutator-pro/" + paths[mode] + "#continue", "_blank");
  if (!child) {
    status.textContent = "Allow this site to open a Pro tab, then try again.";
    return;
  }
  button.disabled = true;
  button.dataset.busy = "true";
  status.textContent = "Opening Pro locally…";
  const timer = setTimeout(() => finish("Transfer timed out. Your project is still here."), 45000);
  function finish(message) {
    clearTimeout(timer);
    window.removeEventListener("message", ready);
    status.textContent = message;
    delete button.dataset.busy;
    button.disabled = false;
  }
  let sent = false;
  async function ready(event) {
    if (event.origin !== location.origin || event.source !== child || event.data?.mode !== mode) return;
    if (event.data.type === "pm-ready" && !sent) {
      sent = true;
      try {
        const project = await payload();
        if (button.disabled) child.postMessage({ type: "pm-project", mode, project }, location.origin);
      } catch {
        finish("Could not prepare this preset. Download it individually or try again.");
        child.postMessage({ type: "pm-failed", mode }, location.origin);
      }
    } else if (event.data.type === "pm-complete") {
      analyticsEvent("pro_handoff_complete");
      finish("Opened in Pro. Your original project stays here.");
    } else if (event.data.type === "pm-failed") finish("Could not continue in Pro. Your project stays here.");
  }
  window.addEventListener("message", ready);
}

export function mountFree(options) {
  const { mode, settings, source, build, analyticsEvent } = options;
  mountDemo(options);
  const panel = find(".pro-upsell");
  const access = find(".pro-upsell-access");
  access.href = "/preset-mutator-pro/" + paths[mode];
  const restore = document.createElement("button");
  restore.type = "button";
  restore.className = "pm-button pm-restore-offer";
  restore.textContent = "Show Pro options";
  restore.onclick = () => {
    panel.classList.remove("pm-quiet");
    try { sessionStorage.removeItem("pm-hide-offer"); } catch {}
    update();
    (strip.hidden ? find("[data-try-pro]") : select).focus();
  };
  panel.append(restore);
  const impression = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting) && !panel.classList.contains("pm-quiet")) {
      analyticsEvent("pro_offer_view");
      impression.disconnect();
    }
  });
  impression.observe(panel);
  const strip = document.createElement("div");
  strip.className = "pm-transfer";
  strip.innerHTML = `
    <div class="pm-inline">
      <select aria-label="Carry this preset into Pro"></select>
      <button class="pm-button" data-continue>Continue in Pro</button>
      <button class="pm-button" data-dismiss>Dismiss</button>
    </div>
    <p>Continue with the displayed settings, source and selected reference in a new tab. Files stay local. Generating new batches requires activation.</p>
    <span role="status"></span>`;
  find(".pro-upsell-copy").after(strip);
  const select = strip.querySelector("select"), button = strip.querySelector("[data-continue]");
  strip.querySelector("[data-dismiss]").onclick = () => {
    panel.classList.add("pm-quiet");
    strip.hidden = true;
    access.hidden = false;
    restore.focus({ preventScroll: true });
    try { sessionStorage.setItem("pm-hide-offer", "1"); } catch {}
  };
  const status = strip.querySelector("[role=status]");
  function update() {
    const names = [...document.querySelectorAll("#preset-list .pm-name")];
    try { if (sessionStorage.getItem("pm-hide-offer")) panel.classList.add("pm-quiet"); } catch {}
    strip.hidden = !names.length || panel.classList.contains("pm-quiet");
    access.hidden = !strip.hidden;
    panel.classList.toggle("pm-ready", !!names.length);
    select.replaceChildren(...names.map((name, i) => new Option((i + 1) + " · " + name.textContent, String(i))));
    status.textContent = "";
  }
  find("#preset-list").addEventListener("results-rendered", update);
  update();
  button.onclick = () => {
    const set = settings.getSet();
    if (!set || settings.awaitingSource || settings.opening) {
      status.textContent = "Finish opening your variation first.";
      return;
    }
    const item = (set.presets ?? set.variants)[select.selectedIndex];
    const project = { controls: set.controls, synth: settings.getSynth(), passage: set.passage,
      example: settings.hasExample?.(), source: source(), entryIndex: settings.getSource()?.entryIndex ?? 0 };
    analyticsEvent("pro_handoff_start");
    send(mode, async () => {
      const { blob, fileName } = await build(item, project.synth);
      return { ...project, reference: new File([blob], fileName, { type: blob.type }) };
    }, status, button, analyticsEvent);
  };
}

export function mountPro(options) {
  const { mode, fields, apply, analyticsEvent, forget } = options;
  const clear = document.createElement("button");
  clear.className = "pm-button pm-forget";
  clear.textContent = "Forget activation on this browser";
  clear.type = "button";
  clear.onclick = () => {
    if (!confirm("Remove the saved license and offline access? This tab stays active until closed or refreshed.")) return;
    try {
      forget();
      find("#paid-feature-key").value = "";
      clear.textContent = "Activation removed. This tab stays active until refreshed.";
      clear.disabled = true;
    } catch { clear.textContent = "Browser storage unavailable. Try again."; }
  };
  find(".app-footer").append(clear);
  mountDemo(options);
  find("#paid-feature-key").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.repeat) find("#paid-feature-unlock-button").click();
  });
  if (location.hash !== "#continue") return;
  history.replaceState(null, "", location.pathname + location.search);
  const parent = window.opener;
  const banner = document.createElement("aside");
  banner.className = "pm-transfer";
  banner.setAttribute("role", "status");
  find("#paid-feature-panel").before(banner);
  const failure = "Transfer unavailable. Return to your original tab and choose Continue in Pro again.";
  banner.textContent = parent ? "Opening your project…" : failure;
  if (!parent) return;
  function detach() {
    window.removeEventListener("message", receive);
    window.opener = null;
    clearTimeout(timer);
  }
  const timer = setTimeout(() => { detach(); banner.textContent = failure; }, 45000);
  async function receive(event) {
    if (event.origin !== location.origin || event.source !== parent || event.data?.mode !== mode) return;
    if (!["pm-project", "pm-failed"].includes(event.data.type)) return;
    detach();
    const project = event.data.project;
    try {
      if (!(project?.reference instanceof File)) throw new Error();
      for (const [key, element] of Object.entries(fields)) {
        if (element.type === "checkbox") element.checked = project.controls[key] ?? true;
        else element.value = String(project.controls[key]);
      }
      await apply(project);
      const link = document.createElement("a");
      link.className = "pm-button";
      link.download = project.reference.name;
      link.href = URL.createObjectURL(project.reference);
      link.textContent = "Download original result · " + project.reference.name;
      banner.textContent = project.refining
        ? "Reference loaded as your preset source. Keep a copy to reopen future batches."
        : "Project opened. Pro creates a new batch from your settings. This exact reference is available until you close or refresh this tab.";
      banner.append(link);
      const refine = document.createElement("button");
      refine.type = "button";
      refine.className = "pm-button";
      refine.textContent = "Use reference as a new preset source";
      const status = document.createElement("span");
      const reference = project.reference;
      refine.onclick = () => send("preset", async () => ({
        source: reference, reference, entryIndex: 0,
        controls: { amount: 50, preservePitch: true, brightness: 0, motion: 0, attack: 0, width: 0, dirt: 0 },
        refining: true,
      }), status, refine, analyticsEvent);
      if (!project.refining) banner.append(refine, status);
      parent.postMessage({ type: "pm-complete", mode }, location.origin);
    } catch {
      banner.textContent = failure;
      parent.postMessage({ type: "pm-failed", mode }, location.origin);
    }
  }
  window.addEventListener("message", receive);
  parent.postMessage({ type: "pm-ready", mode }, location.origin);
}
