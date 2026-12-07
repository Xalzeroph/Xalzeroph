/** Share native-source identity across route, idle and social selection. */
export function createRepertoire(clips, stats) {
  const source = (name) => clips[name].motif?.source ?? name;
  const profiles = new WeakMap();
  const profile = (group) => {
    let value = profiles.get(group);
    if (value) return value;
    const dose = new Map(), names = new Set();
    for (const item of group.sequence) {
      const name = typeof item === 'string' ? item : item.clip;
      const native = source(name), stat = stats.get(name);
      names.add(name);
      dose.set(native, (dose.get(native) ?? 0) + stat.activity * stat.duration);
    }
    // A transition path belongs to its dominant native motion, not to the
    // number of ways that motion can be partitioned into primitives.
    let family = null, maximum = -Infinity;
    for (const [name, activity] of dose) {
      if (activity > maximum || (activity === maximum && name < family)) {
        family = name;
        maximum = activity;
      }
    }
    value = { family, names: [...names], dose };
    profiles.set(group, value);
    return value;
  };
  const balance = (groups) => {
    const counts = new Map();
    for (const group of groups) {
      const { family } = profile(group);
      counts.set(family, (counts.get(family) ?? 0) + 1);
    }
    return (group) => counts.get(profile(group).family);
  };
  // Fractional native-duration evidence keeps a submotion from counting
  // as an independent full source performance in long-term memory.
  const exposure = (rows) => {
    const result = new Map();
    for (const [name, count] of rows instanceof Map ? rows : Object.entries(rows ?? {})) {
      const clip = clips[name];
      if (!clip) continue;
      const native = source(name);
      const fraction = clip.motif ? clip.duration / clips[native].duration : 1;
      result.set(native, (result.get(native) ?? 0) + count * fraction);
    }
    return result;
  };
  const observe = (evidence, name, seconds) => {
    const native = source(name);
    const amount = seconds / clips[native].duration;
    evidence.set(native, (evidence.get(native) ?? 0) + amount);
  };
  const observeGroup = (evidence, group) => {
    for (const item of group.sequence) {
      const name = typeof item === 'string' ? item : item.clip;
      observe(evidence, name, clips[name].duration);
    }
  };
  const novelty = (group, ...evidence) => {
    const { family, dose } = profile(group);
    let weighted = 0, activity = 0;
    for (const [name, mass] of dose) {
      const exposure = evidence.reduce((sum, row) => sum + (row.get(name) ?? 0), 0);
      weighted += mass * Math.log1p(exposure);
      activity += mass;
    }
    // Every expressive source contributes in proportion to its motion dose.
    // Splitting a native clip into aliases cannot change this evidence.
    return 1 / (1 + (activity ? weighted / activity :
      Math.log1p(evidence.reduce((sum, row) => sum + (row.get(family) ?? 0), 0))));
  };
  // Separate recognizable postures from the particular native footage.
  const mode = (name, moving = false) =>
    moving || source(name) === 'crawl' ? 'locomotion' :
      name === 'rest_prone' ? 'prone' :
        clips[name].unique === 1 ? 'quiet' : 'expression';
  return { source, mode, profile, balance, exposure, observe, observeGroup, novelty };
}
