import type { APIRoute } from "astro";
import { pilotFacts, presetMutatorPro } from "../lib/product-facts";
import { productPages } from "../lib/product-pages";
import { loopDemoVideos } from "../lib/product-demo-videos";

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
  "obsidian-serum-2-presets": "https://www.youtube.com/watch?v=mls4PLTaqXY"
};

export const GET: APIRoute = () => {
  const products = productPages.map((product) => {
    const summary = pilotFacts(product);
    return {
      id: product.slug,
      name: product.headline,
      description: product.description,
      url: product.canonical,
      image: product.ogImage,
      type: product.kicker,
      price: { display: summary?.price ?? product.price ?? (product.status === "free" ? "Free" : null), amount: summary?.priceAmount ?? product.priceAmount ?? (product.status === "free" ? 0 : null), currency: summary?.priceCurrency ?? product.priceCurrency ?? (product.status === "free" ? "USD" : null), validUntil: product.priceValidUntil || null },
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
  return new Response(JSON.stringify({ schemaVersion: "1.0", generatedAt: new Date().toISOString(), scope: "Product catalog; prices and availability may change. Check the product page and checkout.", products: [...products, presetMutatorPro] }, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
