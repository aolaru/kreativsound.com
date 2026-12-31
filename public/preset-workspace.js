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
  let lastSet;
  const sync = () => {
    paint();
    const snapshot = settings.getSet();
    if (!snapshot) lastSet = null;
    if (snapshot && snapshot !== lastSet) {
      const locks = Object.keys(snapshot.locks ?? {}).filter(key => snapshot.locks[key]);
      const info = [snapshot.direction?.replace("-", " "), snapshot.controls.amount + "% intensity",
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
      (live && (live.direction !== snapshot.direction ||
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

function renderCard(item, index, config) {
  const { source, synth, download, report, parameters, focus, batch } = config;
  const card = node("article", "preset-card");
  const title = node("div", "pm-title");
  const model = config.display?.(item) ?? item;
  const role = model.role?.label ?? model.roleLabel;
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
  for (const [i, row] of rows.entries()) {
    if (i < (batch ? 3 : 4)) {
      values.append(source ? compactReading(source.format, row) : reading(...row));
    }
    full.append(reading(...row));
  }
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
  panel.classList.toggle("is-pack", !!batch);
  list.replaceChildren();
  if (items.length) {
    panel.querySelector(".section-head h2").textContent = items.length + " variations · " + synth.name;
    const cards = items.map((item, index) => renderCard(item, index, config));
    list.append(...cards);
    if (batch) mountBrowser(list, items, cards, source, config.display);
  }
  list.dispatchEvent(new Event("results-rendered"));
}
