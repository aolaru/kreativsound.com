# Mutator Suite settings files

A settings file is UTF-8 JSON with the extension `.mutator.json`. It records the choices needed to recreate a variation. Keep source files and rendered exports alongside it as separate files.

| Field | Meaning |
| --- | --- |
| `format` | Always `kreativ-sound-mutator-settings`. |
| `version` | Integer version of the shared file structure. The first version is `1`. |
| `tool` | Stable tool identifier. Currently `song-mutator`, `pattern-mutator`, `preset-mutator`, or `preset-mutator-pro`. |
| `settingsVersion` | Integer version of the tool’s settings and their rendering behavior. |
| `settings` | Settings defined by the indicated tool and settings version. |
| `sources` | An array of external source references. An empty array is available for tools that need no source. Each reference has a tool-defined `role`, a positive byte count as `sizeBytes`, and the lowercase hexadecimal SHA-256 of the entire original file as `sha256`. |

Use the shared version for changes to the common structure. Use the tool settings version when settings or their rendering behavior change. Readers should validate the format, tool, version, and required fields before changing the current session. A new tool can define its own settings and source roles without changing the shared version. Optional fields may be ignored by readers. Keep filenames, paths, credentials, and media out of this format. A fingerprint is derived from source content, so anyone with a candidate file can check whether it matches.

Song Mutator settings versions 1 and 2 have one source with role `mix`. Their settings are `style` (`dreamlike`, `ambient`, `ghostly`, or `trashed`) and `intensity` (an integer from 0 to 100). Song Mutator saves the current controls even before rendering. Opening a file applies the settings once the original WAV is available and verified. A byte-for-byte copy can have a different filename. Re-encoding a WAV or changing its metadata changes its fingerprint.

New variations use the version 2 effects. Opening and saving a version 1 variation keeps its original effects for both preview and WAV export. Select **Use updated styles** to switch that session to version 2 with the same style and intensity. Version 2 downloads have a `_v2` suffix so you can keep both versions. Browser audio engines can produce small differences, so keep the exported WAV if you need the exact original render. Source verification runs locally and uses Web Crypto, available on the live HTTPS site and on localhost.

Song Mutator settings version 3 is written when **Extend effects tail** is enabled. It keeps the same source reference, style, and intensity, and adds `settings.effectsVersion` (`1` or `2`) and `settings.extendTail` (`true`). Version 1 and 2 files open with the tail option off. With the option off, Song Mutator writes the original version 1 or 2 structure.

The option extends the WAV export to let the existing effects decay after the source ends. Dreamlike allows up to 1 second with the updated effects or 2.5 seconds with the original effects. Ambient allows up to 5 seconds and Ghostly up to 4 seconds. The exporter trims quiet padding after the decay. Trashed and 0% intensity use the original length. Exports with the option enabled add `_tail` to the filename. Playback and section previews keep the source length.

Section previews and level-matched A/B are session playback controls. The saved variation still renders the full track when reopened.

## Pattern Mutator

Pattern Mutator settings version 1 uses an empty `sources` array because the file contains the editable note data. It requires no separate MIDI file. Its `settings` object contains:

| Key | Contents |
| --- | --- |
| `current` | The current clip (`pattern`, musical `settings`, `harmony`, `selectedId`, `viewPage`, and `nextNoteId`). Each note carries an editor `id`, MIDI `pitch` and `velocity`, `start` and `duration` in ticks, and a `chord` flag. One quarter note is 480 ticks. The clip settings include tempo in BPM, and the harmony stores a root and voicing for each bar. Editor IDs can be reassigned on open. |
| `controls` | The current generation controls, which can differ from the clip’s musical settings. |
| `locks` | Boolean values for `rhythm`, `notes`, and `expression`. |
| `mutationAmount` | Integer mutation intensity from 0 to 100. |
| `view`, `audio` | Editor viewport preferences and audition sound and loop settings. |

The file limit is 1 MiB and 4,096 editable notes. Opening a variation replaces the current pattern after confirmation when a draft exists. Undo and redo history stays in the browser draft and starts fresh for the reopened variation. A MIDI export remains available separately for use in a DAW.

**Vary the ending** keeps the original phrase until you accept a candidate. Saving or exporting during comparison uses the current committed phrase. Keeping the new ending makes it part of the same version 1 editable clip.

## Preset Mutator Free

Preset Mutator Free records the displayed result set, including when you are viewing an earlier set. New Serum 2 Scratch and Audio variations use settings version 5. Serum 2 Preset mode uses version 4. Pigments uses version 5. Vital and Surge XT use version 7. Before the first generation, saving captures the current controls so you can generate later. Open the file in the corresponding Scratch, Preset, or Audio mode.

| Key in `settings` | Contents |
| --- | --- |
| `mode` | `scratch`, `mutate` (Preset mode), or `audio`. |
| `synth` | `vital`, `serum2`, `pigments`, or `surge-xt` for native Surge XT `.fxp` patches. |
| `seed` | The displayed set’s generation number, or `null` for controls saved before generation. |
| `controls` | `amount`, `brightness`, `motion`, `attack`, and `width` in all modes. Scratch adds `family`, `mood`, `register`, `intent`, and `texture`. Preset adds `dirt` and the boolean `preservePitch`. Audio adds `inputMode` and `dirt`. |
| `example` | Whether Audio mode used its built-in example. |

Scratch and the built-in Audio example use an empty `sources` array. The other workflows have one reference with role `preset` or `audio`. Opening checks the original file’s contents, and an identical copy can have a different filename with the same extension. The file limit is 64 KiB. Files store controls, including any Scratch intent text you entered, and omit native presets and audio. Keep native exports alongside the settings for use in your synth. Audio analysis can vary with browser and device sample rates.

Version 3 uses the updated native conversions and directional recipes. Audio optionally stores `settings.passage.start` and `settings.passage.end` in seconds, and uses the set number for variation. Version 1 replays the original recipes in all three modes. Version 2 replays the earlier focused Preset recipes or an Audio passage. Earlier Audio recipes always used the first variation seed. Saving a displayed legacy set keeps its version. Generating a new set uses the current engine.

## Preset Mutator Pro

Pro uses the tool identifier `preset-mutator-pro`. New Serum 2 Scratch and Audio batches use settings version 5. Serum 2 Preset mode uses version 4. Pigments uses version 5. New Vital and Surge XT batches use version 7 in all three modes. Version 1 batches reopen and save with their original engine and shortlist. Save a generated batch in Scratch, Preset, or Audio mode and reopen it in the same mode with Pro active. The settings keep the synth target, generation seed, controls used for that batch, direction, component locks, and shortlisted result positions. Preset and user-supplied Audio modes verify the original source by its contents. Scratch and the built-in Audio example require no source file. Native preset ZIPs are exported separately.

Earlier Pro Audio batches generated from a selection for Vital or Surge XT use version 3. This requires `settings.passage.start` and `settings.passage.end` in seconds. The version change prevents older clients from silently using the whole clip. The recipe is the same as version 2 applied to the selected samples. Both editions verify the full original file, save the displayed selection and omit playback position and looping. Scratch traits in both editions still use the original `settings.controls.intent` string.

## Synth compatibility in both editions

Versions 6 and 7 apply only to Vital and Surge XT. Version 7 refines tone, motion and width. New Surge XT Scratch and Audio programs explicitly store both active oscillators’ controls so that changing patches does not affect their recall. Both editions retain the exact recipe when reopening and saving older sets. Earlier Surge XT exports can still inherit oscillator settings from the preceding patch. Generate a new set to use the updated sound and recall fix. In Audio mode an optional `settings.passage` uses seconds. With no passage the whole clip is used.

At zero intensity, Scratch and Audio use a single baseline sound for the chosen controls. Preset mode keeps the source sound. If a direction is unavailable, the card shows a numbered variation. Vital Scratch and Audio use tuned oscillators, a register-aware filter and four connected macros. For a Vital import without an embedded preset name, `settings.presetName` stores a cleaned filename stem of up to 128 characters. This keeps the exported names stable when you relink a renamed copy.

Surge XT uses revised levels for the four starting sounds. On supported stereo patches Preset mode can adjust signed scene width. For a tone change without an available low-pass filter, it can reuse an active global EQ high band or add an EQ in an empty, enabled global slot on revision 24 patches. The card lists the new EQ and any gain compensation. Locking either Filters or Effects prevents this fallback. The original source file is never edited.

For Serum 2 and Pigments, settings version 4 selects the revised oscillator, modulation, effects, gain and intensity mappings. Audio settings can include a passage in seconds. Without a passage, the whole clip is analyzed. Scratch and Audio at zero intensity use a fixed baseline for the chosen controls. Preset mode at zero intensity preserves the source sound. At higher intensity a named direction that cannot be applied safely may appear as a numbered variation. Pro locks still apply. Opening and saving versions 1–3 preserves the earlier recipe. Serum 2 version 5 enables filter key tracking when the main oscillator is at concert pitch or higher. Version 4 settings retain the original tracking switch, including locked Pro filters. Imported Serum 2 patches keep their own tracking settings. Pigments version 5 softens the Darker variations by reducing bright oscillator content, resonance and filter movement. A reopened version 4 Pigments set keeps its earlier sound and version when saved again. Generate a fresh set to use the latest recipe.

In both editions, new Preset mode files store `settings.controls.preservePitch`. It defaults to true. For imported Vital presets, turning it off allows octave shifts on secondary oscillators at 50% intensity or higher. Closest, Stay close and oscillator locks keep the original tuning. Serum 2 and Pigments retain their tuning and hide this control. Earlier recipes keep their original pitch behavior. Keep the native files for exact archival copies across browser versions.

Surge XT Scratch uses built-in Kreativ Sound starting patches and needs no source file. In Preset mode, relink the original FXP to recreate the variations with their tuning preserved. The `preservePitch` control still applies only to Vital. In Audio mode, the selected passage or whole clip shapes the native synth parameters. Keep the original audio to reopen saved settings. The exported FXP contains synth settings and, for Texture, an original Kreativ Sound wavetable.
