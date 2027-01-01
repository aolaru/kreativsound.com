import { readAnalysis } from "../../preset-engine/audio-analysis.js";
import { readRecipe, sameSource } from "../../preset-engine/recipe.js";
// Retargeting an older Serum/Pigments set must retain its original Vital map.
function recipeVersion(synth, mode, version) {
  if (synth === "vital" || synth === "surge-xt") return version >= 6 ? version : Math.min(version, 3);
  return Math.min(version, synth === "serum2" && mode === "mutate" ? 4 : 5);
}

const FORMAT = "kreativ-sound-mutator-settings";
const MAX_BYTES = 64 * 1024;
const SYNTHS = ["vital", "serum2", "pigments"];
const MODE_LABELS = { scratch: "Scratch", mutate: "Preset", audio: "Audio" };

export async function presetSourceIdentity(bytes, role) {
  try {
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
    const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
    return { role, sizeBytes: bytes.byteLength, sha256 };
  } catch {
    return null;
  }
}

function readVariation(text, mode, fields) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  const current = file?.settingsVersion === 8;
  if (file) readRecipe(file);
  if (file?.format !== FORMAT) throw new Error("Choose a Mutator Suite settings file.");
  if (file.version !== 1) throw new Error("This version of the Mutator Suite settings format is unsupported.");
  if (file.tool !== "preset-mutator") throw new Error("This settings file is for a different Mutator tool.");
  if (![1, 2, 3, 4, 5, 6, 7].includes(file.settingsVersion)) throw new Error("This version of Preset Mutator settings is unsupported.");
  const { settings, sources } = file;
  if (typeof settings?.mode !== "string" || !Object.hasOwn(MODE_LABELS, settings.mode)) {
    throw new Error("The file is missing a valid Preset Mutator mode.");
  }
  if (settings.mode !== mode) throw new Error(`Open this file in Preset Mutator’s ${MODE_LABELS[settings.mode]} mode.`);
  const { synth, seed, controls, example } = settings;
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
    (synth === "surge-xt" && [3, 6, 7].includes(file.settingsVersion));
  if (!supportsSynth || !(seed === null || (Number.isSafeInteger(seed) && seed >= 1 && seed <= 2 ** 32)) ||
      typeof example !== "boolean" || (example && mode !== "audio") || !controls || typeof controls !== "object") {
    throw new Error("This file contains invalid variation settings.");
  }
  const { passage } = settings;
  const usesPassage = mode === "audio" && (file.settingsVersion === 2 ||
    (file.settingsVersion >= 3 && Object.hasOwn(settings, "passage")));
  if ((file.settingsVersion >= 4 && mode !== "audio" && Object.hasOwn(settings, "passage")) ||
      (file.settingsVersion === 2 && mode === "scratch") || (usesPassage &&
      (!Number.isFinite(passage?.start) || !Number.isFinite(passage?.end) || passage.start < 0 || passage.end <= passage.start))) {
    throw new Error("This file contains an invalid audio passage.");
  }
  const verified = {};
  for (const [key, element] of Object.entries(fields)) {
    const value = controls[key];
    let valid;
    if (element.type === "checkbox") {
      if (file.settingsVersion < 3) continue;
      valid = typeof value === "boolean";
    } else if (element instanceof HTMLSelectElement) {
      valid = typeof value === "string" && Array.from(element.options).some(option => option.value === value);
    } else if (element.type === "text") {
      valid = typeof value === "string" && value.length <= element.maxLength;
    } else {
      const min = element.type === "hidden" ? 0 : Number(element.min);
      const max = element.type === "hidden" ? 100 : Number(element.max);
      valid = Number.isInteger(value) && value >= min && value <= max;
    }
    if (!valid) throw new Error("This file contains invalid variation controls.");
    verified[key] = value;
  }

  const presetName = settings.presetName;
  if (presetName !== undefined && (file.settingsVersion < 6 || mode !== "mutate" || synth !== "vital" ||
      typeof presetName !== "string" || !presetName.trim() || presetName.length > 128 || /[\x00-\x1f/\\]/.test(presetName))) {
    throw new Error("Invalid Vital preset name.");
  }
  const needsSource = mode !== "scratch" && !example;
  if (!Array.isArray(sources) || sources.length !== (needsSource ? 1 : 0)) {
    throw new Error("This file contains an invalid source reference.");
  }
  const source = sources[0];
  const expectedRole = mode === "mutate" ? "preset" : "audio";
  if (needsSource && (source?.role !== expectedRole || !Number.isSafeInteger(source.sizeBytes) || source.sizeBytes <= 0 ||
      typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(source.sha256))) {
    throw new Error("This file contains an invalid source reference.");
  }
  const analysis = settings.analysis === undefined ? undefined : readAnalysis(settings.analysis, passage);
  return { synth, seed, presetName, analysis, single: current && verified.amount === 0, controls: verified, example, source,
    // Version 8 generated sets also carry the current Vital map for retargeting.
    settingsVersion: current && mode !== "mutate" ? 7 : file.settingsVersion,
    passage: usesPassage ? { start: passage.start, end: passage.end } : null };
}

export function bindPresetVariation({ mode, fields, getSynth, getSet, getSource, hasExample, isBusy, prepare, apply, onPendingChange,
  getPassage, passageInvalid }) {
  const panel = document.querySelector("[data-preset-variation]");
  const save = panel.querySelector("[data-save-variation]");
  const open = panel.querySelector("[data-open-variation]");
  const input = panel.querySelector("[data-variation-file]");
  const cancel = panel.querySelector("[data-cancel-variation]");
  const status = panel.querySelector("[role=status]");
  const sourceInput = document.querySelector("#file-input");
  const choose = document.createElement("button");
  choose.type = "button";
  choose.className = "button secondary";
  choose.textContent = "Choose original source";
  choose.addEventListener("click", () => sourceInput.click());
  cancel.before(choose);
  let pending = null;
  let opening = false;
  const sourceLabel = mode === "mutate" ? "preset" : "audio file";

  function readControls() {
    return Object.fromEntries(Object.entries(fields).map(([key, element]) =>
      [key, element.type === "checkbox" ? element.checked : ["text", "select-one"].includes(element.type) ? element.value : Number(element.value)]));
  }

  function sync() {
    open.disabled = opening || isBusy();
    save.disabled = open.disabled || !!pending || !(mode === "scratch" || getSource() || hasExample?.()) ||
      Boolean(passageInvalid?.() && !getSet());
    choose.hidden = !pending;
    choose.disabled = open.disabled;
    cancel.hidden = !pending;
    cancel.disabled = open.disabled;
  }

  function saveVariation() {
    if (save.disabled) return;
    const set = getSet();
    const source = getSource();
    const passage = set ? set.passage : getPassage?.();
    const recipe = set?.settingsVersion ?? 7;
    const presetName = set?.variants?.[0]?.sourceName;
    const file = {
      format: FORMAT, version: 1, tool: "preset-mutator",
      settingsVersion: set?.analysis || source?.entryIndex || (set?.presets ?? set?.variants)?.length === 1 ? 8 : recipeVersion(getSynth(), mode, recipe),
      settings: {
        ...(presetName ? { presetName } : {}),
        mode, synth: getSynth(), seed: set?.seed ?? null, controls: set?.controls ?? readControls(),
        example: Boolean(hasExample?.()),
        ...(set?.analysis ? { analysis: set.analysis } : {}),
        ...(passage ? { passage } : {}),
      },
      sources: source ? [source] : [],
    };
    if (file.settingsVersion < 3 && mode === "mutate") {
      file.settings.controls = { ...file.settings.controls };
      delete file.settings.controls.preservePitch;
    }
    const blob = new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `preset-mutator-${mode}-${file.settings.synth}${set ? `-set-${set.seed}` : ""}.mutator.json`;
    try {
      link.click();
      status.textContent = "Variation settings download started.";
    } catch {
      status.textContent = "Could not download the variation settings.";
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  async function restore(variation) {
    await prepare?.(variation);
    pending = null;
    onPendingChange?.(false);
    apply(variation);
    status.textContent = variation.seed === null ? "Variation settings opened. Generate when ready." : "Saved variation reopened.";
  }

  async function openVariation(file) {
    if (!file || open.disabled) return;
    opening = true;
    sync();
    try {
      if (file.size > MAX_BYTES) throw new Error("Choose a settings file no larger than 64 KiB.");
      const variation = readVariation(await file.text(), mode, fields);
      if (isBusy()) throw new Error("Wait for the current operation to finish, then open the settings again.");
      if (variation.source && !globalThis.crypto?.subtle) {
        throw new Error("Source verification is unavailable here. Open Preset Mutator over HTTPS or localhost.");
      }
      if (getSet() && !window.confirm("Open this variation and replace the current result sets?")) {
        status.textContent = "Opening cancelled.";
        return;
      }
      if (variation.source && (!sameSource(getSource(), variation.source) ||
          (mode === "mutate" && getSynth() !== variation.synth))) {
        pending = variation;
        onPendingChange?.(true);
        status.textContent = `Choose the original ${sourceLabel} in this mode to reopen the variation.`;
        sync();
      } else {
        await restore(variation);
      }
    } catch (error) {
      status.textContent = error.message || "Could not open the variation.";
    } finally {
      opening = false;
      sync();
      if (pending) choose.focus();
    }
  }

  save.addEventListener("click", saveVariation);
  open.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.value = "";
    openVariation(file);
  });
  cancel.addEventListener("click", () => {
    pending = null;
    onPendingChange?.(false);
    status.textContent = "Opening cancelled.";
    sync();
    open.focus();
  });
  sync();
  return {
    readControls, sync, fields, getSet, getPassage, getSynth, getSource, hasExample,
    setControls(controls) {
      for (const [key, element] of Object.entries(fields)) {
        if (element.type === "checkbox") element.checked = controls[key] ?? true;
        else element.value = String(controls[key]);
      }
    },
    get pendingEntry() { return pending ? pending.source.entryIndex ?? 0 : undefined; },
    verifySource(source, synth) {
      if (!pending) return true;
      if (sameSource(source, pending.source, false) && (mode !== "mutate" || synth === pending.synth)) return true;
      status.textContent = `This ${sourceLabel} does not match the saved variation. Choose the original source or cancel opening.`;
      return false;
    },
    async sourceLoaded() {
      if (!pending) return;
      try {
        await restore(pending);
      } catch (error) {
        status.textContent = error.message || "Could not regenerate the saved variation.";
      }
    },
    get awaitingSource() { return !!pending; },
    get legacyRecipe() { return getSet()?.settingsVersion < recipeVersion(getSynth(), mode, 7); },
    get opening() { return opening; },
  };
}
