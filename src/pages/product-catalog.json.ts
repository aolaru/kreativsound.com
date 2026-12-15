import type { APIRoute } from "astro";
import { pilotFacts, pilotProducts, presetMutatorPro } from "../lib/product-facts";
import { loopDemoVideos } from "../lib/product-demo-videos";

export const GET: APIRoute = () => {
  const products = pilotProducts.map((product) => {
    const summary = pilotFacts(product)!;
    return {
      id: product.slug,
      name: product.headline,
      description: product.description,
      url: product.canonical,
      image: product.ogImage,
      type: product.kicker,
      price: { display: summary.price, amount: summary.priceAmount, currency: summary.priceCurrency, validUntil: product.priceValidUntil || null },
      specifications: Object.fromEntries(product.specifications.map(({ label, value }) => [label, value])),
      requirements: summary.requirements,
      checkoutUrl: product.primaryUrl || null,
      toolUrl: product.secondaryUrl ? new URL(product.secondaryUrl, "https://kreativsound.com").href : null,
      licenseUrl: "https://kreativsound.com/license/",
      supportUrl: "https://kreativsound.com/contact/",
      demoUrl: loopDemoVideos[product.slug] ? `https://www.youtube.com/watch?v=${loopDemoVideos[product.slug]}` : (product.demo?.src ? new URL(product.demo.src, "https://kreativsound.com").href : null),
      notes: product.slug.endsWith("-legacy") || product.slug === "legacy-loops-collection" ? ["BPM and key have not been comprehensively verified."] : []
    };
  });
  return new Response(JSON.stringify({ schemaVersion: "1.0", generatedAt: new Date().toISOString(), scope: "Pilot product catalog; prices and availability may change. Check the product page and checkout.", products: [...products, presetMutatorPro] }, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
