import { burnshaperOffer } from "./plugin-offers.ts";

export type ProductCategory = "Bundle" | "Tools" | "Presets" | "Samples" | "Loops" | "Free" | "Legacy";
export type ProductStatus = "available" | "comingSoon" | "free" | "archive";

export type ProductDemo = {
  label: string;
  src: string;
  type?: string;
};

export type ProductAction = {
  label: string;
  url: string;
};

export type Product = {
  title: string;
  category: ProductCategory;
  status: ProductStatus;
  featuredRank?: number;
  url?: string;
  detailsUrl?: string;
  appUrl?: string;
  badge?: string;
  extraAction?: ProductAction;
  thumbnail?: string;
  coverImage?: string;
  homeImage?: string;
  homeImageSrcSet?: string;
  format: string;
  count: string;
  useCase: string;
  price?: string;
  priceAmount?: number;
  priceCurrency?: string;
  priceValidUntil?: string;
  demo?: ProductDemo;
  soundCloudUrl?: string;
};

const standardSoundPackPrice = {
  price: "9.95 USD",
  priceAmount: 9.95,
  priceCurrency: "USD"
} satisfies Pick<Product, "price" | "priceAmount" | "priceCurrency">;

export const products: Product[] = [
  {
    title: "KS BurnShaper — Creative Multiband Distortion",
    category: "Tools",
    status: "available",
    featuredRank: 1,
    url: "https://kreativ.gumroad.com/l/ks-burnshaper",
    detailsUrl: "/plugins/burnshaper",
    badge: "New",
    thumbnail: "/assets/thumbs/burnshaper.webp",
    coverImage: "/assets/thumbs/burnshaper-interface.webp",
    homeImage: "/assets/thumbs/burnshaper-interface.webp",
    format: "macOS AU/VST3 + Windows x64 VST3",
    count: "144 factory presets",
    useCase: "Three-band distortion, editable A/B curves, resonant filters, and Afterburn for drums, bass, synths, and sound design",
    price: burnshaperOffer.price,
    priceAmount: burnshaperOffer.priceAmount,
    priceCurrency: burnshaperOffer.priceCurrency,
    priceValidUntil: burnshaperOffer.priceValidUntil
  },
  {
    title: "KS Ghostform — Free Evolving Drone & String Synth",
    category: "Tools",
    status: "free",
    featuredRank: 6,
    url: "https://kreativ.gumroad.com/l/ks-ghostform",
    detailsUrl: "/plugins/ghostform",
    badge: "Free plugin",
    thumbnail: "/assets/thumbs/ghostform.png",
    coverImage: "/assets/thumbs/ghostform-interface.png",
    homeImage: "/assets/thumbs/ghostform.png",
    format: "macOS AU/VST3 + Windows VST3",
    count: "144 factory presets",
    useCase: "Evolving drones, strings, slow harmonic motion, cinematic beds, and textured ambient sound design"
  },
  {
    title: "Kreativ Kollection V2",
    category: "Bundle",
    status: "available",
    featuredRank: 2,
    url: "https://kreativ.gumroad.com/l/kreativ-kollection",
    detailsUrl: "/sounds/kreativ-kollection-v2",
    badge: "Flagship",
    thumbnail: "/assets/thumbs/kreativ-kollection-v2-holiday.webp",
    coverImage: "/assets/thumbs/kreativ-kollection-v2-cover-greeting.webp",
    homeImage: "/assets/thumbs/kreativ-kollection-v2-cover-greeting.webp",
    format: "Preset banks, WAV libraries and creative tools",
    count: "28 products",
    useCase: "14 preset banks, 12 WAV libraries and two creative tools for atmospheric and experimental production",
    price: "59.95 USD",
    priceAmount: 59.95,
    priceCurrency: "USD"
  },
  {
    title: "Legacy Loops Collection - Five WAV Packs",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/ooyvu",
    detailsUrl: "/sounds/legacy-loops-collection",
    thumbnail: "/assets/thumbs/legacy-loops.webp",
    coverImage: "/assets/thumbs/legacy-loops.webp",
    format: "44.1 kHz PCM WAV",
    count: "579 WAV files",
    useCase: "Five loop packs for acid basslines, electronic drums, synth sequences, lo-fi textures, and atmospheric layers",
    price: "9.95 USD",
    priceAmount: 9.95,
    priceCurrency: "USD"
  },
  {
    title: "Acid Legacy - 303-Style Bassline Loops",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/zsrpeg",
    detailsUrl: "/sounds/acid-legacy",
    thumbnail: "/assets/thumbs/acid-legacy.webp",
    coverImage: "/assets/thumbs/acid-legacy.webp",
    format: "44.1 kHz PCM WAV",
    count: "111 WAV files",
    useCase: "303-style bassline loops and resonant electronic phrases",
    price: "3.95 USD",
    priceAmount: 3.95,
    priceCurrency: "USD"
  },
  {
    title: "Circuit Legacy - Electronic Drum Loops",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/ggmvay",
    detailsUrl: "/sounds/circuit-legacy",
    thumbnail: "/assets/thumbs/circuit-legacy.webp",
    coverImage: "/assets/thumbs/circuit-legacy.webp",
    format: "44.1 kHz PCM WAV",
    count: "144 WAV files",
    useCase: "Electronic drum grooves and rhythmic loops",
    price: "3.95 USD",
    priceAmount: 3.95,
    priceCurrency: "USD"
  },
  {
    title: "Pulse Legacy - Synth Sequences & Arpeggios",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/aenqyb",
    detailsUrl: "/sounds/pulse-legacy",
    thumbnail: "/assets/thumbs/pulse-legacy.webp",
    coverImage: "/assets/thumbs/pulse-legacy.webp",
    format: "44.1 kHz PCM WAV",
    count: "186 WAV files",
    useCase: "Synth sequences, arpeggios, and rhythmic phrases",
    price: "3.95 USD",
    priceAmount: 3.95,
    priceCurrency: "USD"
  },
  {
    title: "Rust Legacy - Lo-Fi & Experimental Loops",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/cwefkn",
    detailsUrl: "/sounds/rust-legacy",
    thumbnail: "/assets/thumbs/rust-legacy.webp",
    coverImage: "/assets/thumbs/rust-legacy.webp",
    format: "44.1 kHz PCM WAV",
    count: "81 WAV files",
    useCase: "Lo-fi and experimental loops with rough texture",
    price: "3.95 USD",
    priceAmount: 3.95,
    priceCurrency: "USD"
  },
  {
    title: "Haze Legacy - Atmospheric Loops",
    category: "Loops",
    status: "available",
    url: "https://kreativ.gumroad.com/l/uuzafc",
    detailsUrl: "/sounds/haze-legacy",
    thumbnail: "/assets/thumbs/haze-legacy.webp",
    coverImage: "/assets/thumbs/haze-legacy.webp",
    format: "44.1 kHz PCM WAV",
    count: "57 WAV files",
    useCase: "Atmospheric loops, ambient textures, and sound effects",
    price: "3.95 USD",
    priceAmount: 3.95,
    priceCurrency: "USD"
  },
  {
    title: "Preset Mutator Free - Synth Preset Generator",
    category: "Tools",
    status: "free",
    featuredRank: 4,
    detailsUrl: "/sounds/preset-mutator",
    appUrl: "/preset-mutator/",
    badge: "Free tool",
    extraAction: {
      label: "Open Tool",
      url: "/preset-mutator/"
    },
    thumbnail: "/assets/thumbs/preset-mutator.webp",
    coverImage: "/assets/thumbs/preset-mutator.webp",
    homeImage: "/assets/home/preset-mutator-720.webp",
    homeImageSrcSet: "/assets/home/preset-mutator-480.webp 480w, /assets/home/preset-mutator-720.webp 720w",
    format: "Free browser tool",
    count: "3 variants per run",
    useCase: "Local-first preset starts for Vital, Serum 2, Pigments, and Surge XT"
  },
  {
    title: "BRUTUS - Atmospheric Presets for impOSCar 2 & 3",
    category: "Presets", status: "available",
    url: "https://kreativ.gumroad.com/l/brutus-imposcar-presets",
    detailsUrl: "/sounds/brutus-imposcar-presets",
    thumbnail: "/assets/thumbs/brutus.jpg", coverImage: "/assets/thumbs/brutus.jpg",
    format: "GForce impOSCar 2 and 3 presets", count: "134 impOSCar 3 / 132 impOSCar 2 files",
    useCase: "Atmospheric basses, leads, pads, drones, arpeggios, and effects",
    ...standardSoundPackPrice,
    extraAction: { label: "Try Lite", url: "/sounds/brutus-lite-imposcar-presets" }
  },
  {
    title: "STRANGE SIGNALS - 122 Sylenth1 Presets",
    category: "Presets", status: "available",
    url: "https://kreativ.gumroad.com/l/strange-signals-sylenth1-presets",
    detailsUrl: "/sounds/strange-signals-sylenth1-presets",
    thumbnail: "/assets/thumbs/strange-signals.jpg", coverImage: "/assets/thumbs/strange-signals.jpg",
    format: "LennarDigital Sylenth1 FXB bank", count: "122 presets",
    useCase: "Evolving textures, drones, sequences, and unusual effects",
    ...standardSoundPackPrice,
    extraAction: { label: "Try Lite", url: "/sounds/strange-signals-lite-sylenth1-presets" }
  },
  {
    title: "BRUTUS Lite - 16 Free impOSCar 2 & 3 Sounds",
    category: "Free", status: "free",
    url: "https://kreativ.gumroad.com/l/brutus-lite-imposcar-presets",
    detailsUrl: "/sounds/brutus-lite-imposcar-presets",
    thumbnail: "/assets/thumbs/brutus-lite.jpg", coverImage: "/assets/thumbs/brutus-lite.jpg",
    format: "GForce impOSCar 2 and 3 presets", count: "16 sounds per instrument",
    useCase: "Free atmospheric basses, arpeggios, pads, and drones",
    extraAction: { label: "Full Bank", url: "/sounds/brutus-imposcar-presets" }
  },
  {
    title: "STRANGE SIGNALS Lite - 16 Free Sylenth1 Presets",
    category: "Free", status: "free",
    url: "https://kreativ.gumroad.com/l/strange-signals-free-sylenth1-presets",
    detailsUrl: "/sounds/strange-signals-lite-sylenth1-presets",
    thumbnail: "/assets/thumbs/strange-signals-lite.jpg", coverImage: "/assets/thumbs/strange-signals-lite.jpg",
    format: "LennarDigital Sylenth1 FXB bank", count: "16 presets",
    useCase: "A free selection of atmospheric and experimental Sylenth1 sounds",
    extraAction: { label: "Full Bank", url: "/sounds/strange-signals-sylenth1-presets" }
  },
  {
    title: "SURGICAL CZ - 132 Free Surge XT Presets",
    category: "Free", status: "free",
    url: "https://kreativ.gumroad.com/l/surgical-cz-surge-xt-presets",
    detailsUrl: "/sounds/surgical-cz-surge-xt-presets",
    thumbnail: "/assets/thumbs/surgical-cz.jpg", coverImage: "/assets/thumbs/surgical-cz.jpg",
    format: "Surge XT presets", count: "132 presets",
    useCase: "CZ-inspired digital basses, leads, keys, pads, and textures"
  },
  {
    title: "ABYSS: Penumbra - 256 Dark Ambient Presets for Arturia Prophet-5 V",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/abyss-penumbra",
    detailsUrl: "/sounds/abyss-penumbra-prophet-5-v-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/abyss-penumbra-thumb.webp",
    coverImage: "/assets/thumbs/abyss-penumbra-cover.webp",
    extraAction: { label: "Try Lite", url: "/sounds/abyss-penumbra-lite-prophet-5-v-presets" },
    format: "Arturia Prophet-5 V bank (.pro5x)",
    count: "256 presets",
    useCase: "Evolving pads and drones, dry basses and keys, animated arpeggios, and cinematic effects",
    demo: {
      label: "Hear 10 Penumbra Full presets (1:07)",
      src: "/assets/audio/abyss-penumbra-full-preview.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "ABYSS: Penumbra Lite - 32 Free Presets for Arturia Prophet-5 V",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/abyss-penumbra-lite",
    detailsUrl: "/sounds/abyss-penumbra-lite-prophet-5-v-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/abyss-penumbra-lite-thumb.webp",
    coverImage: "/assets/thumbs/abyss-penumbra-lite-cover.webp",
    extraAction: { label: "Full Bank", url: "/sounds/abyss-penumbra-prophet-5-v-presets" },
    format: "Arturia Prophet-5 V bank (.pro5x)",
    count: "32 presets",
    useCase: "A free dark ambient selection spanning all 11 sound types from Penumbra Full",
    demo: {
      label: "Hear eight Penumbra Lite presets (0:54)",
      src: "/assets/audio/abyss-penumbra-lite-preview.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "OBSIDIAN - 128 Dark Cinematic Presets for Serum 2",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/obsidian-serum-2-presets",
    detailsUrl: "/sounds/obsidian-serum-2-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/obsidian-serum-2-presets-thumb.webp",
    coverImage: "/assets/thumbs/obsidian-serum-2-presets-cover.webp",
    extraAction: { label: "Try Lite", url: "/sounds/obsidian-lite-serum-2-presets" },
    format: "Xfer Serum 2 presets",
    count: "128 presets",
    useCase: "Dark cinematic drones, spacious pads, fractured leads, and rhythmic sequences"
  },
  {
    title: "ANALOG DRIFT - 256 Presets for Arturia Mini V2, V3 & V4",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/analog-drift-mini-v-presets",
    detailsUrl: "/sounds/analog-drift-mini-v-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/analog-drift-mini-v-presets-thumb.webp",
    coverImage: "/assets/thumbs/analog-drift-mini-v-presets-cover.webp",
    extraAction: { label: "Try Lite", url: "/sounds/analog-drift-lite-mini-v-presets" },
    format: "Arturia Mini V2 / V3 / V4 banks",
    count: "256 presets per edition",
    useCase: "Deep basses, animated sequences, warm pads, and experimental vintage textures"
  },
  {
    title: "OBSIDIAN Lite - 32 Free Serum 2 Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/obsidian-lite-serum-2-presets",
    detailsUrl: "/sounds/obsidian-lite-serum-2-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/obsidian-lite-serum-2-presets-thumb.webp",
    coverImage: "/assets/thumbs/obsidian-lite-serum-2-presets-cover.webp",
    format: "Xfer Serum 2 presets",
    count: "32 presets",
    useCase: "A free dark cinematic selection included in the full OBSIDIAN bank",
    extraAction: { label: "Full Bank", url: "/sounds/obsidian-serum-2-presets" }
  },
  {
    title: "ANALOG DRIFT Lite - 32 Free Arturia Mini V Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/analog-drift-lite-mini-v-presets",
    detailsUrl: "/sounds/analog-drift-lite-mini-v-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/analog-drift-lite-mini-v-presets-thumb.webp",
    coverImage: "/assets/thumbs/analog-drift-lite-mini-v-presets-cover.webp",
    format: "Arturia Mini V2 / V3 / V4 banks",
    count: "32 presets per edition",
    useCase: "Eight basses, eight sequences, eight pads, and eight effects from the full collection",
    extraAction: { label: "Full Bank", url: "/sounds/analog-drift-mini-v-presets" }
  },
  {
    title: "Callisto Drift - 128 Arturia Jup-8 V4 Presets",
    category: "Presets",
    status: "available",
    featuredRank: 3,
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/callisto-drift-jup-8-v4-presets",
    detailsUrl: "/sounds/callisto-drift-jup-8-v4-presets",
    badge: "New",
    extraAction: {
      label: "Try Lite",
      url: "/sounds/callisto-drift-lite-jup-8-v4-presets"
    },
    thumbnail: "/assets/thumbs/callisto-drift-thumb.webp",
    coverImage: "/assets/thumbs/callisto-drift.webp",
    homeImage: "/assets/home/callisto-drift-720.webp",
    homeImageSrcSet: "/assets/home/callisto-drift-480.webp 480w, /assets/home/callisto-drift-720.webp 720w",
    format: "Arturia Jup-8 V4 presets",
    count: "128 presets",
    useCase: "Cold pads, dark sequences, pressure-heavy basses, and expressive leads"
  },
  {
    title: "JUNO NOCTURNES - 96 Arturia JUN-6 V Presets",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/juno-nocturnes",
    detailsUrl: "/sounds/juno-nocturnes-jun-6-v-presets",
    extraAction: {
      label: "Try Lite",
      url: "/sounds/juno-nocturnes-lite-jun-6-v-presets"
    },
    thumbnail: "/assets/thumbs/juno-nocturnes-thumb.webp",
    coverImage: "/assets/thumbs/juno-nocturnes.webp",
    homeImage: "/assets/home/juno-nocturnes-720.webp",
    homeImageSrcSet: "/assets/home/juno-nocturnes-480.webp 480w, /assets/home/juno-nocturnes-720.webp 720w",
    format: "Arturia JUN-6 V presets",
    count: "96 presets",
    useCase: "Dark ambient pads, drones, sequences, basses, leads, keys, and FX"
  },
  {
    title: "OPERATORS - Atmos & Motion for Native Instruments FM8",
    category: "Presets",
    status: "available",
    featuredRank: 5,
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/operators-fm8-sounds",
    detailsUrl: "/sounds/operators-fm8-presets",
    extraAction: {
      label: "Try Lite",
      url: "/sounds/operators-lite-fm8-presets"
    },
    thumbnail: "/assets/thumbs/operators-fm8-thumb.webp",
    coverImage: "/assets/thumbs/operators-fm8.webp",
    homeImage: "/assets/home/operators-fm8-720.webp",
    homeImageSrcSet: "/assets/home/operators-fm8-480.webp 480w, /assets/home/operators-fm8-720.webp 720w",
    format: "FM8 presets",
    count: "64 presets",
    useCase: "Atmospheric motion and digital FM textures"
  },
  {
    title: "BLACK ARCOLOGY - Industrial Presets for Pigments",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/black-arcology-industrial-presets-for-pigments",
    detailsUrl: "/sounds/black-arcology-pigments-presets",
    thumbnail: "/assets/thumbs/black-arcology-thumb.png",
    coverImage: "/assets/thumbs/black-arcology.webp",
    extraAction: {
      label: "Try Lite",
      url: "/sounds/black-arcology-lite-pigments-presets"
    },
    format: "Pigments presets",
    count: "128 presets",
    useCase: "Industrial pressure and machine tone"
  },
  {
    title: "VELVET RUINS 2 - 256 Dark Experimental Presets for Vital",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/velvet-ruins-vital-synth-presets?layout=profile",
    detailsUrl: "/sounds/velvet-ruins-vital-presets",
    thumbnail: "/assets/thumbs/velvet-ruins.jpg",
    coverImage: "/assets/thumbs/velvet-ruins-cover.jpg",
    extraAction: {
      label: "Try Lite",
      url: "/sounds/velvet-ruins-lite-vital-presets"
    },
    format: "Vital presets",
    count: "256 presets",
    useCase: "Dark cinematic presets, degraded ambience, ritual rhythm, and playable low end"
  },
  {
    title: "NEOLITH - Presets for Softube Models",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/neolith-softube-models-presets?layout=profile",
    detailsUrl: "/sounds/neolith-softube-models-presets",
    thumbnail: "/assets/thumbs/neolith.jpg",
    coverImage: "/assets/thumbs/neolith-cover.webp",
    format: "Softube Models presets",
    count: "64 presets",
    useCase: "Analog tension and cinematic weight"
  },
  {
    title: "BIOFORMS 2 - 128 Evolving Synplant 2 Presets",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/bioforms-synplant-2-presets",
    detailsUrl: "/sounds/bioforms-synplant-2-presets",
    badge: "Updated",
    thumbnail: "/assets/thumbs/bioforms-2-thumb.webp",
    coverImage: "/assets/thumbs/bioforms-2-cover.webp",
    format: "Synplant 2 presets",
    count: "128 presets",
    useCase: "Organic motion, cinematic atmospheres, and wild experimental textures",
    extraAction: { label: "Try Lite", url: "/sounds/bioforms-lite-synplant-2-presets" }
  },
  {
    title: "BIOFORMS Lite - 16 Free Synplant 2 Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/bioforms-lite-synplant-2-presets",
    detailsUrl: "/sounds/bioforms-lite-synplant-2-presets",
    badge: "New",
    thumbnail: "/assets/thumbs/bioforms-lite-16-thumb.webp",
    coverImage: "/assets/thumbs/bioforms-lite-16-cover.webp",
    format: "Synplant 2 presets",
    count: "16 presets",
    useCase: "A free seven-category selection from the full BIOFORMS 2 bank",
    extraAction: { label: "Full Bank", url: "/sounds/bioforms-synplant-2-presets" }
  },
  {
    title: "MONOLUSH - Presets for FabFilter One",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/monolush-fabfilter-one-presets?layout=profile",
    detailsUrl: "/sounds/monolush-fabfilter-one-presets",
    thumbnail: "/assets/thumbs/monolush.jpg",
    coverImage: "/assets/thumbs/monolush-cover.webp",
    format: "FabFilter One presets",
    count: "132 patches",
    useCase: "Warm mono basses and leads"
  },
  {
    title: "DIRTY MODEL - Presets for Moog Model D",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/dirty-model?layout=profile",
    detailsUrl: "/sounds/dirty-model-moog-model-d-presets",
    thumbnail: "/assets/thumbs/dirty-model.jpg",
    coverImage: "/assets/thumbs/dirty-model-cover.webp",
    format: "Moog Model D presets",
    count: "64 patches",
    useCase: "Driven basses and analog grit",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/dirty-model-d-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "ZEPHYR - Presets for Moog Animoog Z",
    category: "Presets",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/zephy-animoog-z-presets?layout=profile",
    detailsUrl: "/sounds/zephyr-animoog-z-presets",
    thumbnail: "/assets/thumbs/zephyr.jpg",
    coverImage: "/assets/thumbs/zephyr-cover.webp",
    format: "Animoog Z presets",
    count: "96 patches",
    useCase: "Airy melodic movement",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/zephyr-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "SFXS 2 - Creative Sound Effects Collection",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/sfxs-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/sfxs-sound-effects-library?layout=profile",
    detailsUrl: "/sounds/sfxs-2-sound-effects",
    thumbnail: "/assets/thumbs/sfxs-2.jpg",
    coverImage: "/assets/thumbs/sfxs-2-cover.webp",
    format: "24-bit WAV samples",
    count: "34 sound effects",
    useCase: "Cinematic accents and transitions",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/sfxs-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "NOIZE 2 - Experimental Noise Textures and FX",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/noize-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/noize-oscillators?layout=profile",
    detailsUrl: "/sounds/noize-2-noise-textures",
    thumbnail: "/assets/thumbs/noize-2.jpg",
    coverImage: "/assets/thumbs/noize-2-cover.webp",
    format: "24-bit WAV samples",
    count: "32 sounds",
    useCase: "Abstract noise and glitch layers",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/noize-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "ENIGMA 2 - Cinematic Mysterious Atmospheres",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/enigma-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/enigma?layout=profile",
    detailsUrl: "/sounds/enigma-2-cinematic-atmospheres",
    thumbnail: "/assets/thumbs/enigma-2.jpg",
    coverImage: "/assets/thumbs/enigma-2-cover.webp",
    format: "24-bit WAV samples",
    count: "12 sounds",
    useCase: "Dark suspense beds",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/enigma-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "BLEEPS 2 - Experimental Percussion Sounds",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/bleeps-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/bleeps-sharp-percussion-drum-samples?layout=profile",
    detailsUrl: "/sounds/bleeps-2-percussion-sounds",
    thumbnail: "/assets/thumbs/bleeps-2.jpg",
    coverImage: "/assets/thumbs/bleeps-2-cover.webp",
    format: "16/24-bit WAV samples",
    count: "44 sounds",
    useCase: "Percussive one-shots and rhythmic FX",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/bleeps-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "SPACE 2 - Space Inspired Atmospheres and Textures",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/space-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/space-inspired-atmospheres-textures?layout=profile",
    detailsUrl: "/sounds/space-2-atmospheres-textures",
    thumbnail: "/assets/thumbs/space-2.jpg",
    coverImage: "/assets/thumbs/space-2-cover.webp",
    format: "24-bit WAV samples",
    count: "10 sounds",
    useCase: "Sci-fi ambience and distant environments",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/space-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "TECTONIC 2 - Dark Subs and Underground Textures",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/tectonic-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/tectonic-underground-textures?layout=profile",
    detailsUrl: "/sounds/tectonic-2-dark-subs-textures",
    thumbnail: "/assets/thumbs/tectonic-2.jpg",
    coverImage: "/assets/thumbs/tectonic-2-cover.webp",
    format: "16/24-bit WAV samples",
    count: "7 sounds",
    useCase: "Low-end pressure and subterranean textures",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/tectonic-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "HORROR 2 - Cinematic Scary Texture",
    soundCloudUrl: "https://soundcloud.com/kreativsound/sets/horror-2-sound-demos",
    category: "Samples",
    status: "available",
    ...standardSoundPackPrice,
    url: "https://kreativ.gumroad.com/l/horror-cinematic-scary-texture?layout=profile",
    detailsUrl: "/sounds/horror-2-cinematic-textures",
    thumbnail: "/assets/thumbs/horror-2.jpg",
    coverImage: "/assets/thumbs/horror-2-cover.webp",
    format: "24-bit / 32-bit float WAV",
    count: "8 sounds",
    useCase: "Horror stingers and uneasy drones",
    demo: {
      label: "Listen to demo",
      src: "/assets/audio/horror-2-demo-01.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "Callisto Drift Lite - 32 Free Arturia Jup-8 V4 Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/callisto-drift-lite-jup-8-v4-presets",
    detailsUrl: "/sounds/callisto-drift-lite-jup-8-v4-presets",
    badge: "New",
    extraAction: {
      label: "Full Bank",
      url: "/sounds/callisto-drift-jup-8-v4-presets"
    },
    thumbnail: "/assets/thumbs/callisto-drift-lite-thumb.webp",
    coverImage: "/assets/thumbs/callisto-drift-lite.webp",
    format: "Arturia Jup-8 V4 presets",
    count: "32 presets",
    useCase: "Free cold pads, dark sequences, basses, leads, FX, keys, and choir"
  },
  {
    title: "Juno Nocturnes Lite - Free Arturia JUN-6 V Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/juno-nocturnes-lite",
    detailsUrl: "/sounds/juno-nocturnes-lite-jun-6-v-presets",
    extraAction: {
      label: "Full Bank",
      url: "/sounds/juno-nocturnes-jun-6-v-presets"
    },
    thumbnail: "/assets/thumbs/juno-nocturnes-lite-thumb.webp",
    coverImage: "/assets/thumbs/juno-nocturnes-lite.webp",
    format: "Arturia JUN-6 V presets",
    count: "16 presets",
    useCase: "Free dark ambient preview pack for Arturia JUN-6 V"
  },
  {
    title: "OPERATORS Lite - Free FM8 Presets",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/operators-lite-free-fm8-presets",
    detailsUrl: "/sounds/operators-lite-fm8-presets",
    thumbnail: "/assets/thumbs/operators-lite-thumb.jpg",
    coverImage: "/assets/thumbs/operators-lite-cover.webp",
    format: "FM8 presets",
    count: "16 presets",
    useCase: "Free cinematic FM8 motion and metallic textures"
  },
  {
    title: "VELVET RUINS Lite - 32 Free Dark Ambient Presets for Vital",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/velvet-ruins-demo-presets-for-vital?layout=profile",
    detailsUrl: "/sounds/velvet-ruins-lite-vital-presets",
    thumbnail: "/assets/thumbs/velvet-ruins-lite.jpg",
    coverImage: "/assets/thumbs/velvet-ruins-lite-cover.webp",
    format: "Vital presets",
    count: "32 presets",
    useCase: "Free dark ambient presets, sequences, pads, cinematic experiments, and textures"
  },
  {
    title: "BLACK ARCOLOGY Lite - Free presets for Pigments",
    category: "Free",
    status: "free",
    url: "https://kreativ.gumroad.com/l/black-arcology-lite",
    detailsUrl: "/sounds/black-arcology-lite-pigments-presets",
    thumbnail: "/assets/thumbs/black-arcology-lite-thumb.png",
    coverImage: "/assets/thumbs/black-arcology-lite.webp",
    format: "Pigments presets",
    count: "32 presets",
    useCase: "Free industrial drones and fractured FX for Pigments"
  },
  {
    title: "ABYSS: Legacy for PRO-53 - 256 Free Presets",
    category: "Legacy",
    status: "archive",
    url: "https://kreativ.gumroad.com/l/abyss-dark-ambient-presets-for-pro-53?layout=profile",
    detailsUrl: "/sounds/abyss-pro-53-presets",
    thumbnail: "/assets/thumbs/abyss-experimental-v1.jpg",
    coverImage: "/assets/thumbs/abyss-cover-experimental-v1.webp",
    format: "PRO-53 presets",
    count: "256 sounds",
    useCase: "Dark ambient pads, drones, and experimental analog textures",
    demo: {
      label: "ABYSS: Legacy — Original audio demo (6:23)",
      src: "/assets/audio/abyss-pro-53-demo.mp3",
      type: "audio/mpeg"
    }
  },
  {
    title: "The Black Angel - ReFill",
    category: "Legacy",
    status: "archive",
    detailsUrl: "/sounds/the-black-angel-refill",
    badge: "Archive",
    thumbnail: "/assets/thumbs/the-black-angel.jpg",
    coverImage: "/assets/thumbs/the-black-angel-cover.webp",
    format: "Reason ReFill",
    count: "101 NNXT + 102 REX2",
    useCase: "Archive built around classic Prophet V material"
  },
  {
    title: "DAFT v1.1 - 128 Free reFX PlastiCZ Presets",
    category: "Legacy",
    status: "free",
    url: "https://kreativ.gumroad.com/l/daft-free-plasticz-presets?layout=profile",
    detailsUrl: "/sounds/daft-plasticz-presets",
    thumbnail: "/assets/thumbs/daft-plasticz.jpg",
    coverImage: "/assets/thumbs/daft-plasticz-cover.webp",
    format: "reFX PlastiCZ presets",
    count: "128 presets",
    useCase: "Free legacy lo-fi tones, digital artifacts, and ambient textures"
  }
];

export const preferredCategoryOrder: ProductCategory[] = ["Bundle", "Tools", "Presets", "Samples", "Loops", "Free", "Legacy"];

export const categoryLabels: Record<ProductCategory, string> = {
  Bundle: "Bundles",
  Tools: "Creative Tools",
  Presets: "Preset Packs",
  Samples: "Sample Packs",
  Loops: "Loops Packs",
  Free: "Free Packs",
  Legacy: "Legacy Archive"
};

export const categoryIds: Record<ProductCategory, string> = {
  Bundle: "catalog-bundle",
  Tools: "catalog-tools",
  Presets: "catalog-presets",
  Samples: "catalog-samples",
  Loops: "catalog-loops",
  Free: "catalog-free",
  Legacy: "catalog-legacy"
};
