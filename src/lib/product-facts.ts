import { productPages, type ProductPage } from "./product-pages";

// The pilot catalog is derived from the same product records used by the pages.
export const pilotProductSlugs = [
  "ghostform", "burnshaper", "preset-mutator", "kreativ-kollection-v2", "legacy-loops-collection",
  "acid-legacy", "circuit-legacy", "pulse-legacy", "rust-legacy", "haze-legacy"
];

export function pilotFacts(product: ProductPage) {
  if (!pilotProductSlugs.includes(product.slug)) return null;
  const isLoop = product.slug === "legacy-loops-collection" || product.slug.endsWith("-legacy");
  const labels = product.slug === "kreativ-kollection-v2" ? ["Included", "WAV files", "Tools"]
    : isLoop ? ["Included", "Format", "Licence"]
    : product.slug === "preset-mutator" ? ["Formats", "Output", "Processing"]
    : ["Version", "Formats", "Preset count", "Activation"];
  const facts = labels.flatMap((label) => {
    const specification = product.specifications.find((item) => item.label === label);
    return specification ? [specification] : [];
  });
  return {
    facts,
    requirements: product.requirements,
    price: product.price || (product.status === "free" ? "Free" : null),
    priceAmount: product.priceAmount ?? (product.status === "free" ? 0 : null),
    priceCurrency: product.priceCurrency || (product.status === "free" ? "USD" : null)
  };
}

export const pilotProducts = productPages.filter((product) => pilotProductSlugs.includes(product.slug));

export const presetMutatorPro = {
  id: "preset-mutator-pro",
  name: "Preset Mutator Pro",
  image: "https://kreativsound.com/assets/thumbs/preset-mutator.webp",
  description: "Lock synth components, compare 32 variations and export your favorites for Vital, Serum 2, Arturia Pigments and Surge XT.",
  url: "https://kreativsound.com/tools/preset-mutator/",
  type: "Browser sound-design tool",
  price: { display: "19.95 USD", amount: 19.95, currency: "USD", validUntil: null },
  specifications: { Formats: "Vital (.vital), Serum 2 (.SerumPreset), Arturia Pigments (.pgtx), Surge XT (.fxp)", Output: "Up to 32 variants with nine optional sound directions, batch recall, local favorites and ZIP export", Processing: "Local browser processing", Activation: "Gumroad license key verified online" },
  requirements: ["A modern web browser and the matching instrument are required.", "A purchased Gumroad license key is verified online."],
  checkoutUrl: "https://kreativ.gumroad.com/l/preset-mutator",
  toolUrl: "https://kreativsound.com/preset-mutator-pro/",
  licenseUrl: "https://kreativsound.com/license/",
  supportUrl: "https://kreativsound.com/contact/",
  demoUrl: "https://kreativsound.com/tools/preset-mutator/listen/",
  notes: ["Serum 2, Arturia Pigments, and Surge XT exports are stable in all three modes."]
};
