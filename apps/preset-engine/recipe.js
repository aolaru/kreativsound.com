// Version 8 adds reproducible analysis, bank selection and single baselines.
// Keep the instrument mapper version independent of the file reader.
export function readRecipe(file, focused = false) {
  const { settings, sources } = file;
  const entry = sources?.[0]?.entryIndex;
  if (file.settingsVersion !== 8) {
    if (entry !== undefined || settings?.analysis !== undefined) throw new Error("Unexpected settings for this recipe.");
    return;
  }
  const { mode, synth, analysis } = settings ?? {};
  if (entry !== undefined && (mode !== "mutate" || synth !== "pigments" ||
      !Number.isInteger(entry) || entry < 0 || entry >= 65535)) throw new Error("Invalid Pigments bank entry.");
  if ((mode === "audio" && !analysis) || (mode !== "audio" && analysis !== undefined)) {
    throw new Error("Invalid audio recipe.");
  }
  if (!focused && mode !== "audio" && entry === undefined && settings?.controls?.amount !== 0) throw new Error("Incomplete variation settings.");
  if (settings?.controls?.amount === 0 && settings.selected?.length) throw new Error("A baseline has no shortlist.");
  file.settingsVersion = synth === "pigments" ? 5 : synth === "serum2" ? (mode === "mutate" ? 4 : 5) : 7;
}

export function sameSource(actual, expected, checkEntry = true) {
  return actual?.role === expected.role && actual.sizeBytes === expected.sizeBytes && actual.sha256 === expected.sha256 &&
    (!checkEntry || (actual.entryIndex ?? 0) === (expected.entryIndex ?? 0));
}
