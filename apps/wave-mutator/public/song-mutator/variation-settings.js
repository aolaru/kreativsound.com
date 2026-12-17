"use strict";

const SONG_VARIATION_FORMAT = "kreativ-sound-mutator-settings";
const ORIGINAL_SONG_SETTINGS_VERSION = 1;
const SONG_SETTINGS_VERSION = 2;
const SONG_TAIL_SETTINGS_VERSION = 3;
const MAX_VARIATION_BYTES = 64 * 1024;
const MAX_SONG_WAV_BYTES = 250 * 1024 * 1024;
const SONG_STYLES = ["dreamlike", "ambient", "ghostly", "trashed"];

function createSongVariation(style, intensity, source, effectsVersion = SONG_SETTINGS_VERSION, extendTail = false) {
  return {
    format: SONG_VARIATION_FORMAT,
    version: 1,
    tool: "song-mutator",
    settingsVersion: extendTail ? SONG_TAIL_SETTINGS_VERSION : effectsVersion,
    settings: extendTail ? { style, intensity, effectsVersion, extendTail } : { style, intensity },
    sources: [source],
  };
}

function parseSongVariation(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (data?.format !== SONG_VARIATION_FORMAT) {
    throw new Error("Choose a Mutator Suite settings file.");
  }
  if (data.version !== 1) {
    throw new Error("This version of the Mutator Suite settings format is unsupported.");
  }
  if (data.tool !== "song-mutator") {
    throw new Error("This settings file is for a different Mutator tool.");
  }
  if (![ORIGINAL_SONG_SETTINGS_VERSION, SONG_SETTINGS_VERSION, SONG_TAIL_SETTINGS_VERSION].includes(data.settingsVersion)) {
    throw new Error("This version of Song Mutator settings is unsupported.");
  }
  const { style, intensity } = data.settings || {};
  if (!SONG_STYLES.includes(style) || !Number.isInteger(intensity) || intensity < 0 || intensity > 100) {
    throw new Error("The variation needs a valid style and an intensity from 0 to 100.");
  }
  const extendTail = data.settingsVersion === SONG_TAIL_SETTINGS_VERSION;
  const effectsVersion = extendTail ? data.settings.effectsVersion : data.settingsVersion;
  if (extendTail && (data.settings.extendTail !== true ||
      ![ORIGINAL_SONG_SETTINGS_VERSION, SONG_SETTINGS_VERSION].includes(effectsVersion) ||
      !songTailSeconds(style, intensity, effectsVersion))) {
    throw new Error("The variation needs valid effects settings for an extended tail.");
  }
  const source = Array.isArray(data.sources) && data.sources.length === 1 ? data.sources[0] : null;
  if (source?.role !== "mix" || !Number.isSafeInteger(source.sizeBytes) || source.sizeBytes <= 0 ||
      source.sizeBytes > MAX_SONG_WAV_BYTES ||
      typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(source.sha256)) {
    throw new Error("The variation is missing a valid source WAV reference.");
  }
  return createSongVariation(style, intensity, {
    role: "mix", sizeBytes: source.sizeBytes, sha256: source.sha256,
  }, effectsVersion, extendTail);
}

async function identifySongSource(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    return { role: "mix", sizeBytes: bytes.byteLength, sha256 };
  } catch {
    return null;
  }
}

function matchesSongSource(actual, expected) {
  return actual?.sizeBytes === expected.sizeBytes && actual.sha256 === expected.sha256;
}
