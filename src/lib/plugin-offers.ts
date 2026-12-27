export const timedOffers = {
  burnshaper: {
    expiresAt: "2026-11-16T00:00:00Z",
    priceValidUntil: "2026-11-15",
    introductoryAmount: 9,
    regularAmount: 19.95,
    introductoryPrice: "9 EUR introductory",
    introductoryNote: "€9 introductory price through November 15, 2026; €19 from November 16 at 00:00 GMT. The discount is applied automatically on Gumroad.",
    regularNote: "$19.95 on Gumroad. The introductory offer has ended."
  }
};

export type TimedOfferSlug = keyof typeof timedOffers;

export function getTimedOffer(slug: TimedOfferSlug, now = new Date()) {
  const definition = timedOffers[slug];
  const introductory = now.getTime() < Date.parse(definition.expiresAt);
  return {
    price: introductory ? definition.introductoryPrice : `${definition.regularAmount} USD`,
    priceAmount: introductory ? definition.introductoryAmount : definition.regularAmount,
    priceCurrency: introductory ? "EUR" : "USD",
    priceValidUntil: introductory ? definition.priceValidUntil : undefined,
    note: introductory ? definition.introductoryNote : definition.regularNote
  };
}

// Matches the automatically applied introductory offer on Gumroad.
export function getBurnshaperOffer(now = new Date()) {
  return getTimedOffer("burnshaper", now);
}
export const burnshaperOffer = getBurnshaperOffer();
