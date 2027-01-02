import type { APIRoute } from "astro";
import { pilotFacts, presetMutatorPro } from "../lib/product-facts";
import { productPages } from "../lib/product-pages";
import { loopDemoVideos } from "../lib/product-demo-videos";
import verifiedPrices from "../data/price-verification.json";

const priceChecks: Record<string, { amount: number; currency: string; checkoutUrl: string; verifiedAt: string }> = verifiedPrices;
function priceVerifiedAt(id: string, amount: number | null, currency: string | null, url: string | null) {
  const check = priceChecks[id];
  return check && check.amount === amount && check.currency === currency && check.checkoutUrl === url ? check.verifiedAt : null;
}

const productDemoUrls: Record<string, string> = {
  "ghostform": "https://www.youtube.com/watch?v=rVsOdRHXjjc",
  "brutus-imposcar-presets": "https://www.youtube.com/watch?v=FvP9J4v9Jrs",
  "brutus-lite-imposcar-presets": "https://www.youtube.com/watch?v=FvP9J4v9Jrs",
  "strange-signals-sylenth1-presets": "https://www.youtube.com/watch?v=GtJkwObAVZ4",
  "abyss-pro-53-presets": "https://www.youtube.com/watch?v=X4RubeTjA4I",
  "bioforms-synplant-2-presets": "https://www.youtube.com/watch?v=sQ3L7qA7sGE",
  "bioforms-lite-synplant-2-presets": "https://www.youtube.com/watch?v=sQ3L7qA7sGE",
  "operators-fm8-presets": "https://www.youtube.com/watch?v=G0Ucj0YXGg4",
  "operators-lite-fm8-presets": "https://www.youtube.com/watch?v=G0Ucj0YXGg4",
  "velvet-ruins-vital-presets": "https://www.youtube.com/watch?v=jw0D4zm1ZL8",
  "velvet-ruins-lite-vital-presets": "https://www.youtube.com/watch?v=jw0D4zm1ZL8",
  "obsidian-serum-2-presets": "https://www.youtube.com/watch?v=mls4PLTaqXY",
  "analog-drift-mini-v-presets": "https://kreativ.gumroad.com/l/analog-drift-mini-v-presets",
  "analog-drift-lite-mini-v-presets": "https://kreativ.gumroad.com/l/analog-drift-lite-mini-v-presets",
  "obsidian-lite-serum-2-presets": "https://kreativ.gumroad.com/l/obsidian-lite-serum-2-presets"
};

const freeTools = [
  { id: "pattern-mutator", name: "Pattern Mutator Free", path: "/tools/pattern-mutator/", description: "Generate and edit MIDI patterns locally in your browser.", output: "Standard MIDI files, 1–32 bars", notes: [] },
  { id: "wave-mutator", name: "Wave Mutator Free", path: "/tools/wave-mutator/", description: "Prepare audio and sample packs locally in your browser.", output: "WAV files, sample-pack ZIPs and MP3 previews", notes: ["Beta; audio decoding depends on browser support."] },
  { id: "song-mutator", name: "Song Mutator", path: "/tools/wave-mutator/song-mutator/", description: "Apply creative effects to a stereo WAV locally in your browser.", output: "Processed stereo WAV", notes: ["Beta; part of Wave Mutator."] },
  { id: "kreativ-sound-companion", name: "Kreativ Sound Companion", path: "/tools/kreativ-sound-companion/", description: "Browser extension with delay times and creative prompts.", output: "Delay timing calculator and creative prompts", notes: ["Browser extension available through the Chrome Web Store."] }
].map((tool) => ({
  id: tool.id, name: tool.name, description: tool.description,
  url: `https://kreativsound.com${tool.path}`, image: `https://kreativsound.com${tool.id === "wave-mutator" || tool.id === "song-mutator" ? "/assets/thumbs/wave-mutator.jpg" : tool.id === "pattern-mutator" ? "/assets/thumbs/preset-mutator.webp" : "/kreativ-sound-logo-128.svg"}`, type: "Creative tool",
  price: { display: "Free", amount: 0, currency: "USD", validUntil: null, verifiedAt: null },
  specifications: { Output: tool.output }, requirements: ["A compatible browser is required."],
  checkoutUrl: null, toolUrl: `https://kreativsound.com${tool.path}`,
  licenseUrl: "https://kreativsound.com/license/", supportUrl: "https://kreativsound.com/contact/",
  demoUrl: null, notes: tool.notes
}));

export const GET: APIRoute = () => {
  const products = productPages.map((product) => {
    const summary = pilotFacts(product);
    const price = { display: summary?.price ?? product.price ?? (product.status === "free" || product.slug === "abyss-pro-53-presets" ? "Free" : null), amount: summary?.priceAmount ?? product.priceAmount ?? (product.status === "free" || product.slug === "abyss-pro-53-presets" ? 0 : null), currency: summary?.priceCurrency ?? product.priceCurrency ?? (product.status === "free" || product.slug === "abyss-pro-53-presets" ? "USD" : null), validUntil: product.priceValidUntil || null };
    return {
      id: product.slug,
      name: product.headline,
      description: product.description,
      url: product.canonical,
      image: product.ogImage,
      type: product.kicker,
      price: { ...price, verifiedAt: priceVerifiedAt(product.slug, price.amount, price.currency, product.primaryUrl || null) },
      specifications: Object.fromEntries(product.specifications.map(({ label, value }) => [label, value])),
      requirements: summary?.requirements ?? product.requirements,
      checkoutUrl: product.primaryUrl || null,
      toolUrl: product.secondaryUrl ? new URL(product.secondaryUrl, "https://kreativsound.com").href : null,
      licenseUrl: "https://kreativsound.com/license/",
      supportUrl: "https://kreativsound.com/contact/",
      demoUrl: loopDemoVideos[product.slug] ? `https://www.youtube.com/watch?v=${loopDemoVideos[product.slug]}` : productDemoUrls[product.slug] || (product.demo?.src ? new URL(product.demo.src, "https://kreativsound.com").href : product.soundCloudUrl || null),
      demoUrls: product.slug === "legacy-loops-collection" ? Object.entries(loopDemoVideos).map(([id, video]) => ({ id, url: `https://www.youtube.com/watch?v=${video}`, note: "Nine selected loops from this pack." })) : undefined,
      notes: product.slug.endsWith("-legacy") || product.slug === "legacy-loops-collection" ? ["BPM and key have not been comprehensively verified."] : []
    };
  });
  const pro = { ...presetMutatorPro, price: { ...presetMutatorPro.price, verifiedAt: priceVerifiedAt(presetMutatorPro.id, presetMutatorPro.price.amount, presetMutatorPro.price.currency, presetMutatorPro.checkoutUrl) } };
  return new Response(JSON.stringify({ schemaVersion: "1.0", generatedAt: new Date().toISOString(), scope: "Product catalog; price verification dates describe a past check. Prices and availability may change. Check the product page and checkout.", products: [...products, pro, ...freeTools] }, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
