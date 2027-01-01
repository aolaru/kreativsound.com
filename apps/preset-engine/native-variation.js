// Plan changes in native units before cloning a potentially large preset.
// Only actual unlocked controls enter the distance check. This also keeps
// retries independent of patch names, archive metadata and inactive modules.
const targets = {
  darker: ["tone", -1], brighter: ["tone", 1],
  "more-motion": ["motion", 1], steadier: ["motion", -1],
  cleaner: ["dirt", -1], dirtier: ["dirt", 1], wider: ["space", 1],
};

export function eligibleControls(controls, options = {}) {
  return controls.filter(c => !options.locks?.[c.component] &&
    !(options.direction === "stay-close" && c.broad) &&
    Number.isFinite(c.value) && c.value >= c.low && c.value <= c.high && c.high > c.low);
}

export function controlGoal(goals, control) {
  const name = control.label ?? control.key;
  if (goals?.release && /release/i.test(name)) return goals.release;
  if (goals?.sustain && /sustain/i.test(name)) return goals.sustain;
  return goals?.[control.zone];
}

export function nativeVariations({ controls, roles, strategy, options = {}, rngFor, build }) {
  const scale = options.direction === "reimagine" ? 1.6 : options.direction === "stay-close" ? .35 : 1;
  const amount = Math.max(0, Math.min(1, strategy.amount ?? .5));
  const active = eligibleControls(controls, options);
  if (!active.length && amount) {
    throw new Error("No active controls can vary safely. Unlock another component, change direction or try another preset.");
  }
  const accepted = [active.map(() => 0)];
  return roles.map((role, index) => {
    const group = role.groupKey ?? role.key;
    const [target, sign] = targets[group] ?? [];
    const goalFor = c => controlGoal(role.goals, c);
    const hasTarget = c => role.goals ? Boolean(goalFor(c)) : c.zone === target;
    const size = amount * scale * (role.multiplier ?? 1);
    let best;
    const minimum = size * .0001;
    // Continue the same stream on retries. Adjacent integer seeds can
    // produce almost identical first draws on a single-control patch.
    const rng = rngFor(role.key);
    for (let attempt = 0; attempt < 32; attempt++) {
      // At an endpoint, a directed move can be impossible. Reserve the
      // last attempts for an explicitly labelled neutral variation.
      const neutral = attempt >= 24;
      const edits = [];
      const vector = active.map(c => {
        if (!amount) return 0;
        const bias = (strategy[c.zone] || 0) * (c.zone === "attack" ? -1 : 1);
        const jitter = rng() * 2 - 1;
        const close = group === "closest";
        let offset = jitter * (role.tuned ? .026 : close ? .022 : .065) + bias * (close ? .055 : .13);
        if (neutral) {
          const direction = c.value - c.low < c.high - c.value ? 1 : -1;
          offset = direction * (.04 + jitter * .035);
        }
        else if (goalFor(c)) {
          const gain = role.tuned && c.zone === "motion" ? .33 : .16;
          offset = goalFor(c) * (gain + jitter * .055 + bias * Math.sign(goalFor(c)) * .035);
        }
        else if (c.zone === target) offset = sign * (.15 + jitter * .055 + bias * sign * .04);
        else if (bias && ["attack", "tone", "motion"].includes(c.zone)) offset = Math.sign(bias) * Math.abs(offset);
        // Keep quiet layers and small modulation depths proportional.
        const span = c.step ?? (c.high - c.low);
        const proposed = !neutral && group === "darker" && c.darkerScale
          ? c.value - (c.value - c.low) * c.darkerScale * size * (1 + jitter * .2)
          : c.value + offset * span * size;
        const value = Math.max(c.low, Math.min(c.high, proposed));
        const next = Number((c.encode ? c.encode(value) : value).toFixed(8));
        if (value === c.value || Math.fround(next) === Math.fround(c.original ?? c.value)) return 0;
        edits.push({ ...c, next });
        return (Math.fround(next) - Math.fround(c.original ?? c.value)) / span;
      });
      const distance = Math.min(...accepted.map(other =>
        Math.max(0, ...vector.map((v, i) => Math.abs(v - other[i])))));
      const reached = !neutral && distance >= minimum && ((!role.goals && !target) || edits.some(hasTarget));
      if (!best || (reached && !best.reached) || (reached === best.reached && distance > best.distance)) {
        best = { edits, vector, distance, reached };
      }
      if (!amount || (reached && distance >= size * .009)) break;
      if (!reached && distance >= size * .009 && !active.some(hasTarget)) break;
    }
    if (amount && best.distance < minimum) {
      throw new Error("Too few distinct changes are possible. Unlock another component or choose a preset with more active controls.");
    }
    accepted.push(best.vector);
    if (best.reached && amount) return build(role, best.edits, index);
    const label = (amount ? "Variation " : "Original ") + (index + 1);
    const fallback = { ...role, nameSuffix: label, suffix: label, label,
      groupLabel: amount ? "Other variations" : "Original", groupDescription: "" };
    return { ...build(fallback, best.edits, index), directionUnavailable: Boolean(amount) };
  });
}
