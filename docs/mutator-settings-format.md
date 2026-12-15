# Mutator Suite settings files

A settings file is UTF-8 JSON with the extension `.mutator.json`. It records the choices needed to recreate a variation. Keep source files and rendered exports alongside it as separate files.

| Field | Meaning |
| --- | --- |
| `format` | Always `kreativ-sound-mutator-settings`. |
| `version` | Integer version of the shared file structure. The first version is `1`. |
| `tool` | Stable tool identifier. The first supported tool is `song-mutator`. |
| `settingsVersion` | Integer version of the tool’s settings and their rendering behavior. |
| `settings` | Settings defined by the indicated tool and settings version. |
| `sources` | An array of external source references. An empty array is available for tools that need no source. Each reference has a tool-defined `role`, a positive byte count as `sizeBytes`, and the lowercase hexadecimal SHA-256 of the entire original file as `sha256`. |

Use the shared version for changes to the common structure. Use the tool settings version when settings or their rendering behavior change. Readers should validate the format, tool, version, and required fields before changing the current session. A new tool can define its own settings and source roles without changing the shared version. Optional fields may be ignored by readers. Keep filenames, paths, credentials, and media out of this format. A fingerprint is derived from source content, so anyone with a candidate file can check whether it matches.

Song Mutator settings version 1 has one source with role `mix`. Its settings are `style` (`dreamlike`, `ambient`, `ghostly`, or `trashed`) and `intensity` (an integer from 0 to 100). It saves the current controls even before rendering. Opening a file applies the settings once the original WAV is available and verified. A byte-for-byte copy can have a different filename. Re-encoding a WAV or changing its metadata changes its fingerprint.

The reopened variation uses the same effects and 24-bit export settings. Browser audio engines can produce small differences, so keep the exported WAV if you need the exact original render. Source verification runs locally and uses Web Crypto, available on the live HTTPS site and on localhost.
