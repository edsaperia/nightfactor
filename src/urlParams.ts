/**
 * The address's switches, read with names in any case (Ed, question 694: "switch names and values are case-insensitive":
 * `?cruiseloop`, `?CRUISE=MAX`, `?Autopilot` are `?cruiseLoop`, `?cruise=max`, `?autopilot`). Only the names: values are
 * passed on as given, since some are case-sensitive (a replay code); a switch that reads words (the cruise bot's `max`,
 * `cycle`) lowercases its own value. If a name is given twice in different cases, the first wins, as with
 * URLSearchParams. Pure, tested in test/urlParams.test.ts; main.ts reads the game's switches through it.
 */
export interface Switches {
  get(name: string): string | null;
  has(name: string): boolean;
}

export function switches(query: string): Switches {
  const all = new URLSearchParams(query);
  const byName = new Map<string, string>();
  for (const [k, v] of all) {
    const key = k.toLowerCase();
    if (!byName.has(key)) byName.set(key, v);
  }
  return {
    get: (name) => byName.get(name.toLowerCase()) ?? null,
    has: (name) => byName.has(name.toLowerCase()),
  };
}
