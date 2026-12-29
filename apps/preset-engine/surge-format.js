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

function mutationTargets(parameters, wavetables, revision) {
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
    addScene("width", "width", "space", "effects", -1, 1, .18);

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
      const effect = effectControls[numeric("fx" + slot + "_type")] ?? [];
      for (const [index, label, zone, low, high, maxStep] of effect) {
        const key = "fx" + slot + "_p" + index;
        if (elements.get(key)?.getAttribute("temposync") === "1") continue;
        add(key, label + " (FX " + slot + ")", zone, "effects", low, high, maxStep);
      }
    }
  }
  return targets;
}

export function parseSurgePatch(input, fileName) {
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
  const targets = mutationTargets(parameters, wavetables, revision);
  return {
    bytes, xml, xmlEnd, format: "surge-xt", fileName, targets,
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

export function generateSurgeVariants({ source, roles, strategy, seed, rngFor, nameFile, directedValue, direction, scale = 1, locks = {} }) {
  const baseName = source.summary.name.replace(/\s+\/\s+(Closest|Darker|Brighter|More Motion|Steadier|Cleaner|Dirtier|Wider)( \d+)?$/i, "");
  const centerOnly = direction === "stay-close";
  return roles.map(role => {
    const rng = rngFor(`surge-xt:${source.variationSourceKey ?? source.fileName}:${role.key}:${seed}`);
    const settings = { ...source.data.settings };
    const changedParameters = [];
    const amount = Math.max(0, Math.min(1, strategy.amount));
    for (const [key, target] of source.targets) {
      if (locks[target.component]) continue;
      if (centerOnly && (target.component === "oscillators" || (target.component === "envelopes" && !key.endsWith("_sustain")))) continue;
      const bias = Math.max(-1, Math.min(1, strategy[target.zone] ?? 0));
      // Surge has wide native ranges. Scale the gesture before limiting it
      // so variants don't all hit the same cap on controls such as cutoff.
      const sensitivity = Math.min(1, target.maxStep / ((target.high - target.low) * .28));
      const raw = directedValue(target.value, target, role, { ...strategy, [target.zone]: bias, amount }, rng, scale * sensitivity);
      if (raw === target.value) continue;
      const limit = target.maxStep * amount * Math.min(scale, 1.35);
      const next = Math.fround(Math.max(target.value - limit, Math.min(target.value + limit, raw)));
      if (Math.fround(target.value) !== next) {
        settings[key] = next;
        changedParameters.push(key);
      }
    }
    const name = `${baseName} / ${role.nameSuffix}`;
    return {
      role, groupKey: role.groupKey ?? role.key, groupLabel: role.groupLabel ?? role.label,
      name, changedParameters, data: { settings }, source,
      downloadName: nameFile(`${Array.from(baseName).slice(0, 54).join("")} - ${role.nameSuffix}`) + ".fxp",
    };
  });
}

export function writeSurgeVariant({ source, name, changedParameters, data }) {
  const { document, meta, parameters } = readXml(source.xml);
  meta.setAttribute("name", name);
  const changes = new Set(changedParameters);
  for (const parameter of parameters.children) {
    if (changes.has(parameter.tagName)) parameter.setAttribute("value", data.settings[parameter.tagName]);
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
