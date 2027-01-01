// The Arturia archive mixes length-prefixed UTF-8 fields with opaque binary
// data. Convert only the fields we own, never decode and re-encode the file.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
export function pigmentName(name, suffix = "") {
  let clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim() || "Variation";
  if (!suffix) {
    suffix = clean.match(/ \d{1,2}$/)?.[0] ?? "";
    clean = clean.slice(0, clean.length - suffix.length);
  }
  const bytes = new Uint8Array(64 - encoder.encode(suffix).length);
  const { read } = encoder.encodeInto(clean, bytes);
  return clean.slice(0, read).trimEnd() + suffix;
}
export const binaryName = value => String.fromCharCode(...encoder.encode(value));
export const displayName = value => decoder.decode(Uint8Array.from(value, c => c.charCodeAt(0)));

const limit = (x, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const sweep = "Modulations_F1 Cutoff_LFO 1_Amount";
const scalar = / (\d+) ((?:Engine[12]|Env1|Filter[12]|FilterMix|FX[1-9]?|LFO[123]|Utility)_[a-zA-Z0-9_]+|Voice_Send_Level|Macro[1-4]|MasterVolume|Modulations_[^_\x00]{1,60}_[^_\x00]{1,30}_Amount) (-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)(?= )/gi;

// Index once per source. Rebuild only the edited numeric spans, keeping
// untouched fields byte-identical even when the archive embeds audio.
export function pigmentFields(text) {
  const fields = new Map();
  // Exclude the free-form name and notes before the parameter table.
  const table = / \d{3,5} 0 0 0 (?=\d+ [a-zA-Z])/.exec(text);
  if (!table) throw new Error("Unrecognized Pigments parameter table.");
  const pattern = new RegExp(scalar);
  pattern.lastIndex = table.index + table[0].length - 1;
  for (const match of text.matchAll(pattern)) {
    const [, length, key, value] = match;
    if (Number(length) !== key.length || fields.has(key)) continue;
    const end = match.index + match[0].length;
    fields.set(key, { value: Number(value), start: end - value.length, end });
  }
  return fields;
}

export function writeFields(text, fields, edits) {
  let output = "", cursor = 0;
  const replacements = [];
  for (const [key, value] of Object.entries(edits)) {
    const field = fields.get(key);
    if (!field || !Number.isFinite(value)) throw new Error("Missing or invalid Pigments control: " + key);
    replacements.push({ ...field, value });
  }
  for (const { start, end, value } of replacements.sort((a, b) => a.start - b.start)) {
    output += text.slice(cursor, start) + Number(value.toFixed(8));
    cursor = end;
  }
  return output + text.slice(cursor);
}

export function shapePigments(text, preset, tuning, category, headerEnd) {
  // Only for the included 7.0 analog seed. Keep the serialized entry count
  // intact by repurposing the existing Env 2 route and centering old depths.
  const description = "Kreativ Sound " + category.type + " / " + category.subtype;
  const tags = /^ 3 SFX 0 0 13 0 6 Analog .*? 0 0 (\d+) /.exec(text.slice(headerEnd));
  if (!tags) throw new Error("Unexpected Pigments starting patch metadata.");
  const end = headerEnd + tags[0].length + Number(tags[1]);
  text = text.slice(0, headerEnd) +
    ` ${category.type.length} ${category.type} 0 0 1 0 6 Analog 0 0 ${description.length} ${description}` +
    text.slice(end).replace("Modulations_F1 Cutoff_Env 2_Amount", sweep);
  const fields = pigmentFields(text);
  const edits = {};
  for (const key of fields.keys()) if (key.startsWith("Modulations_")) edits[key] = .5;
  const m = preset.parameterMap;
  const reference = preset.variationReference?.parameterMap ?? m;
  const locks = preset.componentLocks ?? {};
  const osc = locks.oscillators ? reference : m;
  const filter = locks.filters ? reference : m;
  const env = locks.envelopes ? reference : m;
  const fx = locks.effects ? reference : m;
  const movement = limit((filter.chorus_feedback - .08) / .4);
  // Reduce the bright partials as well as closing the low-pass. A strong
  // sweep can otherwise reopen it during a sustained note.
  const damping = 1 - .64 * (preset.pigmentsDarkness ?? 0);
  const filterScale = locks.filters ? 1 : damping;
  const oscScale = locks.oscillators ? 1 : damping;
  const bass = preset.familyKey === "bass";
  for (const i of [1, 2]) {
    const prefix = "Engine" + i + "_VA3Osc_";
    const level = osc["osc_" + i + "_level"];
    const width = osc["osc_" + i + "_stereo_spread"];
    const voices = Math.round(limit(osc["osc_" + i + "_unison_voices"], 1, 8));
    edits["Engine" + i + "_Coarse"] = tuning;
    // Remove the seed's seven-semitone offset on the second engine.
    edits[prefix + "Osc1Range"] = .5;
    edits[prefix + "Osc2Range"] = .5;
    edits[prefix + "Osc1Volume"] = limit(level);
    edits[prefix + "Osc2Volume"] = limit(level * (bass ? .2 : .38));
    edits[prefix + "NoiseGain"] = limit((osc.noise_level ?? 0) * .35, 0, .12) * oscScale;
    edits[prefix + "FMGain"] = limit(osc.distortion_mix * .13, 0, .12) * oscScale;
    edits[prefix + "UnisonOn"] = Number(voices > 1);
    edits[prefix + "UnisonVoices"] = limit((voices - 1) / 7);
    edits[prefix + "Unison_Detune"] = limit(osc["osc_" + i + "_unison_detune"], 0, .25);
    edits[prefix + "Unison_Mix"] = voices > 1 ? .35 : 0;
    edits[prefix + "Unison_Stereo"] = limit(width);
  }
  Object.assign(edits, {
    Macro1: 0, Macro2: 0, Macro3: 0, Macro4: 0,
    "Modulations_F1 Cutoff_Macro 1_Amount": .62,
    "Modulations_Env1 Decay_Macro 2_Amount": .58,
    "Modulations_VA1 NoiseVolume_Macro 3_Amount": .56,
    "Modulations_FX2 Dry/Wet_Macro 4_Amount": .65,
    Filter2_Bypass: 1, FX_BusSend_Bypass: 1,
    Filter1_Cutoff: preset.pigmentsCutoff ?? limit(.53 + .44 * filter.filter_1_cutoff / 127, .04, .94),
    Filter1_Resonance: limit(filter.filter_1_resonance * filterScale, .02, .6),
    Filter1_MultiModeBiquad_Waveshaper_Drive: limit(filter.filter_1_drive / 10, 0, .32) * filterScale,
    Env1_Attack: limit(env.env_1_attack * .76, 0, .82), Env1_Decay: limit(env.env_1_decay * .8, .03, .92),
    Env1_Sustain: limit(env.env_1_sustain, .08, 1), Env1_Release: limit(env.env_1_release * .78, .03, .94),
    [sweep]: preset.sweep && !locks.filters ? .51 + .085 * movement + .17 * preset.sweep : filterScale === 1 ? .51 + .085 * movement : .5 + (.01 + .085 * movement) * filterScale,
    LFO1_RateType: 0, LFO1_RateUnSynced: .14 + movement * .32,
    FX1_Dry_Wet: limit(fx.delay_dry_wet, 0, .22),
    FX1_Delay_Feedback: limit(fx.delay_feedback, .04, .48),
    FX1_Delay_StereoWidth: limit(fx.chorus_mod_depth, .05, .95),
    FX2_Dry_Wet: limit(fx.reverb_dry_wet, 0, bass ? .12 : .34),
    FX2_Dattorro_Decay: limit(fx.reverb_decay_time, .08, .68),
    FX2_Dattorro_E_Size: limit(fx.reverb_size, .12, .9),
    MasterVolume: limit(.72 - .08 * osc.osc_1_level - .045 * osc.osc_2_level -
      .035 * filter.filter_1_resonance - .025 * fx.reverb_dry_wet, .45, .68),
  });
  return writeFields(text, fields, edits);
}

export function pigmentControls(fields, settingsVersion = 5) {
  const read = key => fields.get(key)?.value;
  const controls = [];
  const add = (key, component, zone, low, high, extra = {}) => {
    if (fields.has(key)) controls.push({ key, component, zone, low, high, value: read(key), ...extra });
  };
  for (const i of [1, 2]) {
    const engine = "Engine" + i + "_";
    const level = "FilterMix_Engine" + i + "Volume";
    if (read(engine + "Bypass") !== 0 || !read(level)) continue;
    add(level, "oscillators", "detail", .01, .8, { step: .22 });
    // Other engine types still expose the analog and harmonic fields.
    // Use their common mixer only until the specific engine is verified.
    if (read(engine + "ModuleType") !== 0) continue;
    const va = engine + "VA3Osc_";
    for (const j of [1, 2, 3]) {
      const key = va + "Osc" + j + "Volume";
      if (read(key) > 0) add(key, "oscillators", "detail", .001, 1, { step: Math.min(.5, read(key)) });
    }
    if (read(va + "UnisonOn") && read(va + "UnisonVoices") && read(va + "Unison_Mix")) {
      add(va + "Unison_Stereo", "oscillators", "space", 0, 1);
    }
    add(va + "FMGain", "oscillators", "dirt", 0, .25, { broad: true });
    add(va + "NoiseGain", "oscillators", "dirt", 0, .14, { broad: true });
  }
  if (read("Filter1_Bypass") === 0 && read("Filter1_Volume") !== 0) {
    add("Filter1_Cutoff", "filters", "tone", .04, .94);
    add("Filter1_Resonance", "filters", "detail", .02, .68);
    if (read("Filter1_ModuleType") === 0) add("Filter1_MultiModeBiquad_Waveshaper_Drive", "filters", "dirt", 0, .55);
    for (const key of fields.keys()) {
      if (!/^Modulations_F1 Cutoff_(?:LFO [123]|Env [23]|Func [123]|S&H|Comb [123])_Amount$/.test(key)) continue;
      const original = read(key);
      const depth = Math.abs(original - .5);
      if (!depth) continue;
      add(key, "filters", "motion", 0, .5, { original, value: depth, step: Math.min(.4, depth * 2),
        encode: x => .5 + Math.sign(original - .5) * x });
      const lfo = key.match(/_LFO (\d)_/);
      if (lfo && read("LFO" + lfo[1] + "_RateType") === 0 &&
          ![...fields.keys()].some(k => k !== key && k.endsWith(lfo[0] + "Amount") && read(k) !== .5)) {
        add("LFO" + lfo[1] + "_RateUnSynced", "filters", "motion", .08, .92);
      }
    }
  }
  for (const phase of ["Attack", "Decay", "Sustain", "Release"]) {
    if (phase === "Release" && read("Env1_ReleaseLink")) continue;
    add("Env1_" + phase, "envelopes", phase === "Attack" ? "attack" : "detail", phase === "Sustain" ? .08 : 0, 1,
      { broad: phase !== "Sustain", step: .6 });
  }
  // Avoid adding noise, FM or a sharper resonance while lowering cutoff.
  // Keep the original depth polarity and leave the rate and routing intact.
  if (settingsVersion >= 5) {
    for (const c of controls) {
      if (c.zone === "dirt" || c.key === "Filter1_Resonance" || c.key.startsWith("Modulations_F1 Cutoff_")) {
        c.darkerScale = c.zone === "motion" ? .2 : .35;
      }
    }
  }
  if (read("FX_Global_Bypass") !== 0) return controls;
  for (let i = 1; i <= 9; i++) {
    if (i >= 7 && !(read("Voice_Send_Level") > 0)) continue;
    const bus = "FX_Bus" + (i <= 3 ? "A" : i <= 6 ? "B" : "Send");
    const fx = "FX" + i + "_";
    const type = read(fx + "ModuleType");
    if (read(bus + "_Bypass") !== 0 || !read(bus + "_Volume") || read(fx + "Bypass") !== 0 ||
        !type || !(read(fx + "Dry_Wet") > 0)) continue;
    const delay = Math.abs(type - 8 / 23) < 1e-6;
    const reverb = Math.abs(type - 1 / 23) < 1e-6;
    add(fx + "Dry_Wet", "effects", delay || reverb ? "space" : "detail", .005, .65);
    if (delay) {
      add(fx + "Delay_Feedback", "effects", "detail", .04, .64);
      add(fx + "Delay_StereoWidth", "effects", "space", 0, 1);
    }
    if (reverb) {
      add(fx + "Dattorro_Decay", "effects", "space", .08, .85);
      add(fx + "Dattorro_E_Size", "effects", "space", .12, .9);
    }
  }
  return controls;
}
