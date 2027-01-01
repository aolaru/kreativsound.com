const find = selector => document.querySelector(selector);

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(label, action, className = "pm-button") {
  const control = node("button", className, label);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

export function mountCharacter(input, read, edit) {
  const chips = document.querySelectorAll("[data-intent-keyword]");
  const clear = find("#clear-character");
  const note = find("#character-note");
  function change(keyword) {
    const next = edit(input.value, keyword);
    if (next.length > input.maxLength) {
      note.textContent = "Shorten the name to fit this trait within 120 characters.";
      return;
    }
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  for (const chip of chips) chip.addEventListener("click", () => change(chip.dataset.intentKeyword));
  clear.addEventListener("click", () => change());
  return () => {
    const { active, conflict } = read(input.value);
    for (const chip of chips) chip.setAttribute("aria-pressed", String(active.includes(chip.dataset.intentKeyword)));
    clear.disabled = !active.length;
    const hint = conflict ? "Opposing keywords found. Highlighted traits take priority."
      : input.value.trim() && !active.length ? "These words only name the presets. Pick a trait to shape the sound."
      : "Highlighted traits shape the sound. All words name the presets.";
    if (note.textContent !== hint) note.textContent = hint;
  };
}

function mountSource() {
  const replace = find(".pm-replace");
  if (!replace) return;
  const input = find("#file-input");
  find(".upload-panel > .section-head").append(replace);
  replace.addEventListener("click", () => input.click());
  input.closest("label").addEventListener("keydown", event => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      input.click();
    }
  });
  const indicator = find("#preset-summary, #waveform-drop-cta");
  const audio = Boolean(find("#waveform"));
  const sync = () => {
    replace.hidden = audio ? !indicator.hidden : indicator.hidden;
    if (audio) find(".upload-panel").classList.toggle("pm-loaded", !replace.hidden);
  };
  new MutationObserver(sync).observe(indicator, { attributes: true, attributeFilter: ["hidden"] });
  sync();
  if (audio) {
    find(".upload-panel").append(find(".refinement-settings-grid"));
  } else {
    find(".upload-panel").append(...document.querySelectorAll(".pitch-choice"));
  }
}

function mountKnob(knob) {
  const number = node("input", "pm-number");
  number.type = "number";
  number.min = "0";
  number.max = "100";
  number.value = String(Math.round(knob.value));
  number.setAttribute("aria-label", "Mutation intensity in percent");
  knob.numberInput = number;
  number.addEventListener("change", () => {
    knob.update(Number.isFinite(number.valueAsNumber) ? Math.round(number.valueAsNumber) : knob.value);
  });
  number.addEventListener("keydown", event => {
    if (event.key === "Enter") number.blur();
    if (event.key === "Escape") number.value = String(Math.round(knob.value));
  });
  const value = node("label", "pm-amount");
  value.append(number, "%");
  const steps = node("div", "pm-steps");
  for (const [label, amount] of [["Subtle", 20], ["Medium", 50], ["Extreme", 85]]) {
    const step = button(label, () => knob.update(amount));
    step.title = amount + "%";
    steps.append(step);
  }
  knob.target.append(value, steps);
  knob.control.title = "Drag vertically. Hold Shift for precision. Double-click to reset.";
  const options = find("[data-pro-variation-controls]");
  if (options) find(".macro-panel").append(options);
}

function mountSliders() {
  const sliders = [...document.querySelectorAll(".control-grid input[type=range]")];
  const reset = slider => {
    slider.value = "0";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  };
  for (const slider of sliders) {
    slider.addEventListener("dblclick", () => reset(slider));
    slider.title = "Double-click to center";
  }
  find(".refinement-head").append(button("Center all", () => sliders.forEach(reset)));
  return () => {
    for (const slider of sliders) {
      const percent = 50 + Number(slider.value) / 2;
      slider.style.setProperty("--start", Math.min(percent, 50) + "%");
      slider.style.setProperty("--end", Math.max(percent, 50) + "%");
      slider.setAttribute("aria-valuetext", slider.value + "%");
    }
  };
}

// A result snapshot belongs to the displayed set. Reading it never advances a
// seed or reruns generation, even for files from earlier settings versions.
function trackSettings({ knob, settings, variationControls, setPassage, synthSelect, displayedSynth }) {
  const paint = mountSliders();
  const notice = node("div", "pm-changes");
  const message = node("span", "", "Edits apply to the next set. Save keeps the displayed settings.");
  message.setAttribute("role", "status");
  const context = node("p", "pm-context");
  find(".presets-panel > .section-head h2").after(context);
  const restore = button("Restore displayed settings", () => {
    const snapshot = settings.getSet();
    for (const [key, field] of Object.entries(settings.fields)) {
      if (field.type === "checkbox") field.checked = snapshot.controls[key] ?? true;
      else field.value = String(snapshot.controls[key]);
    }
    variationControls?.write(snapshot);
    setPassage?.(snapshot.passage);
    if (synthSelect && synthSelect.value !== displayedSynth()) {
      synthSelect.value = displayedSynth();
      synthSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
    knob.update(snapshot.controls.amount, { immediate: true });
    settings.fields.brightness.dispatchEvent(new Event("input", { bubbles: true }));
    knob.control.focus({ preventScroll: true });
  });
  notice.append(message, restore);
  find(".pm-actions").append(notice);
  const action = find(".mutator-suite-action .button-label");
  const defaultAction = action.textContent;
  let lastSet;
  const sync = () => {
    paint();
    const actionLabel = Number(settings.fields.amount.value) === 0 ? "Generate baseline" : defaultAction;
    if (action.textContent !== actionLabel) action.textContent = actionLabel;
    const snapshot = settings.getSet();
    if (!snapshot) lastSet = null;
    if (snapshot && snapshot !== lastSet) {
      const locks = Object.keys(snapshot.locks ?? {}).filter(key => snapshot.locks[key]);
      const info = [snapshot.sound?.replaceAll("-", " "), snapshot.direction?.replace("-", " "), snapshot.controls.amount + "% intensity",
        locks.length ? "Locked " + locks.join(", ") : "",
        snapshot.passage && snapshot.passage.start + "–" + snapshot.passage.end + " s",
        settings.legacyRecipe && "Earlier recipe"];
      context.textContent = info.filter(Boolean).join(" · ");
      lastSet = snapshot;
    }
    const live = variationControls?.read();
    const changed = snapshot && ((synthSelect && synthSelect.value !== displayedSynth()) ||
      Object.entries(settings.fields).some(([key, field]) =>
      field.type === "checkbox" ? field.checked !== (snapshot.controls[key] ?? true)
        : field.value !== String(snapshot.controls[key])) ||
      (live && (live.direction !== snapshot.direction || live.sound !== (snapshot.sound ?? "mixed") ||
        Object.keys(live.locks).some(key => live.locks[key] !== snapshot.locks[key]))) ||
      (setPassage && (find('#analysis-passage [aria-invalid="true"]') ||
        JSON.stringify(settings.getPassage()) !== JSON.stringify(snapshot.passage ?? null))));
    notice.hidden = !changed;
    restore.disabled = find("[data-open], [data-open-variation]").disabled || settings.awaitingSource;
  };
  const editor = find(".workflow-grid");
  for (const type of ["input", "change", "click"]) editor.addEventListener(type, sync);
  new MutationObserver(sync).observe(knob.control, { attributes: true, attributeFilter: ["aria-valuenow"] });
  find("#preset-list").addEventListener("results-rendered", sync);
  new MutationObserver(sync).observe(find("[data-open], [data-open-variation]"), { attributes: true, attributeFilter: ["disabled"] });
  sync();
}

export function mountWorkspace(options) {
  mountSource();
  mountKnob(options.knob);
  const panel = find("[data-pro-batch]");
  if (panel) {
    find(".pm-actions").append(panel);
    const exports = node("div", "pm-exports");
    exports.append(panel.querySelector("[data-count]"), panel.querySelector("[data-export]"), find("#download-pack"));
    find(".presets-panel > .section-head").append(exports);
  }
  const analysis = find("#analysis-shell");
  if (analysis) find(".presets-panel").after(analysis);
  const jump = node("a", "pm-jump", "View results ↓");
  jump.href = "#presets-panel";
  find(".section-actions").prepend(jump);
  // A fixed phone action needs feedback even when the editor is off screen.
  const feedback = node("span", "pm-mobile-status");
  feedback.setAttribute("aria-hidden", "true");
  find(".section-actions").prepend(feedback);
  const status = find("#status");
  new MutationObserver(() => {
    feedback.textContent = status.textContent;
  }).observe(status, { childList: true, characterData: true, subtree: true });
  trackSettings(options);
}

// Compare the native numeric fields themselves, including modulation slots.
// Serum's change labels are descriptive strings rather than object paths.
function serumChanges(source, variant) {
  const changes = [];
  for (const [module, part] of Object.entries(variant.data)) {
    const plainParams = part?.plainParams;
    if (!plainParams || typeof plainParams !== "object") continue;
    for (const [key, value] of Object.entries(plainParams)) {
      const before = source.data[module]?.plainParams?.[key];
      if (Number.isFinite(before) && Number.isFinite(value) && before !== value) {
        changes.push([module + " " + key.replace(/^kParam/, ""), before, value]);
      }
    }
  }
  return changes;
}

function sourceChanges(source, item, readPigments) {
  if (source.format === "serum2") return item.nativeChanges ?? serumChanges(source, item);
  const read = source.presetText ? (preset, key) => readPigments(preset.presetText, key)
    : (preset, key) => preset.data.settings[key];
  return [...new Set(item.changedParameters)].map(key => [
    source.targets?.get(key)?.label ?? key.replaceAll("_", " "), read(source, key), read(item, key),
  ]).filter(([, before, after]) => Number.isFinite(before) && Number.isFinite(after) && before !== after);
}

// Keep native values available in the inspector. Use the same Vital
// envelope and cutoff units as the synth for the comparison rows.
function compactReading(format, [key, after, before]) {
  const formatValue = n => {
    if (format === "vital") {
      if (/^filter [12] cutoff$/.test(key)) return (n - 60).toFixed(2) + " st";
      if (/^env [1-6] (attack|decay|release)$/.test(key)) return Math.round(n ** 4 * 1000) + " ms";
      if (/ (dry wet|mix)$/.test(key)) return (n * 100).toFixed(1) + "%";
    }
    if (format === "serum2" && /^(Env0|amp) (Attack|Decay|Release)$/i.test(key)) return Math.round(n * 1000) + " ms";
    if (format === "pigments" && /^(Filter1 Cutoff|Env1 )/.test(key)) return (n * 100).toFixed(1) + "%";
    return null;
  };
  const formatted = formatValue(after);
  if (!formatted || formatted === formatValue(before)) return reading(key, after, before);
  return reading(key, formatted, formatValue(before));
}

function reading(label, value, original) {
  const cell = node("div", "pm-reading");
  cell.append(node("span", "", label));
  if (original !== undefined) {
    const display = n => typeof n === "number" ? String(Number(n.toFixed(4))) : n;
    const same = display(original) === display(value);
    cell.append(node("samp", "", same ? original : display(original)), " → ");
    value = same ? value : display(value);
  }
  cell.append(node("b", "", value));
  return cell;
}

// Display changes from the target model without rewriting the native recipe,
// generated names or the indices used by saved shortlists.
function comparison(config, locks) {
  const { synth, items, display, parameters } = config;
  const active = Object.keys(locks).filter(key => !locks[key]);
  const names = { oscillators: "Oscillator", filters: "Filter", envelopes: "Envelope", effects: "Effects" };
  const labels = new Map(), values = new Map(), details = new Map(), distinct = new Map();
  for (const item of items) {
    const model = display(item);
    const all = parameters(item);
    const rows = all.filter(([key]) => {
      if (/^filter/i.test(key)) return !locks.filters;
      if (/^(amp|env)/i.test(key)) return !locks.envelopes;
      if (/^(reverb|stereo)/i.test(key)) return !locks.effects;
      return false;
    });
    function add(label, value, unit = "%") {
      if (!Number.isFinite(value)) return;
      rows.push([label, unit === "%" ? (value * 100).toFixed(2) + unit : value.toFixed(3) + unit]);
    }
    const m = model.parameterMap;
    if (model.synth === "surge-xt") {
      const p = model.parameters;
      if (!locks.oscillators) {
        add("Osc 1 shape", p.a_osc1_param0.value, "");
        add("Noise level", p.a_level_noise.value);
        if (p.a_osc1_param6.value > 1) add("Detune", p.a_osc1_param5.value);
      }
      if (!locks.effects) {
        add("Reverb width", p.fx1_p8.value, " dB");
        add("Reverb motion", p.fx1_p5.value);
      }
      if (!locks.filters) add("Resonance", p.a_filter1_resonance.value);
    } else if (m) {
      const pigments = synth.extension === ".pgtx";
      if (!locks.oscillators) {
        add("Osc 1 level", m.osc_1_level);
        add("Osc 2 level", m.osc_2_level);
        if (synth.extension === ".vital") {
          add("Wave frame", m.osc_1_wave_frame, "");
          add("Osc 2 frame", m._secondFrame, "");
        }
        if (model.nativeRecipe && pigments) {
          // A locked filter still allows Pigments Darker to attenuate
          // oscillator noise and FM. Mirror the native mapper's damping.
          const scale = 1 - .64 * (model.pigmentsDarkness ?? 0);
          add("Noise gain", Math.min(.12, m.noise_level * .35) * scale);
          add("FM gain", Math.min(.12, m.distortion_mix * .13) * scale);
        }
        if (model.nativeRecipe && synth.extension === ".SerumPreset") {
          const noise = m.noise_level * (1 - (model.softening ?? 0));
          add("Noise gain", noise > .04 ? noise * .28 : 0);
        }
        for (const i of [1, 2]) {
          if (Math.round(m["osc_" + i + "_unison_voices"]) > 1) {
            add("Osc " + i + " width", m["osc_" + i + "_stereo_spread"]);
          }
        }
      }
      if (model.focusDepth && !locks.filters && model.nativeRecipe) {
        const movement = Math.min(1, Math.max(0, (m.chorus_feedback - .08) / .4));
        if (pigments) add("Filter LFO rate", .14 + movement * .32);
        else add("Filter LFO", .08 + 2.2 * movement ** 2, " Hz");
      }
      if (model.focusDepth && !locks.effects && model.vitalRecipe) add("Chorus motion", m.chorus_mod_depth);
      if (!locks.filters) {
        const damping = pigments ? 1 - .64 * (model.pigmentsDarkness ?? 0) : 1;
        add("Resonance", pigments ? Math.min(.6, Math.max(.02, m.filter_1_resonance * damping)) : m.filter_1_resonance);
      }
      if (!locks.effects) {
        add("Delay mix", Math.min(m.delay_dry_wet, pigments ? .22 : .45));
        if (!rows.some(([key]) => key === "Reverb Mix")) {
          add("Reverb mix", Math.min(m.reverb_dry_wet, pigments ? (model.familyKey === "bass" ? .12 : .34) : .45));
        }
      }
    }
    values.set(item, rows);
    details.set(item, [...all, ...rows.filter(row => !all.includes(row))]);
    for (const [label, value] of rows) {
      if (!distinct.has(label)) distinct.set(label, new Set());
      distinct.get(label).add(value);
    }
  }
  const moving = label => distinct.get(label)?.size > 1;
  for (const item of items) {
    const model = display(item);
    const rows = values.get(item);
    const role = model.roleLabel;
    const supports = pattern => rows.some(([key]) => moving(key) && pattern.test(key));
    let label = role;
    if (model.tuned && model.focusDepth) label = role;
    else if (active.length === 1) label = names[active[0]] + " variations";
    else if ((/Darker|Brighter/.test(role) && !supports(/cutoff|shape|frame|noise gain|FM gain/i)) ||
      (/Wider|Tighter/.test(role) && !supports(/width|detune/i)) ||
      (/Motion|Steadier/.test(role) && locks.filters && !supports(/motion|LFO/i)) ||
      (role === "Textured" && locks.oscillators)) label = "Variation";
    labels.set(item, { ...model, roleLabel: label, summary: active.length === 4 ? model.summary : "Varying " + active.join(", ") + "." });
  }
  function compact(item) {
    const role = labels.get(item).roleLabel;
    const relevant = /Ambient/.test(role) ? /release|reverb|attack/i
      : /Darker|Brighter/.test(role) ? /cutoff|shape|frame|noise gain|FM gain/i
      : /Wider|Tighter/.test(role) ? /width|detune/i
        : /Motion|Steadier/.test(role) ? /motion|LFO/i : null;
    const rows = values.get(item).filter(([key]) => moving(key));
    if (relevant) rows.sort(([a], [b]) => Number(relevant.test(b)) - Number(relevant.test(a)));
    return rows.slice(0, 3);
  }
  return { ...config, display: item => labels.get(item), parameters: item => details.get(item), compact };
}

function renderCard(item, index, config) {
  const { source, synth, download, report, parameters, focus, batch, studio } = config;
  const card = node("article", "preset-card");
  const title = node("div", "pm-title");
  const model = config.display?.(item) ?? item;
  const role = config.single ? "Baseline" : model.role?.label ?? model.roleLabel;
  title.append(node("span", "pm-role", String(index + 1).padStart(2, "0") + "  /  " + role),
    node("h3", "pm-name", model.name));
  const values = node("div", "param-list");
  const details = node("details", "pm-details");
  const changes = source ? sourceChanges(source, item, config.readPigmentsParameter) : [];
  if (source?.format === "surge-xt" && item.eq) {
    changes.unshift(["New EQ " + item.eq.slot + " high gain (dB)", 0, item.eq.gain],
      ["New EQ " + item.eq.slot + " mid gain (dB)", 0, item.eq.gain * .42]);
    if (item.eq.gain > 0) changes.push(["EQ output trim (dB)", 0, -item.eq.gain * .85]);
  }
  // Show familiar controls first, with the full native diff in the inspector.
  const priority = key => {
    const rank = [/cutoff|filter.*freq/i, /env.*attack/i, /reverb dry wet/i, /env.*release/i, /modulation|depth/i]
      .findIndex(pattern => pattern.test(key));
    return rank < 0 ? 5 : rank;
  };
  changes.sort(([a], [b]) => priority(a) - priority(b));
  const rows = source ? changes.map(([key, before, after]) => [key, after, before]) : parameters(item);
  const summary = node("summary", "", source ? changes.length + (changes.length === 1 ? " change" : " changes") : "Details");
  summary.setAttribute("aria-label", summary.textContent + " for " + model.name);
  details.append(summary, node("p", "", source ? focus(item) : model.summary));
  if (source) {
    if (changes.length) details.append(node("h4", "", "Original → variation · native values"));
    else values.append(node("span", "", "Unchanged source settings"));
  } else {
    details.append(node("h4", "", synth.name + " · " + item.family));
  }
  const full = node("div", "pm-full");
  const compact = config.compact?.(item) ?? rows.slice(0, batch ? 3 : 4);
  if (!compact.length && !source) values.append(node("span", "", "No difference in these readings"));
  for (const row of compact) values.append(source ? compactReading(source.format, row) : reading(...row));
  for (const row of rows) full.append(reading(...row));
  details.append(full);
  const actions = node("div", "preset-actions");
  const save = button("Download " + synth.extension, () => download(item), "download-button");
  save.setAttribute("aria-label", "Download " + model.name + " " + synth.extension);
  actions.append(save);
  card.append(title, values, details, actions);
  // Diagnostics attach to the expanded inspector, keeping quick actions separate.
  report(details, item);
  if (batch) {
    batch.addSelection(card, item);
    card.prepend(actions.querySelector(".pro-shortlist-choice"));
  }
  studio?.attach(card, item, index, model.name, rows);
  return card;
}

function mountBrowser(list, items, cards, source, display) {
  const groups = items.map(item => source ? item.groupLabel : (display?.(item) ?? item).roleLabel);
  const controls = node("div", "pm-browser");
  const group = node("select", "pm-group");
  group.setAttribute("aria-label", "Variation group");
  for (const name of new Set(groups)) {
    group.add(new Option(name + " · " + groups.filter(value => value === name).length, name));
  }
  group.add(new Option("All variations · " + items.length, ""));
  const count = node("span", "pm-count");
  count.setAttribute("role", "status");
  const boxes = cards.map(card => card.querySelector("[data-shortlist]"));
  let only = false;
  function filter() {
    const selected = boxes.filter(box => box.checked).length;
    if (!selected) only = false;
    stars.disabled = !selected;
    stars.setAttribute("aria-pressed", String(only));
    group.disabled = only;
    cards.forEach((card, i) => {
      card.hidden = only ? !boxes[i].checked : Boolean(group.value && group.value !== groups[i]);
    });
    count.textContent = cards.filter(card => !card.hidden).length + " shown";
  }
  const stars = button("★ Shortlist", () => { only = !only; filter(); });
  const switchView = button("Grid view", () => {
    const compact = list.classList.toggle("pm-list");
    switchView.textContent = compact ? "Grid view" : "List view";
  });
  group.addEventListener("change", filter);
  boxes.forEach(box => box.addEventListener("change", () => {
    const filtered = only;
    filter();
    if (filtered && !box.checked) (only ? boxes.find(other => other.checked) : group).focus();
  }));
  list.classList.add("pm-list");
  controls.append(group, stars, count, switchView);
  list.before(controls);
  filter();
}

export function renderResults(config) {
  const { items, batch, synth, source } = config;
  batch?.sync();
  const panel = find("#presets-panel");
  const list = find("#preset-list");
  panel.querySelector(".pm-browser")?.remove();
  panel.hidden = !items.length;
  panel.classList.toggle("has-results", !!items.length);
  const single = items.length === 1;
  panel.classList.toggle("is-single", single);
  panel.classList.toggle("is-pack", !!batch && !single);
  list.classList.remove("pm-list");
  if (batch) config = { ...config, studio: batch.studio };
  if (single) config = { ...config, single, batch: null };
  else if (!source && batch && items.length) {
    const locks = batch.getSet()?.locks;
    if (locks && (batch.getSet().sound || Object.values(locks).some(Boolean))) config = comparison(config, locks);
  }
  list.replaceChildren();
  if (items.length) {
    panel.querySelector(".section-head h2").textContent = (single ? "Baseline · " : items.length + " variations · ") + synth.name;
    const cards = items.map((item, index) => renderCard(item, index, config));
    list.append(...cards);
    if (batch && !single) mountBrowser(list, items, cards, source, config.display);
  }
  list.dispatchEvent(new Event("results-rendered"));
}
