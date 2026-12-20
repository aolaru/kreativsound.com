import { clamp } from "./common.js";

// Native engines supply their own safe bounds and identify the controls that
// affect each role. Closest uses small changes and leaves pitch and routing alone.
export function focusedMutation({ role, amount, current, low, high, focus, bias = 0, integral, rng }) {
  if (!amount || current < low || current > high || (role !== "closest" && !focus)) return current;
  const span = high - low;
  const change = role === "closest"
    ? ((rng() - .5) * .045 + bias * .04)
    : focus * (.15 + bias * .045 + rng() * .025);
  const next = clamp(current + span * amount * change, low, high);
  return integral ? Math.round(next) : next;
}

export function focusedRoleDescription(role) {
  return {
    closest: "Small changes that preserve the patch’s pitch and structure.",
    darker: "A coordinated darker tone using supported synthesis and filter controls.",
    "more-motion": "More movement through the patch’s supported modulation and effects controls.",
  }[role];
}
