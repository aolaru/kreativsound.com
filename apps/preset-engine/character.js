// The first matching choice in each group wins, including in older recipes.
const groups = {
  textBrightness: [
    ["glass", /\b(bright|glass|clear|shimmer|open|air)\b/g, 0.08],
    ["dark", /\b(dark|deep|noir|shadow|black)\b/g, -0.08],
  ],
  textMotion: [
    ["evolving", /\b(evolving|moving|pulsing|motion|animated)\b/g, 0.1],
    ["steady", /\b(static|still|steady|simple)\b/g, -0.08],
  ],
  textNoise: [
    ["dirty", /\b(broken|industrial|dirty|noise|fractured|grit)\b/g, 0.12],
  ],
  textWidth: [
    ["wide", /\b(wide|spacious|stereo)\b/g, 0.1],
    ["narrow", /\b(narrow|mono|focused)\b/g, -0.08],
  ],
};

export function scratchCharacter(intent) {
  const lower = intent.toLowerCase();
  const active = [];
  const offsets = {};
  let conflict = false;
  for (const [key, choices] of Object.entries(groups)) {
    const matches = choices.filter(([, pattern]) => lower.match(pattern));
    offsets[key] = matches[0]?.[2] ?? 0;
    if (matches.length) active.push(matches[0][0]);
    if (matches.length > 1) conflict = true;
  }
  return { active, offsets, conflict };
}

// Only explicit edits rewrite words. Opening a recipe keeps its original
// spelling, punctuation and order, which also determine native preset names.
export function editCharacter(intent, keyword) {
  const { active } = scratchCharacter(intent);
  const choices = Object.values(groups).filter(group => !keyword || group.some(([key]) => key === keyword));
  const remove = new Set(choices.flat().flatMap(([, pattern]) => intent.toLowerCase().match(pattern) ?? []));
  const remaining = intent.replace(/\w+/g, word => remove.has(word.toLowerCase()) ? "" : word)
    .replace(/^[\s,;-]+|[\s,;-]+$/g, "").replace(/\s+([,;])/g, "$1").replace(/([,;])([,;])+/g, "$1").replace(/\s+/g, " ");
  return keyword && !active.includes(keyword) ? [remaining, keyword].filter(Boolean).join(" ") : remaining;
}
