import { clamp } from "./common.js";
import { prepareGenerated } from "../../../preset-engine/generated.js";

// The strength control (Stay close / Explore / Reimagine) is orthogonal to
// this musical target. Mixed batches always take the original recipe path.
export const SOUND_DIRECTIONS = {
  mixed: { label: "Mixed", hint: "Explore the original range of variation groups." },
  darker: {
    label: "Darker", hint: "Lower the cutoff and soften upper harmonics.",
    shape: { brightness: -.31, noise: -.09, body: .09 }, goals: { tone: -1 },
  },
  brighter: {
    label: "Brighter", hint: "Open the filter and bring out upper harmonics.",
    shape: { brightness: .31, noise: -.04, width: .05 }, goals: { tone: 1 },
  },
  warmer: {
    label: "Warmer", hint: "Soften the top end, add body and a little drive.",
    shape: { brightness: -.14, body: .23, drive: .18, sustain: .09, noise: -.1 },
    goals: { tone: -.52, dirt: .38, attack: .28 },
  },
  wider: {
    label: "Wider", hint: "Spread voices and increase stereo space.",
    shape: { width: .32, wetness: .12 }, goals: { space: 1 },
  },
  "more-motion": {
    label: "More Motion", hint: "Deepen movement in available modulation and effects.",
    shape: { movement: .34, width: .08 }, goals: { motion: 1 },
  },
  ambient: {
    label: "More Ambient", hint: "Slow the attack, lengthen the tail and add space.",
    shape: { attack: -.24, sustain: .29, wetness: .35, wash: .25, width: .14 },
    goals: { space: .9, attack: .62, release: .85 },
  },
  aggressive: {
    label: "More Aggressive", hint: "Add grit, sharpen the attack and open the filter.",
    shape: { attack: .24, drive: .36, noise: .2, brightness: .19, sustain: -.12, wetness: -.12 },
    goals: { dirt: 1, attack: -.56, tone: .55 },
  },
  organic: {
    label: "More Organic", hint: "Reduce drive and add gentle motion and softer attacks.",
    shape: { drive: -.21, noise: .08, movement: .13, brightness: -.1, attack: -.13, width: .06 },
    goals: { dirt: -.62, motion: .34, attack: .35, tone: -.28 },
  },
  experimental: {
    label: "More Experimental", hint: "Alternate unusual combinations of tone, texture and motion.",
    shape: { noise: .24, drive: .18, movement: .28 }, goals: { motion: .86, dirt: .66 },
  },
};

export function soundTarget(key) {
  return typeof key === "string" && Object.hasOwn(SOUND_DIRECTIONS, key) && key !== "mixed"
    ? SOUND_DIRECTIONS[key] : null;
}

// Interleave four depths and eight small secondary gestures. Each result
// gets a unique seed/role while keeping the main target in the same direction.
export function soundRecipe(key, index, original) {
  const target = soundTarget(key);
  if (!target) return original;
  const depth = .68 + (index * 13 % 32) / 50;
  const shape = { ...target.shape };
  if (key === "experimental") {
    shape.brightness = index % 2 ? .32 : -.32;
    shape.width = index % 4 < 2 ? .31 : -.23;
    shape.attack = index % 8 < 4 ? -.28 : .28;
  }
  const secondary = ["attack", "width", "sustain", "movement", "noise", "wetness", "brightness", "body"][index % 8];
  shape[secondary] ??= index % 16 < 8 ? -.13 : .13;
  for (const name in shape) shape[name] *= depth;
  return { ...shape, depth, role: target.label, spread: key === "experimental" ? .105 : .055, amountScale: depth };
}

// Recipe 10 leaves the original role definitions intact for version 9 replays.
const tunedGoals = {
  warmer: { tone: -.72, dirt: .55, attack: .1, sustain: .42 },
  "more-motion": { motion: 1.85 },
  ambient: { space: 1, attack: .8, release: 1.25 },
  aggressive: { tone: .8, dirt: 1.18, attack: -1.3, release: -.48 },
  organic: { dirt: -.85, attack: .82, motion: .42, tone: -.12 },
  brighter: { tone: 1.22 },
};

export function focusedRoles(roles, key, settingsVersion) {
  const target = soundTarget(key);
  if (!target) return roles;
  return roles.map((_, index) => {
    const goals = { ...(settingsVersion === 10 ? tunedGoals[key] ?? target.goals : target.goals) };
    if (key === "experimental") {
      goals.tone = index % 2 ? 1 : -1;
      goals.space = index % 4 < 2 ? .95 : -.75;
      goals.attack = index % 8 < 4 ? .8 : -.8;
    }
    const label = target.label + " " + (index + 1);
    return {
      key: key + "-" + (index + 1), groupKey: key, groupLabel: target.label,
      groupDescription: target.hint, label, nameSuffix: label, goals,
      tuned: settingsVersion === 10,
      multiplier: .6 + (index * 13 % 32) / 40,
    };
  });
}

// Apply musical targets after the instrument's intensity mapping. Use the
// unmutated patch as the anchor so random topology changes cannot reverse them.
export function tuneGenerated(result, baseline, profile, { sound, locks, direction }) {
  result.tuned = true;
  if (!result.focusDepth || !profile.mutationAmount) return result;
  const m = result.parameterMap;
  const b = baseline.parameterMap;
  const native = result.nativeRecipe;
  const depth = clamp(profile.mutationAmount * result.focusDepth *
    (direction === "stay-close" ? .35 : direction === "reimagine" ? 1.35 : 1));
  const short = ["bass", "pluck"].includes(profile.family);
  const organic = sound === "organic", warm = sound === "warmer";
  const motion = sound === "more-motion", hard = sound === "aggressive";
  const bright = sound === "brighter", ambient = sound === "ambient";

  if (!locks.envelopes) {
    if (organic || ambient) {
      const softness = ambient ? .49 : .24;
      m.env_1_attack = clamp(b.env_1_attack + depth * (short ? .025 : softness));
      m.env_1_release = clamp(b.env_1_release + depth * (ambient ? .42 : .08));
    }
    if (warm) m.env_1_sustain = clamp(b.env_1_sustain + .17 * depth);
    if (hard) {
      m.env_1_attack = Math.max(.0004, b.env_1_attack * (1 - depth) ** 3);
      m.env_1_release = b.env_1_release * (1 - .58 * depth);
    }
  }
  if (!locks.filters) {
    if (native) {
      if (bright || hard) m.filter_1_cutoff = clamp(b.filter_1_cutoff + depth * (bright ? 31 : 19), 32, 118);
      if (warm) m.filter_1_cutoff = Math.max(32, b.filter_1_cutoff - depth * 15);
      if (motion || organic) {
        m.chorus_feedback = clamp(b.chorus_feedback + (motion ? .41 : .075) * depth, .08, .48);
        if (motion) {
          m.filter_1_cutoff = b.filter_1_cutoff + (65 - b.filter_1_cutoff) * depth;
          result.sweep = depth;
        }
      }
    } else {
      if (motion) m._filterSweep = Math.min(.18, m._filterSweep + depth * .09);
      if (hard) m.filter_1_cutoff = Math.min(130, m.filter_1_cutoff + depth * 17);
      if (warm) m.filter_1_cutoff = Math.max(47, m.filter_1_cutoff - depth * 8);
    }
    if (hard || warm) m.filter_1_drive = Math.min(3.4, m.filter_1_drive + (hard ? 2 : .6) * depth);
    if (organic) m.filter_1_drive *= 1 - .85 * depth;
  }
  if (!locks.oscillators) {
    if (native && (warm || organic)) result.softening = depth;
    if (warm) {
      m.osc_1_level = Math.min(.93, m.osc_1_level + depth * .1);
      m.osc_2_level *= 1 - depth * .35;
    }
    if (bright || hard) {
      if (native) {
        m.osc_2_level = Math.min(.78, b.osc_2_level + .26 * depth);
        m.noise_level = clamp(b.noise_level + (hard ? .38 : .16) * depth);
      } else {
        // The main frame may already be at 256 on bright recordings.
        m._secondFrame = 80 + (bright ? 176 : 135) * depth;
        m.osc_2_level = Math.min(.49, m.osc_2_level + .16 * depth);
        if (hard) m.osc_1_wave_frame = Math.min(256, m.osc_1_wave_frame + 155 * depth);
      }
    }
  }
  if (!locks.effects) {
    if (ambient) m.reverb_dry_wet = Math.min(short ? .21 : .45, m.reverb_dry_wet + .24 * depth);
    if (organic || hard || warm) {
      m.distortion_mix = organic ? m.distortion_mix * (1 - .94 * depth)
        : Math.min(.47, m.distortion_mix + (hard ? .32 : .08) * depth);
      if (hard) {
        m.distortion_drive += 7 * depth;
        m.reverb_dry_wet *= 1 - .7 * depth;
      }
    }
  }
  return prepareGenerated(result);
}

export function unavailableGenerated({ locks }, synth, family) {
  const filter = !locks.filters, osc = !locks.oscillators;
  const env = !locks.envelopes, fx = !locks.effects;
  const vital = synth === "vital", surge = synth === "surge-xt";
  const width = fx || (osc && !(surge && ["pluck", "bass"].includes(family)));
  const available = {
    brighter: filter || osc, darker: filter || osc, wider: width,
    "more-motion": filter || ((vital || surge) && fx) || (surge && osc && family === "texture"),
    warmer: filter || osc || env || (vital && fx), ambient: env || fx,
    aggressive: filter || osc || env || fx, organic: filter || env || (vital && fx),
    experimental: filter || osc || env || fx,
  };
  return new Set(Object.keys(available).filter(key => !available[key]));
}
