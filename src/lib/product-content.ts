import { burnshaperOffer } from "./plugin-offers.ts";
import { newPresetCopy } from "./new-preset-content.ts";
import { recentPresetCopy } from "./recent-preset-content.ts";

export type ProductIncludedGroup = {
  title: string;
  items: Array<{ name: string; detail: string; url?: string }>;
};

export type ProductLandingCopy = {
  subtitle: string;
  shortMeta: string;
  ctaLine?: string;
  finalCtaTitle?: string;
  finalCtaText?: string;
  includedProducts?: string[];
  additionalIncludedGroups?: ProductIncludedGroup[];
  longDescription: string[];
  specifications: Array<{ label: string; value: string }>;
  requirements: string[];
};

export const landingCopyOverrides = {
  "legacy-loops-collection": {
    "subtitle": "Five Legacy loop packs with 579 WAV files for electronic and experimental production.",
    "shortMeta": "579 WAV files • 44.1 kHz WAV • $9.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "includedProducts": ["acid-legacy", "circuit-legacy", "pulse-legacy", "rust-legacy", "haze-legacy"],
    "longDescription": [
      "Five complete packs: Acid (111), Circuit (144), Pulse (186), Rust (81), and Haze (57).",
      "Get all five packs for $9.95 instead of $19.75 individually, saving $9.80.",
      "Five separate ZIP downloads. The same complete packs are also sold individually; no exclusive audio is included.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "579 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV; Acid, Circuit, Pulse, and Rust include 16-bit and 24-bit files; Haze is 16-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },
  "acid-legacy": {
    "subtitle": "111 WAV files of 303-style bassline loops and resonant electronic phrases.",
    "shortMeta": "111 WAV files • 44.1 kHz WAV • $3.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "longDescription": [
      "111 WAV files organised into source folders, with artwork, a readme, and a licence.",
      "Also available in the five-pack Legacy Loops Collection for $9.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "111 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV, 16-bit and 24-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },
  "circuit-legacy": {
    "subtitle": "144 WAV files of electronic drum grooves and rhythmic loops.",
    "shortMeta": "144 WAV files • 44.1 kHz WAV • $3.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "longDescription": [
      "144 WAV files organised into source folders, with artwork, a readme, and a licence.",
      "Also available in the five-pack Legacy Loops Collection for $9.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "144 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV, 16-bit and 24-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },
  "pulse-legacy": {
    "subtitle": "186 WAV files of synth sequences, arpeggios, and rhythmic phrases.",
    "shortMeta": "186 WAV files • 44.1 kHz WAV • $3.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "longDescription": [
      "186 WAV files organised into source folders, with artwork, a readme, and a licence.",
      "Also available in the five-pack Legacy Loops Collection for $9.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "186 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV, 16-bit and 24-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },
  "rust-legacy": {
    "subtitle": "81 WAV files of lo-fi and experimental loops with rough texture.",
    "shortMeta": "81 WAV files • 44.1 kHz WAV • $3.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "longDescription": [
      "81 WAV files organised into source folders, with artwork, a readme, and a licence.",
      "Also available in the five-pack Legacy Loops Collection for $9.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "81 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV, 16-bit and 24-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },
  "haze-legacy": {
    "subtitle": "57 WAV files of atmospheric loops, ambient textures, and sound effects.",
    "shortMeta": "57 WAV files • 44.1 kHz WAV • $3.95",
    "ctaLine": "Available as a digital download on Gumroad.",
    "longDescription": [
      "57 WAV files organised into source folders, with artwork, a readme, and a licence.",
      "Also available in the five-pack Legacy Loops Collection for $9.",
      "BPM and key information has not been comprehensively verified and is not supplied in the filenames. Audition and adjust playback, stretching, and project tempo as needed.",
      "Royalty-free use in finished commercial and non-commercial productions under the included single-user licence. The sample files may not be shared, resold, or redistributed as a sound library."
    ],
    "specifications": [
      {
        "label": "Included",
        "value": "57 WAV files"
      },
      {
        "label": "Format",
        "value": "44.1 kHz PCM WAV, 16-bit."
      },
      {
        "label": "Delivery",
        "value": "Digital ZIP download via Gumroad"
      },
      {
        "label": "Licence",
        "value": "Single-user licence; royalty-free use in finished productions"
      }
    ],
    "requirements": [
      "Use a DAW, sampler, or audio editor that supports PCM WAV audio. No additional instrument or effects plugin is required."
    ]
  },

  ...newPresetCopy,
  ...recentPresetCopy,
  "burnshaper": {
    subtitle: "Creative three-band distortion for drums, bass, synths, loops, and experimental sound design.",
    shortMeta: "v1.0.1 • 144 factory presets • Six character modes • macOS AU/VST3 • Windows x64 VST3",
    ctaLine: burnshaperOffer.note,
    finalCtaTitle: "Shape your sound with KS BurnShaper.",
    finalCtaText: `${burnshaperOffer.note} 30-day full-refund guarantee.`,
    longDescription: [
      "Control distortion separately in the low, mid, and high bands, with draggable crossovers and band solo/mute. Blend two editable ten-point waveshaping curves with smooth, hard, or stepped segments.",
      "Choose Direct, Tube, Tape, Hard, Fold, or Digital character. Input filtering and nine output filter modes shape the result, while Scream, Instability, and a switchable Afterburn tail add resonance, movement, and space.",
      "Start with 144 factory presets in Utility, Warm, Aggressive, and Digital categories. Variation explores new combinations; custom sounds save as .burnshape presets. The distortion engine uses fixed 4x oversampling, wet/dry Mix, stereo meters, and output protection. Auto Match adjusts gain gradually; it does not guarantee exact perceived-loudness matching.",
      "Activate once online with your Gumroad licence key, then use the saved activation offline without recurring checks, device binding, subscriptions, or an activation-count limit. Unactivated copies pass dry audio. A new computer/account or deleted activation receipt requires reactivation. Audio, presets, and DAW projects are not uploaded during activation."
    ],
    specifications: [
      { label: "Product type", value: "Creative multiband distortion effect" },
      { label: "Version", value: "1.0.1" },
      { label: "Formats", value: "macOS AU and VST3; Windows x64 VST3" },
      { label: "Preset count", value: "144 factory presets: Utility, Warm, Aggressive, and Digital" },
      { label: "Distortion", value: "Three bands; editable ten-point A/B curves; Direct, Tube, Tape, Hard, Fold, and Digital modes" },
      { label: "Oversampling", value: "Fixed 4x" },
      { label: "Afterburn", value: "Switchable diffused tail, 50 ms to 2.5 seconds" },
      { label: "Custom presets", value: ".burnshape files" },
      { label: "Interface scaling", value: "100%, 125%, 150%, or 175%; remembered independently of presets and projects" },
      { label: "Activation", value: "Gumroad licence key; one-time online activation, then offline use" },
      { label: "Licence", value: "One individual user, multiple owned or controlled computers; commercial rendered audio permitted without extra royalties" },
      { label: "Refunds", value: "30-day full refunds; no explanation required." },
      { label: "Delivery", value: "Separate ZIP downloads with installation guides; no installer" }
    ],
    requirements: [
      "macOS 12 or later: universal Apple Silicon/Intel AU and VST3, Developer ID signed, Apple-notarized, and stapled. Standalone is not included.",
      "Windows: a 64-bit host supporting x64 VST3, plus Microsoft Visual C++ v14 x64 Redistributable version 14.44 or later.",
      "Successfully tested by Kreativ Sound in Reason 13 on Windows. The Windows VST3 is unsigned, and a minimum supported Windows version has not been established. Security software may warn or block it; do not disable protections. Contact support if blocked.",
      "First activation requires internet and the licence key from your Gumroad purchase. Offline-first activation is not available. Do not share licence keys or activation receipts."
    ]
  },
  "ghostform": {
    subtitle: "Free evolving drone and string synthesizer for slow harmonic movement, cinematic beds, deep drones, and textured ambient sound design.",
    shortMeta: "v1.0.1 • Free plugin • 144 factory presets • macOS AU/VST3 • Windows VST3",
    ctaLine: "Download KS Ghostform free from Gumroad.",
    finalCtaTitle: "Download KS Ghostform free.",
    finalCtaText: "Get the full instrument and 144 factory presets, with no activation or license key.",
    longDescription: [
      "KS Ghostform is a free evolving drone and string synthesizer built for slow harmonic movement, cinematic beds, deep drones, and textured ambient sound design.",
      "Two oscillator workflows, a sub oscillator, filter movement, echo, reverb, and a Variation engine make it easy to move from a stable source into more animated, uncertain, or spacious material.",
      "The instrument includes 144 factory presets covering drones, pads, basses, leads, plucks, and experimental textures. It supports host automation and MIDI mapping through your DAW, with no activation or license key."
    ],
    specifications: [
      { label: "Product type", value: "Free software synthesizer" },
      { label: "Version", value: "1.0.1" },
      { label: "Formats", value: "macOS AU and VST3; Windows 64-bit VST3" },
      { label: "Preset count", value: "144 factory presets" },
      { label: "Sound palette", value: "Drones, pads, basses, leads, plucks, and experimental textures" },
      { label: "Core engine", value: "Two oscillators, sub oscillator, filter movement, echo, reverb, and Variation engine" },
      { label: "Automation", value: "Host automation and MIDI mapping through your DAW" },
      { label: "Interface scaling", value: "100%–200%, Fit mode, and Cmd/Ctrl+0 size reset" },
      { label: "Manual", value: "Ghostform User Manual v1.0.1 (PDF)" },
      { label: "Activation", value: "No activation or license key" },
      { label: "Delivery", value: "Free Gumroad download" }
    ],
    requirements: [
      "macOS 11 or later: signed and notarized universal AU and VST3 for Apple Silicon and Intel Macs.",
      "Windows: an unsigned 64-bit VST3 ZIP for a compatible DAW; manual installation, no installer. A minimum Windows version has not been specified.",
      "KS Ghostform is a plug-in, not a standalone application.",
      "After installation, restart or rescan plug-ins in your DAW."
    ]
  },
  "kreativ-kollection-v2": {
    subtitle: "28 paid products plus 2 free bonuses for atmospheric, cinematic and experimental music production.",
    shortMeta: "14 preset banks • 12 WAV libraries • 2 creative tools • $59.95",
    ctaLine: "$59. Applicable taxes are added and calculated at checkout.",
    finalCtaTitle: "Explore Kreativ Kollection V2.",
    finalCtaText: "Get 28 paid products plus 2 free bonuses for $59. Applicable taxes are calculated at checkout.",
    includedProducts: [
      "juno-nocturnes-jun-6-v-presets",
      "operators-fm8-presets",
      "black-arcology-pigments-presets",
      "velvet-ruins-vital-presets",
      "neolith-softube-models-presets",
      "bioforms-synplant-2-presets",
      "monolush-fabfilter-one-presets",
      "dirty-model-moog-model-d-presets",
      "zephyr-animoog-z-presets",
      "callisto-drift-jup-8-v4-presets",
      "obsidian-serum-2-presets",
      "analog-drift-mini-v-presets",
      "strange-signals-sylenth1-presets",
      "brutus-imposcar-presets",
      "sfxs-2-sound-effects",
      "noize-2-noise-textures",
      "enigma-2-cinematic-atmospheres",
      "bleeps-2-percussion-sounds",
      "space-2-atmospheres-textures",
      "tectonic-2-dark-subs-textures",
      "horror-2-cinematic-textures",
      "acid-legacy",
      "circuit-legacy",
      "pulse-legacy",
      "rust-legacy",
      "haze-legacy"
    ],
    additionalIncludedGroups: [
      {
        title: "Creative Tools",
        items: [
          { name: "KS BurnShaper", detail: "Multiband distortion effect for macOS and Windows", url: "/plugins/burnshaper" },
          { name: "Preset Mutator Pro", detail: "Browser-based preset generator for Vital, Serum 2 and Pigments", url: "/tools/preset-mutator/" }
        ]
      },
      {
        title: "Free Bonuses",
        items: [
          { name: "KS Ghostform", detail: "Free evolving drone and string synthesizer plug-in, also available separately", url: "/plugins/ghostform" },
          { name: "SURGICAL CZ", detail: "132 free CZ-inspired presets for Surge XT, also available separately. Requires Surge XT.", url: "/sounds/surgical-cz-surge-xt-presets" }
        ]
      }
    ],
    longDescription: [
      "Kreativ Kollection V2 brings together 14 preset banks, 12 WAV sound libraries and two creative tools for atmospheric, cinematic and experimental music production.",
      "The seven WAV sound packs contain 147 stereo WAV files; the five Legacy loop packs add 579 WAV files. Formats vary between libraries. BPM and key information for the Legacy loops has not been comprehensively verified.",
      "Already own Kreativ Kollection V1? Your V2 update is free. Reply to your original Gumroad receipt or email info@kreativsound.com with your order reference so we can verify your purchase and arrange your V2 update."
    ],
    specifications: [
      { label: "Product type", value: "Preset banks, WAV libraries and creative tools" },
      { label: "Included", value: "28 paid products: 14 preset banks, 12 WAV libraries and 2 creative tools, plus 2 free bonuses" },
      { label: "Free bonuses", value: "KS Ghostform and SURGICAL CZ, also available separately for free" },
      { label: "WAV files", value: "147 stereo WAV files across seven libraries, plus 579 WAV files across five Legacy loop packs" },
      { label: "Tools", value: "KS BurnShaper and Preset Mutator Pro" },
      { label: "Price", value: "$59.95; applicable taxes are added and calculated at checkout" },
      { label: "Delivery", value: "Access the individual products through your Gumroad purchase" },
      { label: "License", value: "Personal and commercial production use; individual tools have their own license terms" },
      { label: "Refunds", value: "30-day money-back guarantee under the bundle checkout terms" }
    ],
    requirements: [
      "Synth instruments are not included. Each bank requires its matching instrument; you only need the instruments for the banks you use.",
      "Velvet Ruins works with Vital Free. NEOLITH needs Softube Model 72, Model 80 and Model 84 to use the complete bank.",
      "WAV libraries require compatible audio software. KS BurnShaper and Preset Mutator Pro have their own system and activation requirements.",
      "Serum 2 and Pigments exports in Preset Mutator Pro are beta. BRUTUS impOSCar 2 compatibility and Windows installation require further review."
    ]
  },
  "preset-mutator": {
    subtitle: "Local-first preset starts for Vital, Serum 2 beta, and Arturia Pigments beta.",
    shortMeta: "Free browser tool • 3 variants per run • Vital stable • Serum 2 and Pigments beta",
    ctaLine: "Open the free browser tool and export three preset variants.",
    finalCtaTitle: "Open Preset Mutator Free.",
    finalCtaText: "Create three preset variants from scratch intent, one source preset, or a short audio source.",
    longDescription: [
      "Preset Mutator Free creates preset starts from scratch ideas, existing presets, or short audio sources. Vital export is stable; Serum 2 and Arturia Pigments are beta targets.",
      "Generate a playable direction, then finish the sound inside the matching synth. Free exports three individual presets per run; Pro creates 32-variant ZIP packs for Vital, Serum 2 beta, and Pigments beta.",
      "Your source presets and audio stay in your browser. Free needs no account or activation. Pro verifies a purchased Gumroad license key online; earlier signed tokens remain supported."
    ],
    specifications: [
      { label: "Product type", value: "Browser sound-design tool" },
      { label: "Formats", value: "Vital (.vital), Serum 2 beta (.SerumPreset), Arturia Pigments beta (.pgtx)" },
      { label: "Output", value: "3 individual preset variants per run" },
      { label: "Best for", value: "Preset starts, preset mutation, and audio-to-preset experiments" },
      { label: "Processing", value: "Local browser processing" },
      { label: "Price", value: "Free" }
    ],
    requirements: [
      "A modern web browser is required to run Preset Mutator Free.",
      "The matching instrument — Vital, Serum 2, or Arturia Pigments — is required to load and edit its generated presets.",
      "Generated presets are best treated as starting points for sound design, not final mix-ready presets."
    ]
  },
  "callisto-drift-jup-8-v4-presets": {
    subtitle: "128 Arturia Jup-8 V4 presets for dark ambient, cinematic scoring, and experimental electronic production.",
    shortMeta: "128 presets • Jup-8 V4 .jup4x bank • $9.95",
    ctaLine: "Get the complete 128-preset bank, or try 32 sounds free in Callisto Drift Lite.",
    longDescription: [
      "Callisto Drift explores the colder edge of the Jupiter sound: slow atmospheres, fractured sequences, pressure-heavy basses, and expressive leads.",
      "The bank includes 47 pads (16 wild experimental designs), 43 sequences, 15 basses, 16 leads, 5 sound effects, 1 key, and 1 synthetic choir, with velocity and modulation-wheel programming.",
      "The v1.1 download includes the native .jup4x bank, a complete PDF preset catalogue, README, release notes, and licence."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Arturia Jup-8 V4" },
      { label: "Format", value: "Native .jup4x preset bank" },
      { label: "Version", value: "1.1" },
      { label: "Preset count", value: "128 presets" },
      { label: "Categories", value: "47 pads, 43 sequences, 15 basses, 16 leads, 5 FX, 1 key, 1 synthetic choir" },
      { label: "Performance", value: "Velocity, modulation wheel, and preset-specific effects" },
      { label: "Included", value: "PDF preset catalogue, README, release notes, and licence" },
      { label: "Checkout", value: "Gumroad • $9.95" }
    ],
    requirements: [
      "Arturia Jup-8 V4 is required and is not included. Tested with Jup-8 V4 4.6.4.6366.",
      "Unzip the download and import the included .jup4x bank through the Jup-8 V4 preset browser."
    ]
  },
  "callisto-drift-lite-jup-8-v4-presets": {
    subtitle: "32 free Arturia Jup-8 V4 presets from the cold, dark Callisto Drift palette.",
    shortMeta: "32 presets • Jup-8 V4 .jup4x bank • Free download",
    ctaLine: "Download the free 32-preset bank from Gumroad.",
    longDescription: [
      "Callisto Drift Lite introduces the full bank's cold pads, dark sequences, pressure-heavy basses, and expressive leads in a compact free selection.",
      "It includes 12 pads (6 wild experimental designs), 8 sequences, 4 basses, 4 leads, 2 FX, 1 key, and 1 synthetic choir, with velocity and modulation-wheel programming.",
      "The download includes a native .jup4x bank and complete PDF preset catalogue. The $9.95 full edition expands the same palette to 128 presets."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Arturia Jup-8 V4" },
      { label: "Format", value: "Native .jup4x preset bank" },
      { label: "Preset count", value: "32 presets" },
      { label: "Categories", value: "12 pads, 8 sequences, 4 basses, 4 leads, 2 FX, 1 key, 1 synthetic choir" },
      { label: "Performance", value: "Velocity and modulation wheel" },
      { label: "Included", value: "PDF preset catalogue" },
      { label: "Checkout", value: "Free Gumroad download" }
    ],
    requirements: [
      "Arturia Jup-8 V4 is required and is not included. Tested with Jup-8 V4 4.6.4.6366.",
      "Unzip the download and import the included .jup4x bank through the Jup-8 V4 preset browser."
    ]
  },
  "juno-nocturnes-jun-6-v-presets": {
    subtitle: "96 Arturia JUN-6 V presets for dark ambient pads, drones, sequences, basses, leads, keys, and FX.",
    shortMeta: "96 presets • JUN-6 V preset bank • 1.5 MB download",
    ctaLine: "Download the 96-preset Arturia JUN-6 V bank.",
    longDescription: [
      "Juno Nocturnes is a cinematic dark ambient preset bank for Arturia JUN-6 V, built around massive pads, deep drones, pulsing sequences, shadowed basses, fragile leads, dusty keys, and atmospheric FX.",
      "The bank focuses on nocturnal analog motion, wide chorus, deep reverb, unstable modulation, low-frequency pressure, and soundtrack-ready atmosphere.",
      "Use it for dark ambient, drone, experimental electronic music, cinematic scoring, sci-fi texture work, introspective downtempo, and sparse chord-driven sound design."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Arturia JUN-6 V" },
      { label: "Format", value: "JUN-6 V preset bank in .junx format" },
      { label: "Preset count", value: "96 presets" },
      { label: "Categories", value: "32 Pads, 16 Drones, 13 Sequences, 8 Bass, 9 Leads, 9 Keys, 9 FX" },
      { label: "Download size", value: "1.5 MB" },
      { label: "Delivery", value: "ZIP download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Arturia JUN-6 V is required to use these presets.",
      "JUN-6 V 1.6.x or newer is recommended.",
      "Import the included .junx preset bank through the Arturia preset browser."
    ]
  },
  "juno-nocturnes-lite-jun-6-v-presets": {
    subtitle: "Free 16-preset Arturia JUN-6 V preview bank from Juno Nocturnes.",
    shortMeta: "16 presets • JUN-6 V preset bank • Free download",
    ctaLine: "Download the free 16-preset Arturia JUN-6 V bank.",
    longDescription: [
      "Juno Nocturnes Lite is a free preview of the full Juno Nocturnes preset bank for Arturia JUN-6 V.",
      "It gives you a focused selection of dark ambient pads, drones, sequences, basses, leads, keys, and FX so you can test the nocturnal JUN-6 V sound before getting the full 96-preset bank.",
      "Use it when you want a small, usable JUN-6 V preset set for dark ambient, drone, cinematic, sci-fi, and experimental electronic music."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Arturia JUN-6 V" },
      { label: "Format", value: "JUN-6 V preset bank in .junx format" },
      { label: "Preset count", value: "16 presets" },
      { label: "Categories", value: "5 Pads, 3 Drones, 2 Sequences, 2 Bass, 1 Lead, 1 Keys, 2 FX" },
      { label: "Download size", value: "1.64 MB" },
      { label: "Delivery", value: "ZIP download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Free Gumroad download" }
    ],
    requirements: [
      "Arturia JUN-6 V is required to use these presets.",
      "JUN-6 V 1.6.x or newer is recommended.",
      "The full Juno Nocturnes release expands this Lite pack to 96 presets."
    ]
  },
  "operators-fm8-presets": {
    subtitle: "64 FM8 Presets for Native Instruments FM8",
    shortMeta: "64 presets • 4 MB download • FM8 preset bank",
    ctaLine: "Get the 64-preset FM8 bank.",
    longDescription: [
      "OPERATORS is a 64-preset sound bank for Native Instruments FM8, built around cold digital motion, metallic FM detail, and cinematic atmosphere.",
      "The bank focuses on evolving pads, dark drones, expressive basses, bells, plucks, leads, strings, sweeps, and experimental FX for ambient, cinematic, electronic, industrial, and darker experimental production.",
      "Instead of trying to imitate analog subtractive synths, OPERATORS embraces the character of FM synthesis: glassy harmonics, metallic movement, precise digital textures, and frequency-driven motion."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Native Instruments FM8" },
      { label: "Format", value: "FM8 .nfm8 presets" },
      { label: "Preset count", value: "64 presets" },
      { label: "Download size", value: "4 MB" },
      { label: "Categories", value: "Pads, drones, basses, bells, leads, plucks, sweeps, strings, FX" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Native Instruments FM8 is required to use these presets.",
      "The minimum tested FM8 version is not recorded.",
      "You need a DAW or host that can load FM8, such as Ableton Live, Logic Pro, Cubase, FL Studio, Bitwig Studio, Reaper, or similar.",
      "Use these presets for ambient, cinematic, electronic, industrial, and experimental FM parts."
    ]
  },
  "operators-lite-fm8-presets": {
    subtitle: "Free 16-Preset Native Instruments FM8 Bank from OPERATORS",
    shortMeta: "16 presets • FM8 preset bank • Free download",
    ctaLine: "Download the free 16-preset FM8 bank.",
    longDescription: [
      "OPERATORS Lite is a free 16-preset FM8 bank selected from the full OPERATORS collection.",
      "The Lite version gives you a compact slice of cold digital movement, metallic harmonic detail, dark atmosphere, and cinematic FM sound design.",
      "Use it for ambient, cinematic, industrial, IDM, experimental electronic, and darker soundtrack sessions before moving to the full 64-preset release."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Native Instruments FM8" },
      { label: "Format", value: "FM8 preset bank" },
      { label: "Preset count", value: "16 presets" },
      { label: "Categories", value: "Pads, drones, basses, bells, plucks, sweeps, and FX" },
      { label: "Download size", value: "1.84 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Free Gumroad download" }
    ],
    requirements: [
      "Native Instruments FM8 is required to use these presets.",
      "You need a DAW or host that can load FM8.",
      "The full OPERATORS release expands this Lite pack to 64 FM8 presets."
    ]
  },
  "bioforms-synplant-2-presets": {
    subtitle: "128 evolving presets for organic motion, cinematic atmospheres, and wild textures.",
    shortMeta: "128 presets • Synplant 2 • Seven categories • Includes all 16 Lite sounds",
    ctaLine: "Get the full 128-preset BIOFORMS 2 bank on Gumroad.",
    longDescription: [
      "BIOFORMS 2 explores Synplant 2's organic side with evolving pads and drones, basses, keys, vocal textures, hybrid multis, and abstract sound-design material for ambient, cinematic, and experimental music.",
      "Version 2 adds 93 cinematic, abstract, and wild variations alongside the core sounds, with consistent category naming and refined note response across the new material. Explore, mutate, and re-seed the sounds inside Synplant 2.",
      "The full collection includes all 16 Lite presets plus 112 additional sounds: 128 unique presets, not 144. A preset list, installation readme, and license are included."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Sonic Charge Synplant 2" },
      { label: "Format", value: "128 .synplant preset files in a ZIP" },
      { label: "Categories", value: "15 BASS, 15 DRONE, 22 FX, 14 KEYS, 29 MULTI, 22 PAD, and 11 VOX" },
      { label: "Lite selection", value: "All 16 Lite presets are included in Full" },
      { label: "Extras", value: "Preset list, installation readme, and license" },
      { label: "License", value: "Personal and commercial music, film, game, and client projects; no preset redistribution or resale" }
    ],
    requirements: [
      "Sonic Charge Synplant 2 is required and is not included. These presets do not work with Synplant 1.",
      "Use a Synplant 2-compatible macOS or Windows setup. A minimum tested point version is not recorded."
    ]
  },
  "bioforms-lite-synplant-2-presets": {
    subtitle: "16 free Synplant 2 presets selected from BIOFORMS 2 Full.",
    shortMeta: "16 presets • Synplant 2 • Seven categories • Free subset of BIOFORMS 2",
    ctaLine: "Enter 0 on Gumroad to download free. Contributions are optional.",
    longDescription: [
      "BIOFORMS Lite introduces the bank's organic movement, cinematic atmospheres, and abstract experimental textures with a selection from the core, cinematic, abstract, and wild material.",
      "All 16 Lite presets are also in the full 128-preset bank. Lite is a subset, not an extra expansion for existing Full owners. The ZIP includes a preset list, installation readme, and license."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Sonic Charge Synplant 2" },
      { label: "Format", value: "16 .synplant preset files in a ZIP" },
      { label: "Categories", value: "2 BASS, 2 DRONE, 2 FX, 2 KEYS, 2 MULTI, 3 PAD, and 3 VOX" },
      { label: "Extras", value: "Preset list, ReadMe.txt, and License.txt" },
      { label: "Access", value: "Free on Gumroad; optional contributions" },
      { label: "License", value: "Royalty-free commercial and non-commercial music; no preset redistribution, resale, or inclusion in other preset packs" }
    ],
    requirements: [
      "Sonic Charge Synplant 2 is required and is not included. These presets do not work with Synplant 1.",
      "Use a Synplant 2-compatible macOS or Windows setup. This download is a preset pack, not the instrument itself."
    ]
  },
  "neolith-softube-models-presets": {
    subtitle: "Softube Models Presets for Analog Weight and Cinematic Tension",
    shortMeta: "64 presets • Softube Synth Models • 2.09 MB download",
    ctaLine: "Download the Softube Models preset pack.",
    longDescription: [
      "NEOLITH is a preset pack for Softube Models shaped around analog-forward tone, heavy synth body, and controlled cinematic pressure.",
      "The bank focuses on darker synth beds, low-register melodic material, tension patches, and textured analog movement for cues that need weight without excessive modulation or clutter.",
      "NEOLITH keeps the sound palette deliberate: thick harmonic body, restrained movement, and enough edge to support ambient, cinematic, electronic, and darker soundtrack work."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Softube Models" },
      { label: "Format", value: "Softube Models presets" },
      { label: "Preset count", value: "64 presets" },
      { label: "Download size", value: "2.09 MB" },
      { label: "Focus", value: "Analog weight, cinematic tension, pressure-building synth beds" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "The matching Softube instrument is required: Model 72 for MONOGRIT (20 presets), Model 80 for POLYMOD (24 presets), or Model 84 for CHROMA (20 presets).",
      "The three banks use the native .spt format. The instruments themselves are not included.",
      "Use these presets for dark scoring, pressure beds, electronic production, and cinematic synth layers."
    ]
  },
  "velvet-ruins-vital-presets": {
    subtitle: "256 Dark Experimental Presets for Vital",
    shortMeta: "256 presets • Vital and Vital Free • 7 sound categories",
    ctaLine: "Download the complete 256-preset VELVET RUINS 2 bank.",
    longDescription: [
      "VELVET RUINS 2 is the current 256-preset version of the Vital collection listed as VELVET RUINS on Gumroad. It moves between veiled drones, unstable sequences, cinematic impacts, degraded textures, ritual instruments, experimental drums, and weighty low end.",
      "Every preset includes four functional macros — ATMOS, MOTION, DUST, and SPACE — for immediate variation and performance.",
      "Version 2.0 expands the original 80-preset release with 176 new presets while improving effect efficiency, low-end mono compatibility, velocity response, modulation routing, macro behavior, and output consistency. All 80 original presets remain available for backward compatibility."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Vital" },
      { label: "Format", value: "Vital presets" },
      { label: "Preset count", value: "256 presets" },
      { label: "Included", value: "55 cinematic experiments, 28 basses, 41 sequences, 47 drones and pads, 26 drums, 26 keys and plucks, and 33 SFX and textures" },
      { label: "Performance", value: "ATMOS, MOTION, DUST, and SPACE macros on every preset" },
      { label: "Extras", value: "Installation guide and commercial-use license" },
      { label: "Focus", value: "Dark ambient, cinematic, industrial, experimental electronic, horror, game audio, and soundtrack work" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial projects; no attribution required; preset redistribution prohibited" },
      { label: "Guarantee", value: "30-day money-back guarantee through Gumroad" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Vital or Vital Free is required to use these presets.",
      "The bank works on macOS and Windows in a DAW or host that can load Vital.",
      "No external samples are required."
    ]
  },
  "black-arcology-pigments-presets": {
    subtitle: "128 Arturia Pigments Presets for Industrial Cinematic Sound Design",
    shortMeta: "128 presets • Pigments preset bank • Industrial drones, keys, textures, FX",
    ctaLine: "Download the full 128-preset Pigments bank.",
    longDescription: [
      "BLACK ARCOLOGY is a 128-preset Arturia Pigments collection built for industrial pressure, evolving tension, and character-driven synthetic tone.",
      "The bank is organized around drones, industrial textures, melodic keys, and FX/noise patches for dark ambient, industrial, cinematic, techno, experimental, trailer, and game-audio work.",
      "Expect mechanical movement, noir harmony, broken digital edges, and spatial pressure."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Arturia Pigments" },
      { label: "Format", value: "Pigments .pgtx preset bank" },
      { label: "Preset count", value: "128 presets" },
      { label: "Categories", value: "Drones, industrial textures, melodic keys, FX and noise" },
      { label: "Download size", value: "415 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Arturia Pigments is required to use these presets.",
      "Use a DAW or host that can load Pigments, such as Ableton Live, Logic Pro, Cubase, FL Studio, Bitwig Studio, Reaper, or similar.",
      "Import the included Pigments preset file through the Pigments preset browser. The minimum tested Pigments version is not recorded."
    ]
  },
  "monolush-fabfilter-one-presets": {
    subtitle: "132 FabFilter One Presets for Warm Mono Bass and Lead Sounds",
    shortMeta: "132 patches • FabFilter One presets • Warm mono synth tone",
    ctaLine: "Download the 132-patch FabFilter One bank.",
    longDescription: [
      "MONOLUSH is a FabFilter One preset pack focused on warm mono synth tone, basses, leads, and simple tonal layers.",
      "The bank keeps the scope narrow: stable mono lines, clear low-mid presence, and sounds that sit quickly in an arrangement.",
      "Use it when you need a compact mono palette instead of a broad utility bank."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "FabFilter One" },
      { label: "Format", value: "FabFilter One presets" },
      { label: "Preset count", value: "132 patches" },
      { label: "Focus", value: "Warm basses, focused leads, simple tonal layers" },
      { label: "Download size", value: "588 KB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "FabFilter One is required; these presets are not for FabFilter Twin.",
      "You need a DAW or host that can load FabFilter One.",
      "Use these presets for basses, leads, and simple melodic layers."
    ]
  },
  "dirty-model-moog-model-d-presets": {
    subtitle: "64 Moog Model D Presets for Driven Bass, Grit, and Analog Weight",
    shortMeta: "64 patches • Moog Model D presets • Audio demo included",
    ctaLine: "Download the 64-patch Moog Model D bank.",
    longDescription: [
      "DIRTY MODEL is a Moog Model D preset pack focused on driven basses, analog grit, and darker low-end tone.",
      "The bank is shaped for heavy bass pressure, rougher mono leads, and low-register movement that keeps note definition intact before extra processing.",
      "DIRTY MODEL leans into the Model D character directly: drive, weight, body, and raw analog movement for electronic, industrial, cinematic, and darker production work."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Moog Model D" },
      { label: "Format", value: "Moog Model D .mdb bank" },
      { label: "Preset count", value: "64 patches" },
      { label: "Focus", value: "Driven basses, analog grit, darker mono tone" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "3.79 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "The Moog Minimoog Model D software app for iOS or macOS is required and is not included.",
      "This bank is not for Windows, hardware, or other Model D emulations. The minimum tested app version is not recorded.",
      "Use these presets for basses, leads, low-end pressure, and darker synth lines."
    ]
  },
  "zephyr-animoog-z-presets": {
    subtitle: "96 Animoog Z Presets for Airy Motion and Melodic Drift",
    shortMeta: "96 patches • Animoog Z presets • Audio demo included",
    ctaLine: "Download the 96-patch Animoog Z bank.",
    longDescription: [
      "ZEPHYR is a Moog Animoog Z preset pack built for airy movement, melodic motion, and layered atmosphere.",
      "The collection focuses on lighter harmonic drift, soft internal motion, and layer-friendly material that can lift a track without crowding it.",
      "ZEPHYR works best when you need open movement, melodic shimmer, and atmosphere that stays active but does not add dense low-end pressure."
    ],
    specifications: [
      { label: "Product type", value: "Preset bank" },
      { label: "Synth", value: "Moog Animoog Z" },
      { label: "Format", value: "Animoog Z .anp presets" },
      { label: "Preset count", value: "96 patches" },
      { label: "Focus", value: "Airy melodic movement, soft motion, layered atmosphere" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "2.4 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "The Moog Animoog Z app for iOS or macOS is required and is not included.",
      "These presets are not for Windows. The minimum tested app version is not recorded.",
      "Use these presets for melodic motion in ambient, electronic, cinematic, and atmospheric tracks."
    ]
  },
  "sfxs-2-sound-effects": {
    subtitle: "WAV Sound Effects for Creative Accents and Cinematic Transitions",
    shortMeta: "34 sound effects • 24-bit WAV • 116 MB download",
    ctaLine: "Download the creative sound-effects collection.",
    longDescription: [
      "SFXS 2 is a focused sound-effects collection built for creative accents, cinematic transitions, and small design details that add motion quickly.",
      "The pack covers edits, intros, scene movement, punctuation points, and layered production moments where one sharp design sound is enough.",
      "It is compact enough to browse quickly when you need a transition or accent."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "24-bit WAV samples" },
      { label: "Sound count", value: "34 original sound effects" },
      { label: "Sample rate / channels", value: "44.1 kHz stereo" },
      { label: "Duration", value: "Approximately 4.42–31.50 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Sound effects, transitions, accents, design details" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "116 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, video editor, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for cinematic accents, transitions, edits, layers, and small production details."
    ]
  },
  "noize-2-noise-textures": {
    subtitle: "WAV Noise Textures and FX for Abstract Sound Design",
    shortMeta: "32 sounds • 24-bit WAV • 103 MB download",
    ctaLine: "Download the experimental noise texture collection.",
    longDescription: [
      "NOIZE 2 is an experimental noise and FX collection built for abstract layers, glitch detail, unstable motion, and texture shaping.",
      "The material sits under cleaner arrangements as roughness, tension, broken movement, and synthetic edge.",
      "NOIZE 2 is less about traditional musical parts and more about texture: noise beds, fractured details, and unstable sound-design material for electronic, cinematic, and experimental work."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "24-bit WAV samples" },
      { label: "Sound count", value: "32 sounds" },
      { label: "Sample rate / channels", value: "44.1 kHz stereo" },
      { label: "Duration", value: "Approximately 3.62–28.23 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Noise textures, glitch layers, abstract FX" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "103 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for abstract texture, noise layers, glitch detail, and unstable movement."
    ]
  },
  "enigma-2-cinematic-atmospheres": {
    subtitle: "WAV Cinematic Atmospheres for Mystery, Suspense, and Dark Beds",
    shortMeta: "12 sounds • 24-bit WAV • 76.2 MB download",
    ctaLine: "Download the cinematic atmosphere collection.",
    longDescription: [
      "ENIGMA 2 is a cinematic atmosphere collection focused on dark tension beds, restrained mystery, and slow-building ambiguity.",
      "The pack covers suspense beds, darker ambience, and subtle movement that leaves room for other elements.",
      "ENIGMA 2 sits between ambient texture and overt horror material for film, trailer, game audio, ambient, and experimental production."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "24-bit WAV samples" },
      { label: "Sound count", value: "12 sounds" },
      { label: "Sample rate / channels", value: "44.1 kHz stereo" },
      { label: "Duration", value: "Approximately 12.97–36.65 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Mystery, suspense beds, dark cinematic ambience" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "76.2 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, video editor, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for cinematic beds, suspense cues, ambient layers, and darker atmosphere."
    ]
  },
  "bleeps-2-percussion-sounds": {
    subtitle: "WAV Percussion Sounds for Synthetic One-Shots and Rhythm Accents",
    shortMeta: "44 sounds • 16/24-bit WAV • 5.15 MB download",
    ctaLine: "Download the experimental percussion collection.",
    longDescription: [
      "BLEEPS 2 is an experimental percussion sample pack built for strange rhythm accents, synthetic one-shots, and sharper percussive detail.",
      "The collection works best as a detail library: unusual hits, design accents, and rhythmic punctuation that can cut through when standard percussion feels too familiar.",
      "BLEEPS 2 is not a full drum toolkit. It is a compact source of synthetic bite and odd percussive movement for electronic and experimental work."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "Stereo WAV samples" },
      { label: "Sound count", value: "44 sounds" },
      { label: "Sample rate", value: "44.1 kHz" },
      { label: "Bit depth", value: "43 files at 24-bit PCM; 1 at 16-bit PCM" },
      { label: "Duration", value: "Approximately 0.04–1.01 seconds per file" },
      { label: "Use", value: "Short percussion one-shots; not a tempo-labelled drum-loop pack" },
      { label: "Focus", value: "Experimental percussion, one-shots, rhythmic FX" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "5.15 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, drum rack, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for rhythm programming, synthetic percussion layers, transitions, and sharp design accents."
    ]
  },
  "space-2-atmospheres-textures": {
    subtitle: "WAV Space Atmospheres and Textures for Sci-Fi Ambience",
    shortMeta: "10 sounds • 24-bit WAV • 89.8 MB download",
    ctaLine: "Download the space atmosphere collection.",
    longDescription: [
      "SPACE 2 is an atmosphere and texture library shaped for sci-fi ambience, distant environments, and suspended motion.",
      "The pack focuses on wide environmental beds, softer atmospheric movement, and space-inspired textures that can make a scene or track feel larger.",
      "SPACE 2 works when you need distance, width, and suspended tone rather than dense foreground design or aggressive impacts."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "24-bit WAV samples" },
      { label: "Sound count", value: "10 sounds" },
      { label: "Sample rate / channels", value: "44.1 kHz stereo" },
      { label: "Duration", value: "Approximately 11.11–79.16 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Sci-fi ambience, distant environments, suspended textures" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "89.8 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, video editor, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for sci-fi ambience, environmental beds, ambient production, and cinematic background texture."
    ]
  },
  "tectonic-2-dark-subs-textures": {
    subtitle: "WAV Dark Subs and Underground Textures for Low-End Pressure",
    shortMeta: "7 sounds • 16/24-bit WAV • 94.9 MB download",
    ctaLine: "Download the dark subs and texture collection.",
    longDescription: [
      "TECTONIC 2 is a dark subs and underground texture collection focused on low-end pressure, subterranean atmosphere, and cinematic heaviness.",
      "The material is designed to support cues before melodic detail appears: rumbling beds, low-register texture, pressure layers, and heavier underground movement.",
      "TECTONIC 2 adds weight and tension without turning into a busy foreground element."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "Stereo WAV samples" },
      { label: "Sound count", value: "7 sounds" },
      { label: "Sample rate", value: "44.1 kHz" },
      { label: "Bit depth", value: "6 files at 24-bit PCM; 1 at 16-bit PCM" },
      { label: "Duration", value: "Approximately 27.97–105.49 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Dark subs, low-end pressure, subterranean textures" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "94.9 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use appropriate monitoring when working with low-frequency material. These sounds fit pressure beds, cinematic weight, and underground texture layers."
    ]
  },
  "horror-2-cinematic-textures": {
    subtitle: "WAV Horror Textures for Stingers, Uneasy Drones, and Threat Cues",
    shortMeta: "8 sounds • Mixed-format stereo WAV • 86.2 MB download",
    ctaLine: "Download the cinematic horror texture collection.",
    longDescription: [
      "HORROR 2 is a cinematic horror texture collection focused on uneasy drones, threat cues, stingers, and darker atmosphere.",
      "The pack covers tension gestures, scene punctuation, and atmospheric unease when subtle ambience is not enough.",
      "HORROR 2 works for film, game audio, trailer, dark ambient, experimental, and sound-design contexts where threat and psychological pressure need to appear quickly."
    ],
    specifications: [
      { label: "Product type", value: "Sample collection" },
      { label: "Format", value: "Stereo WAV samples" },
      { label: "Sound count", value: "8 sounds" },
      { label: "Sample rate", value: "7 files at 44.1 kHz; 1 at 48 kHz" },
      { label: "Bit depth", value: "7 files at 24-bit PCM; 1 at 32-bit float" },
      { label: "Duration", value: "Approximately 10.78–80.35 seconds per file" },
      { label: "Use", value: "Standalone textures and FX; not advertised as seamless loops or a BPM/key-labelled loop set" },
      { label: "Focus", value: "Uneasy drones, stingers, threat cues, dark atmosphere" },
      { label: "Audio demo", value: "Included" },
      { label: "Download size", value: "86.2 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Use any DAW, sampler, video editor, or audio editor that can import WAV audio.",
      "No specific synth plugin is required.",
      "Use these sounds for horror scoring, darker cinematic cues, threat layers, stingers, and uneasy atmosphere."
    ]
  },
  "velvet-ruins-lite-vital-presets": {
    subtitle: "32 Free Dark Ambient Presets for Vital",
    shortMeta: "32 presets • Vital and Vital Free • Free download",
    ctaLine: "Download the free 32-preset Vital bank.",
    longDescription: [
      "VELVET RUINS Lite is a free 32-preset introduction to the dark cinematic world of VELVET RUINS 2.",
      "The bank includes 8 cinematic experiments, 8 dark sequences, 10 drones and pads, and 6 SFX and textures, with no external samples required.",
      "Every preset includes four functional macros — ATMOS, MOTION, DUST, and SPACE — for immediate variation and performance."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Vital" },
      { label: "Format", value: "Vital presets" },
      { label: "Preset count", value: "32 presets" },
      { label: "Included", value: "8 cinematic experiments, 8 dark sequences, 10 drones and pads, and 6 SFX and textures" },
      { label: "Performance", value: "ATMOS, MOTION, DUST, and SPACE macros on every preset" },
      { label: "Focus", value: "Dark ambient, cinematic experiments, unstable sequences, veiled pads, and textured sound design" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Free Gumroad download" }
    ],
    requirements: [
      "Vital or Vital Free is required to use these presets.",
      "The bank works on macOS and Windows in a DAW or host that can load Vital.",
      "No external samples are required."
    ]
  },
  "black-arcology-lite-pigments-presets": {
    subtitle: "Free 32-Preset Arturia Pigments Bank from BLACK ARCOLOGY",
    shortMeta: "32 presets • Pigments preset bank • Free download",
    ctaLine: "Download the free 32-preset Pigments bank.",
    longDescription: [
      "BLACK ARCOLOGY Lite is a free 32-preset Arturia Pigments bank that introduces the darker industrial tone of the full BLACK ARCOLOGY release.",
      "The free version includes drones, industrial textures, melodic keys, and FX/noise presets from the same darker Pigments palette.",
      "Use it for dark, cinematic, industrial material before moving to the full 128-preset collection."
    ],
    specifications: [
      { label: "Product type", value: "Free preset bank" },
      { label: "Synth", value: "Arturia Pigments" },
      { label: "Format", value: "Pigments preset bank" },
      { label: "Preset count", value: "32 presets" },
      { label: "Categories", value: "Drones, industrial textures, melodic keys, FX and noise" },
      { label: "Download size", value: "113 MB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Free Gumroad download" }
    ],
    requirements: [
      "Arturia Pigments is required to use these presets.",
      "Use a DAW or host that can load Pigments.",
      "The latest Pigments version is recommended. The full BLACK ARCOLOGY release expands this Lite pack to 128 presets."
    ]
  },
  "abyss-pro-53-presets": {
    subtitle: "Free Dark Ambient PRO-53 Presets from the Kreativ Sound Archive",
    shortMeta: "256 sounds • PRO-53 presets • Legacy archive",
    ctaLine: "Download the free legacy PRO-53 preset archive.",
    longDescription: [
      "UPDATED: ABYSS v3.3 adds 43 new presets for a total of 256 sounds, with matching native and FXB banks and refreshed PRO-53-inspired artwork.",
      "ABYSS is a free collection of 256 distinct presets for PRO-53, focused on dark ambient pads, drones, analog textures, effects, leads, and basses.",
      "Version 3.3 includes 43 additions: 14 pads, 12 drones, 9 effects, 5 leads, and 3 basses. The individual presets and both included banks contain the same collection in the same order.",
      "ABYSS remains useful if you still work with PRO-53 or want older dark ambient presets from the archive."
    ],
    specifications: [
      { label: "Product type", value: "Legacy preset archive" },
      { label: "Version", value: "3.3" },
      { label: "Synth", value: "Native Instruments PRO-53" },
      { label: "Format", value: "P5P presets, P5A native bank, FXB bank" },
      { label: "Preset count", value: "256 sounds" },
      { label: "Focus", value: "Dark ambient presets and archive atmospheres" },
      { label: "Download size", value: "518 KB" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "Native Instruments PRO-53 is required to use these presets.",
      "PRO-53 is legacy software, so compatibility depends on your operating system, plugin format, and host setup.",
      "This release is an archive download."
    ]
  },
  "the-black-angel-refill": {
    subtitle: "Reason ReFill Archive from the First Kreativ Sound Release",
    shortMeta: "101 NNXT + 102 REX2 • Reason ReFill • Archive entry",
    longDescription: [
      "The Black Angel is an archive-only Reason ReFill and the first product release in the Kreativ Sound catalog history.",
      "The release is built around classic Prophet V material and older Reason-centered production.",
      "This page remains online as an archive note for the early catalog."
    ],
    specifications: [
      { label: "Product type", value: "Legacy archive" },
      { label: "Platform", value: "Reason" },
      { label: "Format", value: "Reason ReFill" },
      { label: "Content", value: "101 NNXT + 102 REX2" },
      { label: "Focus", value: "Classic Prophet V material and archive Reason production" },
      { label: "Delivery", value: "Archive reference" },
      { label: "Checkout", value: "Not currently sold" }
    ],
    requirements: [
      "Reason with ReFill support is required to use the original archive material.",
      "Compatibility depends on the Reason version and operating system used.",
      "This page is an archive reference rather than an active checkout page."
    ]
  },
  "daft-plasticz-presets": {
    subtitle: "128 free reFX PlastiCZ presets: lo-fi tones, digital textures, and ambient character.",
    shortMeta: "128 presets • reFX PlastiCZ • 1.2 MB v1.1 download • Free legacy archive",
    ctaLine: "Download the free reFX PlastiCZ preset archive.",
    longDescription: [
      "DAFT v1.1 expands the free reFX PlastiCZ collection to 128 presets, including 26 new variations.",
      "The original sounds have received level and naming adjustments; the original 102-sound bank is included as a backup.",
      "Explore lo-fi keys, synth basses, leads, pads and digital textures."
    ],
    specifications: [
      { label: "Product type", value: "Legacy preset archive" },
      { label: "Synth", value: "reFX PlastiCZ" },
      { label: "Format", value: "reFX PlastiCZ presets" },
      { label: "Preset count", value: "128 presets" },
      { label: "Download size", value: "1.2 MB (v1.1 ZIP)" },
      { label: "Price", value: "Free" },
      { label: "Focus", value: "Plastic synthetic textures and older sound-design experiments" },
      { label: "Delivery", value: "Digital download" },
      { label: "License", value: "Personal and commercial music production use" },
      { label: "Checkout", value: "Gumroad" }
    ],
    requirements: [
      "reFX PlastiCZ is required and is not included. This is a discontinued legacy instrument.",
      "Compatibility may depend on older software versions, plugin formats, or operating systems.",
      "This release is a legacy archive download."
    ]
  }
} satisfies Record<string, ProductLandingCopy>;
