import { SOUND_DIRECTIONS } from "./engine/sound-direction.js";
import { COMPONENTS, normalizeVariationOptions } from "./engine/variation-controls.js";

export function mountProVariationControls() {
  const host = document.querySelector("[data-pro-variation-controls]");
  if (!host) return { read: () => normalizeVariationOptions() };
  const storageKey = "preset-mutator-pro-variation-controls-v1";
  let options;
  try { options = normalizeVariationOptions(JSON.parse(localStorage.getItem(storageKey)) || {}); }
  catch { options = normalizeVariationOptions(); }
  host.innerHTML = `
    <div class="pm-sound">
      <label for="sound-direction">Sound direction</label>
      <select id="sound-direction" aria-describedby="sound-hint"></select>
      <small id="sound-hint" aria-live="polite"></small>
    </div>
    <fieldset class="variation-directions">
      <legend>Variation range</legend>
      <div class="variation-direction-options">
        <label title="Subtle variations that retain the source architecture and use a narrower variation range."><input type="radio" name="variation-direction" value="stay-close"><span>Stay close</span></label>
        <label title="Balanced variation across layers, tone, motion, and space."><input type="radio" name="variation-direction" value="explore"><span>Explore</span></label>
        <label title="Rebalance sound layers and reshape envelopes with a wider variation range."><input type="radio" name="variation-direction" value="reimagine"><span>Reimagine</span></label>
      </div>
    </fieldset>
    <fieldset class="component-locks">
      <legend>Component locks</legend>
      <div class="component-lock-options">
        ${COMPONENTS.map((key) => `<label title="${key[0].toUpperCase() + key.slice(1)}: preserve the loaded preset component, or hold the current intent/audio baseline in generated modes."><input type="checkbox" data-component-lock="${key}"><i class="fa-solid fa-lock" aria-hidden="true"></i><span>${key[0].toUpperCase() + key.slice(1)}</span></label>`).join("")}
      </div>
    </fieldset>`;
  const sound = host.querySelector("#sound-direction");
  for (const [value, { label }] of Object.entries(SOUND_DIRECTIONS)) sound.add(new Option(label, value));
  let check;
  function refresh() {
    const current = read();
    const unavailable = check?.(current) ?? new Set();
    for (const option of sound.options) {
      const blocked = unavailable.has(option.value);
      option.disabled = blocked;
      option.textContent = SOUND_DIRECTIONS[option.value].label + (blocked ? " (unavailable)" : "");
    }
    const blocked = unavailable.has(current.sound);
    const message = blocked
      ? "This direction needs an active control with room to change. Unlock a component, change the range or choose another direction."
      : SOUND_DIRECTIONS[current.sound].hint;
    const names = [...unavailable].map(key => SOUND_DIRECTIONS[key].label);
    host.querySelector("#sound-hint").textContent = message + (names.length ? " Unavailable here: " + names.join(", ") + "." : "");
    return !blocked;
  }
  const directionInputs = [...host.querySelectorAll('[name="variation-direction"]')];
  const lockInputs = [...host.querySelectorAll("[data-component-lock]")];
  const write = (value) => {
    const normalized = normalizeVariationOptions(value);
    sound.value = normalized.sound;
    for (const input of directionInputs) input.checked = input.value === normalized.direction;
    for (const input of lockInputs) input.checked = normalized.locks[input.dataset.componentLock];
    refresh();
  };
  const read = () => normalizeVariationOptions({
    sound: sound.value,
    direction: directionInputs.find((input) => input.checked)?.value,
    locks: Object.fromEntries(lockInputs.map((input) => [input.dataset.componentLock, input.checked])),
  });
  host.addEventListener("change", () => {
    options = read();
    refresh();
    try { localStorage.setItem(storageKey, JSON.stringify(options)); } catch {}
  });
  write(options);
  return { read, write, refresh, setAvailability(fn) { check = fn; refresh(); } };
}
