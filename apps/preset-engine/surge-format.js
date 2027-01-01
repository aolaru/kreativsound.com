// Surge XT's FXP contains a big-endian VST chunk header followed by Surge's
// little-endian sub3 header, XML, six optional wavetable blocks and host data.
const CHUNK_OFFSET = 60;
const XML_OFFSET = 92;
export const MAX_SURGE_FILE_BYTES = 16 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();
const tagAt = (bytes, offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));

function readXml(xml) {
  // Surge saves literal patch data. External entities and doctypes have no use here.
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Surge XT patch XML cannot contain a document type.");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const patch = document.documentElement;
  const meta = patch.querySelector(":scope > meta");
  const parameters = patch.querySelector(":scope > parameters");
  if (patch.tagName !== "patch" || !meta || !parameters || !/^\d+$/.test(patch.getAttribute("revision") ?? "")) {
    throw new Error("Could not read the Surge XT patch XML.");
  }
  return { document, meta, parameters, revision: Number(patch.getAttribute("revision")) };
}

function readWavetables(bytes, view, offset, end) {
  return Array.from({ length: 6 }, (_, index) => {
    const size = view.getUint32(68 + index * 4, true);
    if (!size) return null;
    if (size < 12 || offset + size > end) throw new Error("The Surge XT wavetable block is incomplete.");
    const samples = view.getUint32(offset + 4, true);
    const frames = view.getUint16(offset + 8, true);
    const flags = view.getUint16(offset + 10, true);
    const sampleBytes = flags & 4 ? 2 : 4;
    if (!samples || samples > 4096 || (samples & (samples - 1)) || !frames ||
        frames + (flags & 1 ? 3 : 0) > 512 || size !== 12 + samples * frames * sampleBytes) {
      throw new Error("This Surge XT patch contains an unsupported wavetable block.");
    }
    offset += size;
    return { frames, sample: Boolean(flags & 1) };
  });
}

// Slot numbers below refer to the Surge XT 1.3.4 parameter layout. Other FX
// types, algorithms and slot settings are kept as supplied by the source.
const effectControls = {
  1: [[10, "Delay mix", "space", 0, 1, .10]],
  2: [[9, "Reverb mix", "space", 0, 1, .10]],
  5: [[4, "Distortion drive", "dirt", -24, 24, 4]],
  9: [[1, "Chorus rate", "motion", -7, 9, 1], [2, "Chorus depth", "motion", 0, 1, .12], [6, "Chorus mix", "space", 0, 1, .10]],
  11: [[9, "Reverb 2 mix", "space", 0, 1, .10]],
};

function mutationTargets(parameters, wavetables, revision, filterMotion) {
  const elements = new Map();
  for (const element of parameters.children) {
    if (elements.has(element.tagName)) throw new Error("The Surge XT patch has duplicate parameters.");
    elements.set(element.tagName, element);
  }
  const numeric = (key) => {
    const value = elements.get(key)?.getAttribute("value");
    return value?.trim() ? Number(value) : NaN;
  };
  const enabled = key => elements.has(key) && elements.get(key).getAttribute("deactivated") !== "1";
  const targets = new Map();
  function add(key, label, zone, component, low, high, maxStep) {
    const element = elements.get(key);
    const value = numeric(key);
    if (element?.getAttribute("type") !== "2" || !enabled(key) ||
        !Number.isFinite(value) || value < low || value > high) return;
    targets.set(key, { value, label, zone, component, low, high, maxStep });
  }
  const activeScenes = numeric("scenemode") === 0 ? [numeric("scene_active") === 1 ? "b" : "a"] : ["a", "b"];
  for (const scene of activeScenes) {
    const prefix = "Scene " + scene.toUpperCase() + " ";
    const addScene = (key, label, ...args) => add(scene + "_" + key, prefix + label, ...args);
    for (let filter = 1; filter <= 2; filter++) {
      const key = "filter" + filter;
      const type = numeric(scene + "_" + key + "_type");
      if (!(type > 0) || !enabled(scene + "_" + key + "_type")) continue;
      const offset = filter === 2 && numeric(scene + "_f2_cf_is_offset") === 1;
      if (!offset) {
        const zone = [1, 2].includes(type) ? "tone" : "detail";
        addScene(key + "_cutoff", "filter " + filter + " cutoff", zone, "filters", -60, 70, 9);
      }
      addScene(key + "_resonance", "filter " + filter + " resonance", "detail", "filters", 0, 1, .10);
    }
    for (const phase of ["attack", "decay", "release"]) {
      // Decay shapes motion when the envelope actually moves toward sustain.
      const zone = phase === "attack" ? "attack" : phase === "decay" && numeric(scene + "_env1_sustain") < .98 ? "motion" : "detail";
      addScene("env1_" + phase, "amp " + phase, zone, "envelopes", -8, 5, 1.15);
    }
    addScene("env1_sustain", "amp sustain", "detail", "envelopes", 0, 1, .09);
    // Only speed up a free-running LFO dedicated to a live low-pass.
    // Shared pitch destinations and tempo-synced routes must stay untouched.
    const lfo = scene + "_lfo0_rate";
    const routes = filterMotion ? [...parameters.querySelectorAll('modrouting[source="17"]')]
      .filter(route => route.parentElement.tagName.startsWith(scene + "_") &&
        route.getAttribute("muted") !== "1" && Number(route.getAttribute("depth"))) : [];
    if (revision === 24 && routes.length && routes.every(route => targets.get(route.parentElement.tagName)?.zone === "tone") &&
        elements.get(lfo)?.getAttribute("temposync") !== "1" && numeric(scene + "_lfo0_magnitude") > 0) {
      add(lfo, prefix + "filter LFO rate", "motion", "filters", -5, 3, 1.65);
      if (targets.has(lfo)) targets.get(lfo).filterLfo = true;
    }
    addScene("width", "width", "space", "effects", -1, 1, .18);
    // In revision 24, pan2 is the signed width of the stereo scene.
    // Avoid reinterpreting a legacy second pan or altering mono routing.
    if (revision === 24 && numeric(scene + "_fb_config") === 7) {
      addScene("pan2", "stereo width", "space", "effects", -1, 1, .42);
    }
    // Envelope 2 is a motion source on many wavetable patches. Only
    // change its timing if it actually sweeps an audible oscillator.
    const sweeps = [1, 2, 3].some(osc => {
      if (numeric(scene + "_mute_o" + osc) === 1 || numeric(scene + "_osc" + osc + "_type") !== 2) return false;
      const routes = elements.get(scene + "_osc" + osc + "_param0")?.querySelectorAll('modrouting[source="16"]');
      return Array.from(routes ?? []).some(route => {
        const depth = Number(route.getAttribute("depth"));
        return route.getAttribute("muted") !== "1" && Number.isFinite(depth) && depth !== 0;
      });
    });
    if (revision === 24 && sweeps && numeric(scene + "_env2_sustain") < 1) {
      addScene("env2_decay", "wavetable envelope decay", "motion", "envelopes", -8, 5, 2);
      // Give a fast table scan a perceptible rising edge. Do not change
      // the amplitude envelope, modulation routes or tempo-synced attacks.
      const key = scene + "_env2_attack";
      if (elements.get(key)?.getAttribute("temposync") !== "1") {
        addScene("env2_attack", "wavetable envelope attack", "motion", "envelopes", -8, -4, 3.5);
      }
    }

    if (numeric(scene + "_ws_type") > 0 && enabled(scene + "_ws_type")) {
      addScene("ws_drive", "waveshaper drive", "dirt", "effects", -24, 24, 4);
    }
    for (let osc = 1; osc <= 3; osc++) {
      const wt = wavetables[(scene === "b" ? 3 : 0) + osc - 1];
      if (!wt || wt.sample || numeric(scene + "_osc" + osc + "_type") !== 2 ||
          numeric(scene + "_mute_o" + osc) === 1) continue;
      if (wt.frames > 1) {
        addScene("osc" + osc + "_param0", "oscillator " + osc + " wavetable position", "detail", "oscillators", 0, 1, .06);
      }
      addScene("osc" + osc + "_param2", "oscillator " + osc + " saturation drive", "dirt", "oscillators", 0, 1, .15);
    }
  }

  if (revision === 24 && numeric("fx_bypass") === 0) {
    const disabled = numeric("fx_disable") || 0;
    for (let slot = 1; slot <= 16; slot++) {
      if (disabled & (1 << (slot - 1))) continue;
      // Reuse a live high band on a global EQ, including our own exports.
      const fx = "fx" + slot + "_";
      if ([7, 8, 15, 16].includes(slot) && numeric(fx + "type") === 6 &&
          numeric(fx + "p7") >= 12 && numeric(fx + "p10") > 0) {
        add(fx + "p6", "EQ high gain (FX " + slot + ")", "tone", "effects", -24, 24, 10);
      }
      const type = numeric(fx + "type");
      const effect = effectControls[type] ?? [];
      // Only widen wet effects, leaving already exaggerated side gains alone.
      const width = { 1: 11, 2: 10, 9: 7, 11: 8 }[type];
      if (width && numeric(fx + "p" + (type === 11 ? 9 : width - 1)) > 0) {
        const key = fx + "p" + width;
        add(key, "Stereo width (FX " + slot + ")", "space", "effects", -24, 9, 7);
        if (targets.has(key)) targets.get(key).widthDb = true;
      }
      for (const [index, label, zone, low, high, maxStep] of effect) {
        const key = "fx" + slot + "_p" + index;
        if (elements.get(key)?.getAttribute("temposync") === "1") continue;
        add(key, label + " (FX " + slot + ")", zone, "effects", low, high, maxStep);
      }
    }
  }
  // Global inserts in signal order are 7, 8, 15, 16. Never overwrite
  // existing slot data or enable a disabled effect.
  const eqSlot = revision === 24 && numeric("fx_bypass") === 0 &&
    [16, 15, 8, 7].find(slot => !(numeric("fx_disable") & (1 << (slot - 1))) &&
      ![...elements.keys()].some(key => key.startsWith("fx" + slot + "_")));
  return { targets, eqSlot };
}

export function parseSurgePatch(input, fileName, { filterMotion = false } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > MAX_SURGE_FILE_BYTES) throw new Error("Choose a Surge XT patch of 16 MB or less.");
  if (bytes.length < XML_OFFSET || tagAt(bytes, 0) !== "CcnK" || tagAt(bytes, 8) !== "FPCh" ||
      tagAt(bytes, 16) !== "cjs3" || tagAt(bytes, CHUNK_OFFSET) !== "sub3") {
    throw new Error("Choose a native Surge XT .fxp patch saved from the synth.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const vstSize = view.getUint32(4);
  if (vstSize && vstSize !== bytes.length - 8) throw new Error("The Surge XT file size does not match its header.");
  const end = CHUNK_OFFSET + view.getUint32(56);
  const xmlEnd = XML_OFFSET + view.getUint32(64, true);
  if (end > bytes.length || xmlEnd > end) throw new Error("The Surge XT patch is incomplete.");
  const wavetables = readWavetables(bytes, view, xmlEnd, end);
  let xml;
  try {
    xml = decoder.decode(bytes.subarray(XML_OFFSET, xmlEnd)).replace(/\0+$/, "");
  } catch {
    throw new Error("The Surge XT patch contains unreadable XML text.");
  }
  const { meta, parameters, revision } = readXml(xml);
  const { targets, eqSlot } = mutationTargets(parameters, wavetables, revision, filterMotion);
  return {
    bytes, xml, xmlEnd, format: "surge-xt", fileName, targets, eqSlot,
    data: { settings: Object.fromEntries([...targets].map(([key, target]) => [key, target.value])) },
    summary: {
      name: meta.getAttribute("name") || fileName.replace(/\.fxp$/i, ""),
      author: meta.getAttribute("author") || "Unknown",
      sampleName: wavetables.some(table => table?.sample) ? "Embedded" : "None",
      wavetableCount: wavetables.filter(Boolean).length,
      modulationCount: parameters.getElementsByTagName("modrouting").length,
      macroCount: 8,
      scalarKeys: [...targets.keys()],
    },
  };
}

export function generateSurgeVariants({ source, roles, strategy, seed, rngFor, nameFile, directedValue, direction, scale = 1, locks = {}, settingsVersion = 7 }) {
  const baseName = source.summary.name.replace(/\s+\/\s+(Closest|Darker|Brighter|More Motion|Steadier|Cleaner|Dirtier|Wider)( \d+)?$/i, "");
  const centerOnly = direction === "stay-close";
  const updated = settingsVersion >= 6;
  const refined = settingsVersion >= 7;
  const used = new Set();
  function generate(role, index, retry = 0, alternative = false) {
    const group = role.groupKey ?? role.key;
    const goal = { darker: "tone", brighter: "tone", "more-motion": "motion", steadier: "motion",
      cleaner: "dirt", dirtier: "dirt", wider: "space" }[group];
    const keySeed = `surge-xt:${source.variationSourceKey ?? source.fileName}:${role.key}:${seed}`;
    const rng = rngFor(retry ? keySeed + ":" + retry : keySeed);
    const settings = { ...source.data.settings };
    const changedParameters = [];
    const amount = Math.max(0, Math.min(1, strategy.amount));
    let reached = !goal && !role.goals;
    const tilt = group === "darker" ? -1 : group === "brighter" ? 1 : strategy.tone ?? 0;
    const canColor = updated && amount && tilt && !locks.effects && !locks.filters && source.eqSlot &&
      ![...source.targets.values()].some(t => t.zone === "tone");
    for (const [key, target] of source.targets) {
      if (key.endsWith("_env2_attack") && (!refined || goal !== "motion" || locks.oscillators || locks.filters)) continue;
      if (target.filterLfo && !(role.tuned && group === "more-motion")) continue;
      if (target.widthDb && (!refined || group !== "wider")) continue;
      if (!updated && (key.endsWith("_pan2") || key.endsWith("_env2_decay") ||
          (target.zone === "tone" && target.component === "effects"))) continue;
      if (updated && target.zone === "tone" && locks.filters) continue;
      if (updated && key.endsWith("_width")) continue;
      if (updated && key.endsWith("_env2_decay") && (locks.oscillators || locks.filters)) continue;
      // Preserve oscillator colour under a deliberate EQ tilt.
      if (canColor && goal === "tone" && (target.component === "oscillators" ||
          (target.component === "envelopes" && !strategy[target.zone]))) continue;
      if (locks[target.component]) continue;
      if (centerOnly && (target.component === "oscillators" || (target.component === "envelopes" && !key.endsWith("_sustain")))) continue;
      const bias = Math.max(-1, Math.min(1, strategy[target.zone] ?? 0));
      // Surge has wide native ranges. Scale the gesture before limiting it
      // so variants don't all hit the same cap on controls such as cutoff.
      const sensitivity = key.endsWith("_env2_attack") ? 3 :
        Math.min(1, target.maxStep / ((target.high - target.low) * .28));
      const pan = updated && key.endsWith("_pan2");
      // A shorter scan envelope traverses more of the table during a note.
      const scan = refined && key.endsWith("_env2_decay") && goal === "motion";
      const reverse = (pan && target.value < 0) || scan;
      const zone = role.goals?.sustain && key.endsWith("_env1_sustain") ? "sustain" : role.goals?.release && key.endsWith("_env1_release") ? "release" : target.zone;
      const aimed = role.goals ? Boolean(role.goals[zone]) : goal === target.zone;
      const weight = !refined ? 1 : group === "closest" ? .4 :
        aimed ? (zone === "tone" ? 1.25 : 1.9) : .6;
      const bounds = pan ? { ...target, low: 0 } :
        scan ? { ...target, low: -target.high, high: -target.low } : target;
      const raw = (reverse ? -1 : 1) * directedValue(reverse ? -target.value : target.value,
        zone === target.zone ? bounds : { ...bounds, zone }, role, { ...strategy, [target.zone]: bias, amount }, rng, scale * sensitivity * weight);
      if (raw === target.value) continue;
      const limit = target.maxStep * amount * Math.min(scale, 1.35);
      const next = Math.fround(Math.max(target.value - limit, Math.min(target.value + limit, raw)));
      if (Math.fround(target.value) !== next) {
        settings[key] = next;
        changedParameters.push(key);
        if (aimed) reached = true;
      }
    }
    let eq;
    if (canColor) {
      const strength = Math.min(1, amount * scale * (role.multiplier ?? 1));
      const gain = Math.fround(tilt * strength * (tilt < 0 ? 14 : 8) * (.84 + .3 * rng()));
      eq = { slot: source.eqSlot, gain };
      if (goal === "tone") reached = true;
    }
    if (updated && amount) {
      const signature = JSON.stringify([settings, eq]);
      if (used.has(signature) || (!eq && !changedParameters.length)) {
        // A sparse patch may have a single parameter already at its limit.
        // Retry with reproducible jitter, then try an honestly labelled alternative.
        if (retry < 6) return generate(role, index, retry + 1, alternative);
        if (!alternative && (goal || role.goals)) {
          const label = "Variation " + (index + 1);
          const fallback = generate({ ...role, goals: undefined, groupKey: "other", label, nameSuffix: label,
            groupLabel: "Other variations" }, index, 0, true);
          return { ...fallback, directionUnavailable: true };
        }
        throw new Error("Too few distinct changes are possible. Unlock another component or try another direction.");
      }
      used.add(signature);
    }
    const directionUnavailable = updated && !reached && amount > 0;
    if (updated && (!amount || directionUnavailable)) {
      const label = (amount ? "Variation " : "Original ") + (index + 1);
      role = { ...role, nameSuffix: label, label, groupLabel: amount ? "Other variations" : "Original" };
    }
    const name = `${baseName} / ${role.nameSuffix}`;
    return {
      role, groupKey: role.groupKey ?? role.key, groupLabel: role.groupLabel ?? role.label,
      name, changedParameters, data: { settings }, source, eq, directionUnavailable,
      downloadName: nameFile(`${Array.from(baseName).slice(0, 54).join("")} - ${role.nameSuffix}`) + ".fxp",
    };
  }
  return roles.map((role, index) => generate(role, index));
}

export function writeSurgeVariant({ source, name, changedParameters, data, eq }) {
  const { document, meta, parameters } = readXml(source.xml);
  meta.setAttribute("name", name);
  const changes = new Set(changedParameters);
  for (const parameter of parameters.children) {
    if (changes.has(parameter.tagName)) parameter.setAttribute("value", data.settings[parameter.tagName]);
  }
  if (eq) {
    // Surge's parametric EQ defaults to bypassed bands. Use two broad
    // overlapping cuts/boosts, with output trim for positive gains.
    const add = (suffix, type, value) => {
      const node = document.createElement("fx" + eq.slot + "_" + suffix);
      node.setAttribute("type", type);
      node.setAttribute("value", value);
      if (suffix === "p3" || suffix === "p6") node.setAttribute("deactivated", "0");
      parameters.append(node);
    };
    add("type", 0, 6);
    [0, -20, 2, eq.gain * .42, 19, 2, eq.gain, 44, 3, -Math.max(0, eq.gain) * .85, 1]
      .forEach((value, i) => add("p" + i, 2, value));
  }
  const xml = encoder.encode(new XMLSerializer().serializeToString(document));
  const tail = source.bytes.subarray(source.xmlEnd);
  const bytes = new Uint8Array(XML_OFFSET + xml.length + tail.length);
  bytes.set(source.bytes.subarray(0, XML_OFFSET));
  bytes.set(xml, XML_OFFSET);
  bytes.set(tail, XML_OFFSET + xml.length);
  const view = new DataView(bytes.buffer);
  const delta = xml.length + XML_OFFSET - source.xmlEnd;
  if (view.getUint32(4)) view.setUint32(4, view.getUint32(4) + delta);
  view.setUint32(56, view.getUint32(56) + delta);
  view.setUint32(64, xml.length, true);
  writeProgramName(bytes, name);
  return bytes;
}

function writeProgramName(bytes, name) {
  // Fill the VST name field without splitting a UTF-8 code point.
  const vstName = bytes.subarray(28, 56);
  vstName.fill(0);
  encoder.encodeInto(name, vstName.subarray(0, 27));
}

// Scratch writes fresh sub3 programs. Wavetables are indexed by scene and
// oscillator in the same order used by the native Preset reader.
export function writeSurgeProgram({ name, family, summary, parameters, wavetable }) {
  // The Surge XT 1.3.4 loader expects tempoOnSave for revision 23 and newer.
  const document = new DOMParser().parseFromString(
    '<patch revision="24"><meta/><parameters/><tempoOnSave v="120"/></patch>', "application/xml");
  const meta = document.querySelector("meta");
  meta.setAttribute("name", name);
  meta.setAttribute("author", "Kreativ Sound");
  meta.setAttribute("category", "Preset Mutator/" + family);
  meta.setAttribute("comment", summary);
  const container = document.querySelector("parameters");
  for (const [key, { value, type, attributes = {}, modulation }] of Object.entries(parameters)) {
    const element = document.createElement(key);
    element.setAttribute("type", type);
    element.setAttribute("value", value);
    for (const [attribute, setting] of Object.entries(attributes)) element.setAttribute(attribute, setting);
    if (modulation) {
      const route = document.createElement("modrouting");
      route.setAttribute("source", modulation.source);
      route.setAttribute("depth", modulation.depth);
      element.append(route);
    }
    container.append(element);
  }
  const xml = encoder.encode(new XMLSerializer().serializeToString(document));
  const bytes = new Uint8Array(XML_OFFSET + xml.length + (wavetable?.length ?? 0));
  const header = new DataView(bytes.buffer);
  for (const [offset, tag] of [[0, "CcnK"], [8, "FPCh"], [16, "cjs3"], [CHUNK_OFFSET, "sub3"]]) {
    bytes.set(encoder.encode(tag), offset);
  }
  header.setUint32(4, bytes.length - 8);
  for (const offset of [12, 20, 24]) header.setUint32(offset, 1);
  header.setUint32(56, bytes.length - CHUNK_OFFSET);
  header.setUint32(64, xml.length, true);
  bytes.set(xml, XML_OFFSET);
  if (wavetable) {
    header.setUint32(68, wavetable.length, true);
    bytes.set(wavetable, XML_OFFSET + xml.length);
  }
  writeProgramName(bytes, name);
  return bytes;
}

export function createSurgeVariantBlob(variant) {
  return { fileName: variant.downloadName, blob: new Blob([writeSurgeVariant(variant)], { type: "application/octet-stream" }) };
}
