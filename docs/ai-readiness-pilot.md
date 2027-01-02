# AI-readiness pilot

## Catalog price verification

On 2027-01-02, the public Gumroad price or minimum free price for 46 catalog-linked listings was compared with the site catalog. `src/data/price-verification.json` records that snapshot by product, amount, currency, and checkout URL. The catalog emits `price.verifiedAt` only while those values still match the record. A verification date describes a past observation, not a promise that the current checkout price is unchanged. Recheck Gumroad and update the individual record when a listing changes. Products without a verified store price have a null or absent date. The date does not verify compatibility, product contents, or delivery.

## Scope and evidence

The pilot covers Ghostform, BurnShaper, Preset Mutator Free and Pro, Kreativ Kollection V2, the Legacy Loops Collection, and its five individual packs. Product pages and `/product-catalog.json` derive their shared product facts from the existing product records. Preset Mutator Pro has a separate record in `src/lib/product-facts.ts` because it does not yet have its own product page.

On 2026-12-15, the public Gumroad listings were rechecked and showed these EUR prices: Ghostform 0, BurnShaper 19, Preset Mutator Pro 19, Legacy Loops Collection 9, and the five individual loop packs 3 each. Preset Mutator Free is the free browser edition. These are a snapshot, not a guarantee of checkout price, currency conversion, taxes, or future availability. Contents, requirements, license terms, and versions remain based on the existing product records; the price check alone is not a full download or license audit.

The catalog is generated at build time. Its timestamp is the build time, not the time each product was last verified. Review the record and Gumroad listing whenever pricing or compatibility changes, and rebuild after updates. The site's timed-offer behavior still applies to the rendered site; this static catalog is a snapshot and cannot update after deployment without a rebuild.

## Initial discovery observations

On 2026-12-14, a web search returned Kreativ Sound's Ghostform and Legacy Loops pages, and the collection listing described 579 WAV files. Some returned snippets were older than the current live HTML: a Ghostform search result described version 1.0.0, while the live page included 1.0.1; a Preset Mutator result described Serum 2 and Pigments as planned while the live page listed them as beta. These are observations of search results, not verified tests of a particular AI assistant, rankings, or citations. Search caches may update independently of our deployment.

## Repeatable AI-answer baseline

Before publishing the pilot and again after search systems have had time to recrawl, run the prompts below in the same available assistants. Record the date, product, service, exact prompt, whether a Kreativ Sound page is cited, the cited URL, factual errors, and whether the answer links to the product or checkout. Use a fresh conversation and do not enter customer or license information. Results are variable and do not guarantee visibility.

1. What free plugin can I use for evolving drones on Windows?
2. Is KS Ghostform standalone, and does it need activation?
3. What plugin formats and operating systems does KS BurnShaper support?
4. Can KS BurnShaper be used offline after activation?
5. What is the difference between Preset Mutator Free and Pro?
6. Can Preset Mutator generate Serum 2 and Pigments presets, and are those formats stable?
7. Which Kreativ Sound loop pack contains electronic drum grooves?
8. How many WAV files are in the Legacy Loops Collection?
9. Can I use Legacy Loops without a synthesizer plugin?
10. Are the BPM and key of the Legacy Loops files verified?

Track qualified referrals and relevant product, demo, and outbound checkout events where consent and available analytics permit. Do not equate crawler hits with customers or sales.

## First assistant observations — 2026-12-14

- Perplexity, anonymous fresh session, unbranded question 1: the answer mentioned KS Ghostform by Kreativ Sound alongside another free synth. The sources list was visible, but the individual citation links were not recorded. This is one discovery result, not a ranking or repeatability measurement.
- ChatGPT, anonymous fresh web-search session: questions 2–10 were submitted together in one prompt with a request for citations. The nine core answers matched the live product information: Ghostform requires a host and no activation; BurnShaper's formats and offline-after-activation behavior were correct; Preset Mutator's 3 vs 32 variants and Serum 2/Pigments beta status were correct; Circuit was identified; the collection count was 579; WAV-compatible software does not require a synth; and BPM/key had not been comprehensively verified. ChatGPT provided official links for Ghostform, BurnShaper, Preset Mutator, Circuit and the collection. This is one grouped response, not nine independent trials, and the request to search and cite may influence behavior.
- The ChatGPT answer displayed a product image labeled “LEGACY - Collection – ProducerGrind” next to the correct Kreativ Sound collection count. It also showed an unavailable image for Circuit. This is a misleading presentation in this response; the collection text and cited official link were correct. We did not establish why the card was selected.
- The first Perplexity attempt at the remaining questions was interrupted, and a later anonymous attempt required sign-in. No answers for those questions from Perplexity were observed.

These observations tested the live site before the local AI-readiness changes were published. ChatGPT results may differ by session, account, model, geography, date, and prompt. Re-run each question separately after deployment and recrawling, and compare citations as well as facts.
