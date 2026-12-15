import { validSessionSettings } from "./draft.js?v=0.6.0";

const FORMAT = "kreativ-sound-mutator-settings";
const VERSION = 1;
const TOOL = "pattern-mutator";
const SETTINGS_VERSION = 1;
export const MAX_VARIATION_BYTES = 1024 * 1024;

export function createPatternVariation(settings) {
  return { format: FORMAT, version: VERSION, tool: TOOL, settingsVersion: SETTINGS_VERSION, settings, sources: [] };
}

export function parsePatternVariation(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (file?.format !== FORMAT) throw new Error("Choose a Mutator Suite settings file.");
  if (file.version !== VERSION) throw new Error("This version of the Mutator Suite settings format is unsupported.");
  if (file.tool !== TOOL) throw new Error("This settings file is for a different Mutator tool.");
  if (file.settingsVersion !== SETTINGS_VERSION) throw new Error("This version of Pattern Mutator settings is unsupported.");

  const { settings, sources } = file;
  try {
    if (Array.isArray(sources) && sources.length === 0 && settings?.current?.settings && validSessionSettings(settings)) {
      const { current, controls, locks, mutationAmount, view, audio } = settings;
      const { rhythm, notes, expression } = locks;
      const { visibleBars, follow, minPitch, pitchSpan } = view;
      const pattern = current.pattern.map(({ id, start, duration, pitch, velocity, chord }) =>
        ({ id, start, duration, pitch, velocity, chord }));
      // Reassign editor IDs on open so imported files cannot exhaust the local ID counter.
      const selectedIndex = pattern.findIndex(note => note.id === current.selectedId);
      pattern.forEach((note, i) => { note.id = i + 1; });
      return {
        current: {
          pattern, settings: current.settings, harmony: {
            roots: current.harmony.roots, voicings: current.harmony.voicings,
          },
          nextNoteId: pattern.length + 1,
          selectedId: selectedIndex === -1 ? null : selectedIndex + 1,
          viewPage: current.viewPage,
        },
        controls,
        locks: { rhythm, notes, expression },
        mutationAmount,
        view: { visibleBars, follow, minPitch, pitchSpan },
        audio: { sound: audio.sound, loop: audio.loop },
      };
    }
  } catch {
    // Treat malformed fields the same as other unsupported pattern data.
  }
  throw new Error("This file contains invalid pattern settings or notes.");
}
