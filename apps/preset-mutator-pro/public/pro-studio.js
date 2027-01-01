import { send } from "/preset-upgrade.js";
import { addPresetToZip, ensureJsZip, sanitizeFileName, synthTargetDetails } from "./engine/common.js";
import { SOUND_DIRECTIONS } from "./engine/sound-direction.js";

// Only an explicit Favorite writes a native preset. History and comparison
// stay in this tab. The library stores no recipe, source file or license.
function library(access, run) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("preset-mutator-pro-studio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("favorites", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Storage blocked"));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("favorites", access);
        tx.onabort = () => reject(tx.error);
        const result = run(tx.objectStore("favorites"));
        tx.oncomplete = () => resolve(result?.result);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

function node(tag, text, cls) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}

function button(text, click) {
  const element = node("button", text, "pm-button");
  element.type = "button";
  element.onclick = click;
  return element;
}

function download(blob, name) {
  const link = node("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

const modeLabel = { scratch: "Scratch", audio: "Audio", mutate: "Preset" };
const describe = settings => [
  synthTargetDetails(settings.synth).name, modeLabel[settings.mode],
  SOUND_DIRECTIONS[settings.sound ?? "mixed"].label, settings.direction.replace("-", " "),
  settings.controls.amount + "%",
].join(" · ");

export function mountStudio({ panel, mode, canUse, snapshot, buildNative, restoreFile }) {
  const history = [];
  let cursor = -1;
  let recalling = false;
  let blocked = true;
  let tab = "Favorites";
  let collection = "";
  let favorites = [];
  let pendingRead = 0;
  const compare = [];
  const selected = new Set();
  const saved = new Map();
  const launch = button("Mutation Studio", () => open("Favorites"));
  launch.classList.add("pm-launch");
  launch.setAttribute("aria-haspopup", "dialog");
  panel.querySelector(".actions").append(launch);

  const strip = node("div", "", "pm-inline pm-history");
  const undo = button("Undo batch", () => recall(cursor - 1));
  const redo = button("Redo", () => recall(cursor + 1));
  const timeline = button("History", () => open("History"));
  const libraryButton = button("Favorites", () => open("Favorites"));
  const compareButton = button("Compare", () => open("Compare"));
  const feedback = node("span");
  feedback.setAttribute("role", "status");
  strip.append(undo, redo, timeline, compareButton, libraryButton, feedback);
  document.querySelector("#presets-panel .section-head").after(strip);

  const box = node("dialog", "", "pm-dialog pm-studio");
  box.setAttribute("aria-label", "Mutation Studio");
  const header = node("div", "", "pm-inline");
  const close = button("Close", () => box.close());
  close.classList.add("pm-close");
  header.append(node("h2", "Mutation Studio"), close);
  const tabs = node("div", "", "pm-inline");
  for (const name of ["Favorites", "History", "Compare"]) tabs.append(button(name, () => open(name)));
  const message = node("p");
  message.setAttribute("role", "status");
  const content = node("div", "", "pm-studio-content");
  box.append(header, tabs, message, content);
  box.addEventListener("close", () => { if (!box.open) box.remove(); });

  function announce(text) {
    (box.open ? message : feedback).textContent = text;
  }

  function sync(disabled, opening) {
    blocked = disabled;
    launch.disabled = blocked;
    if (!canUse() && box.open) box.close();
    const file = snapshot();
    if (!file) {
      feedback.textContent = "";
      // A new source invalidates the recipes in this tab.
      history.length = 0;
      cursor = -1;
    } else if (cursor >= 0 && !recalling && !opening) {
      // Include shortlist edits and a synth change after generation.
      history[cursor] = file;
    }
    undo.disabled = blocked || cursor < 1;
    redo.disabled = blocked || cursor + 1 >= history.length;
    timeline.disabled = blocked;
    libraryButton.disabled = blocked;
    timeline.textContent = "History · " + history.length;
    compareButton.disabled = blocked;
    compareButton.textContent = "Compare · " + compare.length + "/2";
    for (const control of document.querySelectorAll(".pm-card-tools button")) {
      if (!control.dataset.busy) control.disabled = blocked;
    }
  }

  function capture() {
    if (recalling) return;
    const file = snapshot();
    if (mode !== "scratch" && !file.settings.example && !file.sources.length) return;
    history.splice(cursor + 1);
    history.push(file);
    if (history.length > 20) history.shift();
    cursor = history.length - 1;
    feedback.textContent = "";
  }

  function recall(index) {
    if (blocked || !canUse() || !history[index] || index === cursor) return;
    recalling = true;
    try {
      restoreFile(history[index]);
      cursor = index;
      box.close();
      announce("Restored batch " + (index + 1) + " with its shortlist.");
    } catch (error) { announce(error.message || "Could not restore this batch."); }
    finally { recalling = false; sync(false); }
  }

  function historyView() {
    content.append(node("p", "Up to 20 batches for this source in this tab. Generating after Undo replaces later batches. Save batch settings to keep a recipe."));
    for (let i = history.length - 1; i >= 0; i--) {
      const { settings } = history[i];
      const row = node("div", "", "pm-library-row");
      const restore = button(i === cursor ? "Displayed" : "Restore", () => recall(i));
      restore.disabled = i === cursor;
      row.append(node("strong", (i + 1) + " · " + describe(settings)),
        node("span", settings.selected.length + " starred · Seed " + settings.seed), restore);
      content.append(row);
    }
    if (!history.length) content.append(node("p", "Generate or open a batch to begin."));
  }

  function markComparison() {
    compareButton.textContent = "Compare · " + compare.length + "/2";
    for (const control of document.querySelectorAll("[data-pin]")) {
      const index = compare.findIndex(entry => entry.key === control.dataset.pin);
      control.textContent = index < 0 ? "Compare" : index ? "B ✓" : "A ✓";
      control.setAttribute("aria-pressed", String(index >= 0));
    }
  }

  function pin(entry) {
    const index = compare.findIndex(item => item.key === entry.key);
    if (index >= 0) compare.splice(index, 1);
    else {
      if (compare.length === 2) compare.shift();
      compare.push(entry);
    }
    markComparison();
    if (compare.length === 2) open("Compare");
    else announce(compare.length ? "A pinned. Choose Compare on another result or favorite." : "Comparison cleared.");
  }

  function pinButton(entry) {
    const control = button("Compare", () => pin(entry));
    control.dataset.pin = entry.key;
    control.title = "Compare readings side by side";
    return control;
  }

  function comparisonView() {
    content.append(node("p", "Pin two results or favorites to compare their parameter readings. A third replaces the oldest. Values and units can differ between synths."));
    const table = node("div", "", "pm-compare-table");
    const keys = new Set(compare.flatMap(item => item.rows.map(([key]) => key)));
    for (const [index, item] of compare.entries()) {
      const cell = node("div", "", "pm-compare-cell");
      const remove = button("Unpin " + (index ? "B" : "A"), () => { pin(item); render(); });
      cell.append(node("strong", (index ? "B · " : "A · ") + item.name), node("p", item.context), remove);
      table.append(cell);
    }
    for (const key of keys) {
      const row = node("div", "", "pm-compare-reading");
      row.append(node("strong", key));
      for (const item of compare) {
        const value = item.rows.find(entry => entry[0] === key)?.[1];
        row.append(node("span", value === undefined ? "—" : String(value)));
      }
      table.append(row);
    }
    content.append(table);
  }

  function render() {
    content.replaceChildren();
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.textContent === tab));
    if (tab === "History") historyView();
    if (tab === "Compare") comparisonView();
    if (tab === "Favorites") favoriteView();
    markComparison();
  }

  async function open(next) {
    if (blocked || !canUse()) return;
    tab = next;
    message.textContent = "";
    if (!box.open) { document.body.append(box); box.showModal(); }
    render();
    if (next !== "Favorites") return;
    const id = ++pendingRead;
    try {
      const rows = await library("readonly", store => store.getAll());
      if (id !== pendingRead || !canUse()) return;
      favorites = rows.sort((a, b) => b.time - a.time);
      for (const key of selected) if (!favorites.some(item => item.id === key && (!collection || "/" + item.collection === collection))) selected.delete(key);
      if (tab === "Favorites") render();
    } catch { announce("Browser storage unavailable. Download your presets individually."); }
  }

  function mutate(control, getFile) {
    if (blocked || !canUse()) return;
    const status = box.open ? message : feedback;
    send("preset", async () => {
      const { blob, fileName } = await getFile();
      const reference = new File([blob], fileName, { type: blob.type });
      return { source: reference, reference, entryIndex: 0, refining: true,
        controls: { amount: 50, preservePitch: true, brightness: 0, motion: 0, attack: 0, width: 0, dirt: 0 } };
    }, status, control, () => {});
  }

  async function saveFavorite(control, entry, getFile) {
    if (blocked || !canUse()) return;
    control.disabled = true;
    control.dataset.busy = "true";
    control.textContent = "Saving…";
    try {
      const { blob, fileName } = await getFile();
      const bytes = await blob.arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const id = Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
      const record = { ...entry, key: id, id, blob, fileName: sanitizeFileName(fileName), time: Date.now(), collection: "" };
      if (!canUse()) throw new Error();
      // An existing favorite keeps its collection and insertion date.
      await library("readwrite", store => {
        const check = store.getKey(id);
        check.onsuccess = () => { if (!check.result) store.add(record); };
      });
      saved.set(entry.key, id);
      control.textContent = "Saved ♥";
      announce("Favorite saved in this browser. Open Mutation Studio to organize or export it.");
    } catch (error) {
      control.textContent = "Favorite";
      announce(error.name === "QuotaExceededError" ? "Storage full. Export and remove some favorites." :
        "Favorite could not be saved. Check browser storage or download the preset.");
    } finally { delete control.dataset.busy; control.disabled = blocked; }
  }

  function attach(card, item, index, name, rows) {
    const file = snapshot();
    if (!file) return;
    const { synth, seed, sound } = file.settings;
    const entry = {
      key: [mode, synth, seed, sound, index, file.sources[0]?.sha256].join("/"), name, rows,
      context: describe(file.settings) + " · #" + (index + 1) + " · Seed " + seed,
    };
    const getFile = () => buildNative(item, synth);
    const tools = node("div", "", "pm-inline pm-card-tools");
    const favorite = button(saved.has(entry.key) ? "Saved ♥" : "Favorite", () => saveFavorite(favorite, entry, getFile));
    favorite.dataset.favorite = entry.key;
    favorite.title = "Save a native preset on this device, including any embedded assets";
    const refine = button("Mutate", () => mutate(refine, getFile));
    refine.title = "Start a new Preset tab with this exact native result";
    tools.append(favorite, pinButton(entry), refine);
    for (const control of tools.children) control.disabled = blocked;
    card.append(tools);
  }

  async function updateFavorite(item, remove) {
    if (blocked || !canUse()) return;
    const name = remove ? null : prompt("Collection name (leave empty for Unfiled)", item.collection);
    if (remove ? !confirm("Remove this local favorite? Downloaded copies will stay on disk.") : name === null) return;
    const collectionName = name?.trim().slice(0, 60);
    try {
      await library("readwrite", store => {
        if (remove) return store.delete(item.id);
        const request = store.get(item.id);
        request.onsuccess = () => {
          if (request.result) store.put({ ...request.result, collection: collectionName });
        };
      });
      if (remove) {
        for (const [key, id] of saved) if (id === item.id) saved.delete(key);
        for (const control of document.querySelectorAll("[data-favorite]")) {
          if (!saved.has(control.dataset.favorite)) control.textContent = "Favorite";
        }
      }
      collection = "";
      selected.clear();
      await open("Favorites");
    } catch { announce("Could not update your local favorites."); }
  }

  async function exportZip(items, control) {
    if (blocked || !canUse() || !items.length) return;
    control.disabled = true;
    try {
      const Zip = await ensureJsZip();
      const zip = new Zip();
      for (const item of items) addPresetToZip(zip, item.fileName, item.blob);
      download(await zip.generateAsync({ type: "blob" }), "preset-mutator-favorites.zip");
      announce("Exported " + items.length + " favorites.");
    } catch { announce("Could not create ZIP. Try a smaller selection."); }
    finally { control.disabled = false; }
  }

  function favoriteView() {
    content.append(node("p", "Favorite saves the native file, including embedded assets, in this browser across modes. Stars only shortlist a batch. Export a backup before clearing site data."));
    if (!favorites.length) {
      content.append(node("p", "Choose Favorite on a result to keep your first sound."));
      return;
    }
    const toolbar = node("div", "", "pm-inline");
    const filter = node("select");
    filter.setAttribute("aria-label", "Collection");
    filter.add(new Option("All collections", ""));
    for (const name of new Set(favorites.map(item => item.collection))) filter.add(new Option(name || "Unfiled", "/" + name));
    filter.value = collection;
    if (filter.selectedIndex < 0) filter.value = collection = "";
    filter.onchange = () => { collection = filter.value; selected.clear(); render(); };
    const visible = favorites.filter(item => !collection || "/" + item.collection === collection);
    const save = button("", () => exportZip(selected.size ? visible.filter(item => selected.has(item.id)) : visible, save));
    const refresh = () => { save.textContent = "Export " + (selected.size || visible.length) + " to ZIP"; };
    refresh();
    toolbar.append(filter, save);
    content.append(toolbar);
    for (const item of visible) {
      const row = node("div", "", "pm-library-row");
      const label = node("label");
      const check = node("input");
      check.type = "checkbox";
      check.checked = selected.has(item.id);
      check.onchange = () => {
        if (check.checked) selected.add(item.id);
        else selected.delete(item.id);
        refresh();
      };
      label.append(check, node("strong", item.name));
      const actions = node("div", "", "pm-inline");
      const refine = button("Mutate", () => mutate(refine, () => item));
      actions.append(button("Download", () => download(item.blob, item.fileName)),
        refine, pinButton(item), button("Move", () => updateFavorite(item, false)),
        button("Remove", () => updateFavorite(item, true)));
      row.append(label, node("span", [item.collection || "Unfiled", item.context].join(" · ")), actions);
      content.append(row);
    }
  }

  document.querySelector("#preset-list").addEventListener("results-rendered", markComparison);
  return { capture, sync, attach };
}
