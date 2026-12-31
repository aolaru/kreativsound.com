// Version 6 generated programs only. Imported patches keep their own tables,
// pitch, modulation matrix and effects. Each frame is one zero-mean cycle.
const tables = new Map();
function harmonicTable(family) {
  if (tables.has(family)) return tables.get(family);
  const tilt = { bass: 1.15, pad: 1.35, pluck: 1.05, texture: 1.25 }[family];
  const keyframes = [0, 256].map(position => {
    const samples = new Float32Array(2048);
    const count = position ? 32 : 5;
    for (let h = 1; h <= count; h++) {
      const weight = (h > 1 && !position ? .42 : 1) / h ** tilt;
      const phase = family === "texture" ? h * h * .38 : 0;
      for (let i = 0; i < samples.length; i++) {
        samples[i] += weight * Math.sin(2 * Math.PI * h * i / samples.length + phase);
      }
    }
    const peak = Math.max(...samples.map(Math.abs));
    const data = new DataView(samples.buffer);
    for (let i = 0; i < samples.length; i++) data.setFloat32(i * 4, samples[i] / peak, true);
    return { position, wave_data: btoa(String.fromCharCode(...new Uint8Array(samples.buffer))) };
  });
  const result = {
    name: "KS " + family, author: "Kreativ Sound", version: "0.8.1",
    full_normalize: true, remove_all_dc: true,
    groups: [{ components: [{ type: "Wave Source", interpolation: 0, interpolation_style: 0, keyframes }] }],
  };
  tables.set(family, result);
  return result;
}

export function voiceVital(rendered, preset) {
  const s = rendered.settings;
  const m = preset.parameterMap;
  const bass = preset.familyKey === "bass";
  Object.assign(rendered, { preset_name: preset.name, macro1: "Tone", macro2: "Motion", macro3: "Space", macro4: "Drive" });
  // Keep the seed as a quiet third colour. The first two oscillators carry
  // pitch even if the seed uses a noise table, formant warp or sample.
  s.wavetables[0] = structuredClone(harmonicTable(preset.familyKey));
  s.wavetables[1] = structuredClone(harmonicTable(bass ? "pad" : "pluck"));
  for (let i = 1; i <= 3; i++) {
    const osc = "osc_" + i + "_";
    for (const [control, value] of Object.entries({
      transpose: m.osc_1_transpose + (i === 2 ? (bass ? -12 : 12) : 0),
      tune: i === 2 && !bass ? .04 : 0, transpose_quantize: 0, midi_track: 1, destination: 0,
      stack_style: 0, spectral_morph_type: 0, distortion_type: 0, frame_spread: 0,
      phase: .5, random_phase: bass ? .08 : .65, pan: 0, detune_range: 2,
      unison_blend: .75, wave_frame: i === 1 ? m.osc_1_wave_frame : i === 2 ? (m._secondFrame ?? 80) : 110,
    })) s[osc + control] = value;
  }
  Object.assign(s, {
    voice_amplitude: 1, voice_transpose: 0, voice_tune: 0, pitch_wheel: 0, portamento_force: 0,
    portamento_time: -10, polyphony: bass ? 1 : 8, legato: 0, velocity_track: .3,
    stereo_mode: 0, stereo_routing: 1, env_1_delay: 0, env_1_hold: 0, env_1_attack_power: 0,
    sample_on: 0, sample_level: 0, filter_1_on: 1, filter_1_model: 0, filter_1_style: 0,
    filter_1_blend: 0, filter_1_filter_input: 0, filter_1_mix: 1, filter_2_on: 0, filter_fx_on: 0,
    compressor_on: 0, eq_on: 0, effect_chain_order: 0, distortion_type: 0, distortion_filter_order: 0,
    chorus_sync: 0, chorus_frequency: -1.5, chorus_voices: 4, chorus_delay_1: -9, chorus_delay_2: -7,
    delay_style: 1, delay_filter_spread: .4, delay_sync: 1, delay_tempo: 8,
    reverb_pre_low_cutoff: 38, reverb_pre_high_cutoff: 106, reverb_low_shelf_gain: -3,
    reverb_high_shelf_gain: -4, lfo_1_sync: 0, lfo_1_sync_type: 0, lfo_1_delay_time: 0, lfo_1_fade_time: 0,
    macro_control_1: 0, macro_control_2: 0, macro_control_3: 0, macro_control_4: 0,
  });
  s.lfos[0] = { name: "Triangle", num_points: 3, points: [0, 1, .5, 0, 1, 1], powers: [0, 0, 0], smooth: false };
  const routes = [
    ["lfo_1", "filter_1_cutoff", m._filterSweep ?? (.011 + .047 * m._motion), 1],
    ["macro_control_1", "filter_1_cutoff", .12],
    ["macro_control_2", "modulation_1_amount", .035],
    ["macro_control_2", "lfo_1_frequency", .14],
    ["macro_control_3", "reverb_dry_wet", bass ? .1 : .22],
    ["macro_control_4", "distortion_drive", .09],
    ["macro_control_4", "distortion_mix", .16],
    ["velocity", "filter_1_cutoff", .04],
  ];
  if (m._frameSweep) routes.push(["lfo_1", "osc_1_wave_frame", m._frameSweep, 1]);
  s.modulations = s.modulations.map((_, i) => {
    const [source = "", destination = "", amount = 0, bipolar = 0] = routes[i] ?? [];
    const key = "modulation_" + (i + 1) + "_";
    Object.assign(s, { [key + "amount"]: amount, [key + "bipolar"]: bipolar, [key + "bypass"]: 0,
      [key + "power"]: 0, [key + "stereo"]: 0 });
    return { source, destination };
  });
}
