import { COMPONENTS, VARIATION_DIRECTIONS } from "./engine/variation-controls.js";

// A displayed set can be retargeted. A v4/v5 set still holds the old Vital map.
function recipeVersion(synth, mode, version, passage) {
  if (version < 4) return version;
  if (synth === "vital" || synth === "surge-xt") return version >= 6 ? version : passage ? 3 : 2;
  return Math.min(version, synth === "serum2" && mode === "mutate" ? 4 : 5);
}

const FORMAT = "kreativ-sound-mutator-settings";
const MODES = { scratch: "Scratch", mutate: "Preset", audio: "Audio" };
const SYNTHS = ["vital", "serum2", "pigments"];

export async function batchSourceIdentity(bytes, role) {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { role, sizeBytes: bytes.byteLength, sha256: Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("") };
  } catch {
    return null;
  }
}

function sameSource(actual, expected) {
  return actual?.role === expected.role && actual.sizeBytes === expected.sizeBytes && actual.sha256 === expected.sha256;
}

function readBatch(text, mode, fields) {
  let file;
  try { file = JSON.parse(text); }
  catch { throw new Error("This file is not valid JSON."); }
  if (file?.format !== FORMAT || file.version !== 1 || file.tool !== "preset-mutator-pro" || ![1, 2, 3, 4, 5, 6, 7].includes(file.settingsVersion)) {
    throw new Error("Choose a supported Preset Mutator Pro settings file.");
  }
  const settings = file.settings;
  if (settings?.mode !== mode) throw new Error(Object.hasOwn(MODES, settings?.mode)
    ? `Open this batch in Preset Mutator Pro’s ${MODES[settings.mode]} mode.`
    : "The file has an invalid mode.");
  const { synth, seed, controls, direction, locks, selected, example } = settings;
  const passage = settings.passage;
  const usesPassage = file.settingsVersion === 3 || (file.settingsVersion >= 4 && Object.hasOwn(settings, "passage"));
  if (usesPassage && (mode !== "audio" || !Number.isFinite(passage?.start) ||
      !Number.isFinite(passage?.end) || passage.start < 0 || passage.end <= passage.start)) {
    throw new Error("This file contains an invalid audio passage.");
  }
  if (file.settingsVersion >= 6 && !["vital", "surge-xt"].includes(synth)) {
    throw new Error("This recipe requires Vital or Surge XT.");
  }
  if ([4, 5].includes(file.settingsVersion) && !["pigments", "serum2"].includes(synth)) {
    throw new Error("This recipe requires Serum 2 or Pigments.");
  }
  if (file.settingsVersion === 5 && synth === "serum2" && mode === "mutate") {
    throw new Error("Serum 2 settings version 5 requires Scratch or Audio mode.");
  }
  const supportsSynth = SYNTHS.includes(synth) ||
    (synth === "surge-xt" && file.settingsVersion >= 2);
  if (!supportsSynth || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      typeof example !== "boolean" || (example && mode !== "audio") ||
      !Object.hasOwn(VARIATION_DIRECTIONS, direction) || !locks ||
      COMPONENTS.some(key => typeof locks[key] !== "boolean") || COMPONENTS.every(key => locks[key]) ||
      !Array.isArray(selected) || selected.length > 32 || new Set(selected).size !== selected.length ||
      selected.some(index => !Number.isInteger(index) || index < 0 || index >= 32)) {
    throw new Error("This file contains invalid batch settings.");
  }
  const verified = {};
  for (const [key, element] of Object.entries(fields)) {
    const value = controls?.[key];
    if (element.type === "checkbox") {
      if (file.settingsVersion === 1) continue;
      if (typeof value !== "boolean") throw new Error("This file contains invalid pitch settings.");
      verified[key] = value;
      continue;
    }
    const valid = element.type === "select-one"
      ? typeof value === "string" && Array.from(element.options).some(option => option.value === value)
      : element.type === "text"
        ? typeof value === "string" && value.length <= element.maxLength
        : Number.isInteger(value) && value >= (element.min === "" || element.min === undefined ? 0 : Number(element.min))
          && value <= (element.max === "" || element.max === undefined ? 100 : Number(element.max));
    if (!valid) throw new Error("This file contains invalid batch controls.");
    verified[key] = value;
  }
  const presetName = settings.presetName;
  if (presetName !== undefined && (file.settingsVersion < 6 || mode !== "mutate" || synth !== "vital" ||
      typeof presetName !== "string" || !presetName.trim() || presetName.length > 128 || /[\x00-\x1f/\\]/.test(presetName))) {
    throw new Error("Invalid Vital preset name.");
  }
  const needsSource = mode !== "scratch" && !example;
  if (!Array.isArray(file.sources) || file.sources.length !== (needsSource ? 1 : 0)) {
    throw new Error("This file contains an invalid source reference.");
  }
  const source = file.sources[0];
  if (needsSource && (source?.role !== (mode === "mutate" ? "preset" : "audio") ||
      !Number.isSafeInteger(source.sizeBytes) || source.sizeBytes <= 0 ||
      typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(source.sha256))) {
    throw new Error("This file contains an invalid source reference.");
  }
  return { synth, seed, presetName, controls: verified, direction, locks: Object.fromEntries(COMPONENTS.map(key => [key, locks[key]])),
    selected, example, source, settingsVersion: file.settingsVersion,
    passage: usesPassage ? { start: passage.start, end: passage.end } : null };
}

export function mountProBatch({ mode, fields, sourceInput, getSource, canUse, isBusy, getResults, getSynth, hasExample,
  apply, exportSelected, onPendingChange, getPassage }) {
  const panel = document.querySelector("[data-pro-batch]");
  panel.innerHTML = `
    <div class="actions">
      <button type="button" class="button secondary" data-save>Save batch settings</button>
      <button type="button" class="button secondary" data-open>Open batch settings</button>
      <input type="file" accept=".json,application/json" hidden>
      <button type="button" class="button secondary" data-choose-source hidden>Choose original source</button>
      <button type="button" class="button secondary" data-cancel hidden>Cancel opening</button>
      <button type="button" class="button secondary" data-export>Export selected</button>
    </div>
    <p class="muted" data-count></p>
    <p class="status" role="status"></p>`;
  const save = panel.querySelector("[data-save]");
  const open = panel.querySelector("[data-open]");
  const cancel = panel.querySelector("[data-cancel]");
  const chooseSource = panel.querySelector("[data-choose-source]");
  const exportButton = panel.querySelector("[data-export]");
  const input = panel.querySelector("input");
  const count = panel.querySelector("[data-count]");
  const status = panel.querySelector("[role=status]");
  let batch = null;
  let settingsVersion = 2;
  let batchResults = getResults();
  let pending = null;
  let opening = false;
  let exporting = false;
  const selected = new Set();

  function sync() {
    if (getResults() !== batchResults) {
      batchResults = getResults();
      batch = null;
      selected.clear();
    }
    const blocked = opening || exporting || isBusy() || !canUse();
    open.disabled = blocked;
    save.disabled = blocked || Boolean(pending) || !batch || (mode !== "scratch" && !batch.example && !getSource());
    exportButton.disabled = blocked || Boolean(pending) || !batch || !selected.size;
    cancel.hidden = !pending;
    cancel.disabled = blocked;
    chooseSource.hidden = !pending;
    chooseSource.disabled = blocked;
    count.hidden = !batch;
    count.textContent = batch ? `${selected.size} of ${batchResults.length} presets selected` : "";
    document.querySelectorAll("#preset-list [data-shortlist]").forEach(box => {
      box.disabled = blocked || Boolean(pending);
    });
  }

  function capture(seed, { direction, locks }, restored) {
    batchResults = getResults();
    selected.clear();
    // Older Pro clients must reject a passage instead of analyzing the full source.
    const passage = getPassage?.();
    settingsVersion = restored?.settingsVersion ?? 7;
    for (const index of restored?.selected || []) selected.add(index);
    const controls = restored?.controls ?? Object.fromEntries(Object.entries(fields).map(([key, element]) =>
      [key, element.type === "checkbox" ? element.checked : ["select-one", "text"].includes(element.type) ? element.value : Number(element.value)]));
    batch = { mode, synth: getSynth(), seed, controls, direction, locks: { ...locks }, example: Boolean(hasExample?.()) };
    if (batchResults[0]?.sourceName) batch.presetName = batchResults[0].sourceName;
    if (passage) batch.passage = passage;
    sync();
  }

  function addSelection(card, result) {
    const index = getResults().indexOf(result);
    if (index < 0) return;
    const label = document.createElement("label");
    label.className = "pro-shortlist-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.shortlist = "";
    checkbox.checked = selected.has(index);
    checkbox.disabled = opening || exporting || isBusy() || !canUse() || Boolean(pending);
    checkbox.setAttribute("aria-label", `Shortlist ${result.name}`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selected.add(index);
      else selected.delete(index);
      sync();
    });
    label.title = "Toggle shortlist";
    const star = document.createElement("span");
    star.setAttribute("aria-hidden", "true");
    label.append(checkbox, star);
    (card.querySelector(".preset-actions") || card).append(label);
  }

  function restore(settings) {
    pending = null;
    onPendingChange?.();
    for (const [key, element] of Object.entries(fields)) {
      if (element.type === "checkbox") element.checked = settings.controls[key] ?? true;
      else element.value = String(settings.controls[key]);
    }
    apply(settings);
    status.textContent = "Saved Pro batch reopened.";
  }

  save.addEventListener("click", () => {
    if (save.disabled) return;
    const source = getSource?.();
    if (mode !== "scratch" && !batch.example && !source) {
      status.textContent = "Could not verify the source for saving. Open Pro over HTTPS or localhost.";
      return;
    }
    const file = {
      format: FORMAT, version: 1, tool: "preset-mutator-pro",
      settingsVersion: recipeVersion(getSynth(), mode, settingsVersion, batch.passage),
      settings: { ...batch, synth: getSynth(), selected: [...selected].sort((a, b) => a - b) },
      sources: source ? [source] : [],
    };
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    link.href = url;
    link.download = `preset-mutator-pro-${mode}-${file.settings.synth}-${batch.seed}.mutator.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "Batch settings download started.";
  });

  open.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file || open.disabled) return;
    opening = true;
    sync();
    try {
      if (file.size > 64 * 1024) throw new Error("Choose a settings file no larger than 64 KiB.");
      const settings = readBatch(await file.text(), mode, fields);
      if (isBusy() || !canUse()) throw new Error("Wait for the current operation to finish and try again.");
      if (settings.source && !globalThis.crypto?.subtle) throw new Error("Open Pro over HTTPS or localhost to verify the source.");
      if (batch && !window.confirm("Replace the current batch and shortlist with the saved batch?")) {
        status.textContent = "Opening cancelled.";
        return;
      }
      if (settings.source && (!sameSource(getSource?.(), settings.source) || (mode === "mutate" && getSynth() !== settings.synth))) {
        pending = settings;
        onPendingChange?.();
        status.textContent = "Choose the original source file to reopen this batch.";
        sync();
      } else {
        restore(settings);
      }
    } catch (error) {
      status.textContent = error.message || "Could not reopen the batch.";
    } finally {
      opening = false;
      sync();
      if (pending) chooseSource.focus();
    }
  });

  cancel.addEventListener("click", () => {
    pending = null;
    status.textContent = "Opening cancelled.";
    onPendingChange?.();
    sync();
    open.focus();
  });
  chooseSource.addEventListener("click", () => sourceInput.click());
  exportButton.addEventListener("click", async () => {
    if (exportButton.disabled) return;
    exporting = true;
    sync();
    try { await exportSelected(getResults().filter((_, index) => selected.has(index))); }
    catch (error) { status.textContent = error.message || "Could not export the shortlist."; }
    finally { exporting = false; sync(); }
  });

  sync();
  return {
    sync, capture, addSelection, fields, getPassage, getSet: () => batch,
    confirmReplace() {
      return Boolean(pending) || !selected.size ||
        window.confirm("Replace this batch and clear your shortlist? Save batch settings first to keep your selections.");
    },
    get legacyRecipe() { return settingsVersion < recipeVersion(getSynth(), mode, 7); },
    get opening() { return opening; },
    get awaitingSource() { return Boolean(pending); },
    verifySource(source, synth) {
      if (!pending || (sameSource(source, pending.source) && (mode !== "mutate" || synth === pending.synth))) return true;
      status.textContent = "This source does not match the saved batch. Choose the original source or cancel opening.";
      return false;
    },
    sourceLoaded() {
      if (!pending || !canUse()) return;
      try { restore(pending); }
      catch (error) { status.textContent = error.message || "Could not reopen the batch."; }
      sync();
    },
  };
}
