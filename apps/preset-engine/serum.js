// Serum 2 stores blend in DetuneWid and signed stereo width in UnisonStereo.
// Source 6 is LFO 1. The second source entry is an auxiliary modulator.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const active = part => part && part.plainParams?.kParamEnable !== 0 && !part.plainParams?.kParamBypass;

export function shapeSerum(data, seed, preset) {
  const m = preset.parameterMap;
  const motion = clamp(((m.chorus_feedback ?? .2) - .08) / .4, 0, 1);
  const filter = data.VoiceFilter0.plainParams;
  // Serum tracks the played key with a switch. A fixed low-pass can
  // suppress the fundamental when oscillator A is at concert pitch or higher.
  const highRegister = data.Oscillator0.plainParams.kParamOctave >= 0;
  filter.kParamKeyTrack = Number(filter.kParamKeyTrack >= .5 ||
    (highRegister && preset.settingsVersion !== 4));
  for (const i of [0, 1]) {
    const osc = data["Oscillator" + i].plainParams;
    osc.kParamUnisonStereo = osc.kParamUnison > 1 ? osc.kParamDetuneWid : 0;
    delete osc.kParamDetuneWid;
  }
  data.LFO0.plainParams.kParamRate = .08 + 2.2 * motion ** 2;
  const route = (source, module, id, param, paramID, amount, bipolar = 0) => ({
    source: [source, 0], destModuleTypeString: module, destModuleID: id,
    destModuleParamName: param, destModuleParamID: paramID,
    plainParams: { kParamAmount: amount, kParamBipolar: bipolar },
  });
  data.ModSlot0 = route(6, "VoiceFilter", 0, "kParamFreq", 3, 2 + motion * 13 + (preset.sweep ?? 0) * 21, 1);
  data.ModSlot1 = route(25, "VoiceFilter", 0, "kParamFreq", 3, 13);
  data.ModSlot2 = route(26, "LFO", 0, "kParamRate", 0, 12);
  data.ModSlot4 = route(28, "VoiceFilter", 0, "kParamDrive", 5, 6);
  const rack = data.FXRack0.FX;
  rack.length = 0;
  for (const [type, wet] of [["FXDelay", m.delay_dry_wet], ["FXReverb", m.reverb_dry_wet]]) {
    const source = seed.FXRack0?.FX?.find(fx => fx[type]);
    if (!source || !Number.isFinite(wet)) continue;
    const fx = structuredClone(source);
    const params = fx[type].plainParams;
    fx[type].plainParams = { ...(typeof params === "object" ? params : {}), kParamWet: clamp(wet, 0, .45) };
    if (type === "FXReverb") data.ModSlot3 = route(27, type, rack.length, "kParamWet", 1, 16);
    rack.push(fx);
  }
  if (!data.ModSlot3.source) data.Macro2.name = "Macro 3";
}

// Conservative starting gain for generated patches only. Recalculate after
// restoring locked components so the estimate follows the exported voices.
export function balanceSerum(data) {
  const load = [0, 1, 3, 4].reduce((sum, i) => {
    const p = data["Oscillator" + i].plainParams;
    return sum + (p.kParamEnable ? p.kParamVolume ** 2 * (1 + .06 * ((p.kParamUnison ?? 1) - 1)) : 0);
  }, 0);
  const filter = data.VoiceFilter0.plainParams;
  const wet = data.FXRack0.FX.reduce((sum, fx) =>
    sum + (fx.FXDelay ?? fx.FXReverb).plainParams.kParamWet, 0);
  const gain = .31 / Math.sqrt(.48 + load + filter.kParamReso * .013 + filter.kParamDrive * .008 + wet * .18);
  data.Global0.plainParams.kParamMasterVolume = clamp(gain, .18, .35);
}

export function serumControls(data) {
  const result = [];
  function add(module, field, label, component, zone, low, high, extra = {}) {
    const part = data[module];
    if (!active(part)) return;
    result.push({ path: [module, "plainParams", field], value: part.plainParams?.[field],
      label, component, zone, low, high, ...extra });
  }
  const enabled = name => active(data[name]) && (data[name].plainParams?.kParamEnable === 1 || name === "Oscillator0");
  for (const i of [0, 1]) {
    const filter = "VoiceFilter" + i;
    if (enabled(filter)) {
      const prefix = i ? "filter 2 " : "filter ";
      add(filter, "kParamFreq", prefix + "cutoff", "filters", "tone", .03, .97);
      add(filter, "kParamReso", prefix + "resonance", "filters", "detail", 0, 20);
      add(filter, "kParamDrive", prefix + "drive", "filters", "dirt", 0, 40);
    }
  }
  for (const [phase, high] of [["Attack", 4], ["Decay", 8], ["Sustain", 1], ["Release", 10]]) {
    const field = "kParam" + phase;
    const value = data.Env0?.plainParams?.[field];
    add("Env0", field, "amp " + phase.toLowerCase(), "envelopes", phase === "Attack" ? "attack" : "detail", 0, high,
      { broad: phase !== "Sustain", step: phase === "Sustain" ? 1 : Math.min(high, .08 + 2 * value) });
  }
  for (const [i, name] of ["oscillator A", "oscillator B", "oscillator C", "noise", "sub"].entries()) {
    const module = "Oscillator" + i;
    const p = data[module]?.plainParams;
    if (!enabled(module) || p?.kParamVolume === 0) continue;
    add(module, "kParamVolume", name + " level", "oscillators", i === 3 ? "dirt" : "detail", .001, 1,
      { step: Math.min(.5, p?.kParamVolume) });
    if (p?.kParamUnison > 1 && Number.isFinite(p.kParamUnisonStereo)) {
      const width = p.kParamUnisonStereo;
      add(module, "kParamUnisonStereo", name + " width", "oscillators", "space", 0, 100,
        { original: width, value: Math.abs(width), encode: x => width < 0 ? -x : x });
    }
  }
  for (let rack = 0; rack < 3; rack++) {
    const module = "FXRack" + rack;
    if (!active(data[module])) continue;
    for (const [i, fx] of (data[module].FX ?? []).entries()) {
      for (const type of ["FXReverb", "FXDelay", "FXChorus"]) {
        const value = fx[type]?.plainParams?.kParamWet;
        if (!active(fx[type]) || !(value > 0)) continue;
        result.push({ path: [module, "FX", i, type, "plainParams", "kParamWet"], value,
          label: `rack ${rack + 1} ${type} ${i + 1} mix`, component: "effects",
          zone: type === "FXChorus" ? "motion" : "space", low: .001, high: .65 });
      }
    }
  }
  const routes = Object.entries(data).filter(([k, v]) => /^ModSlot\d+$/.test(k) && v?.source);
  const rates = new Map();
  for (const [key, route] of routes) {
    const [source] = route.source;
    if (!Number.isInteger(source) || source < 6 || source > 15) continue;
    const dest = route.destModuleTypeString + route.destModuleID;
    const depth = route.plainParams?.kParamAmount;
    const component = /^VoiceFilter[01]$/.test(dest) && route.destModuleParamName === "kParamFreq" ? "filters"
      : /^Oscillator[0-4]$/.test(dest) && ["kParamVolume", "kParamPan"].includes(route.destModuleParamName) ? "oscillators" : null;
    if (!component || !enabled(dest) || !active(route) || !Number.isFinite(depth) || !depth ||
        (component === "oscillators" && data[dest].plainParams?.kParamVolume === 0)) {
      rates.set(source, null);
      continue;
    }
    if (!rates.has(source)) rates.set(source, component);
    if (rates.get(source) !== component || route.source[1]) rates.set(source, null);
    add(key, "kParamAmount", key + " depth", component, "motion", 0, 100,
      { original: depth, value: Math.abs(depth), step: Math.min(100, Math.abs(depth) * 2), encode: x => Math.sign(depth) * x });
  }
  for (const [source, component] of rates) {
    const key = "LFO" + (source - 6);
    const p = data[key]?.plainParams;
    if (component && p?.kParamBeatSync === 0 && !routes.some(([, r]) => r.source[1] === source)) {
      add(key, "kParamRate", key + " rate", component, "motion", .01, 12, { step: p.kParamRate * 2 });
    }
  }
  return result;
}
