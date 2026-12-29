/** Pure logic, no React or PCF: everything here can be tested on its own. */

export interface Choice {
  value: number;
  label: string;
}

export const DEFAULT_ROWS = 5;
export const MAX_ROWS = 20;

/** Rows of chips visible in the normal section: 1 to 20, default 5. */
export function clampRows(rows: number | null | undefined): number {
  if (rows === null || rows === undefined || !Number.isFinite(rows)) return DEFAULT_ROWS;
  return Math.min(MAX_ROWS, Math.max(1, Math.trunc(rows)));
}

/**
 * Splits the choices into the prioritized block (in the order typed) and the rest
 * (in column order). Entries match a label, ignoring case and surrounding spaces.
 * Unknown and repeated entries are ignored.
 */
export function splitChoices(
  choices: Choice[],
  prioritized: string | null | undefined
): { priority: Choice[]; normal: Choice[] } {
  const normalize = (text: string) => text.trim().toLowerCase();
  const priority: Choice[] = [];
  for (const entry of (prioritized ?? "").split(",").map(normalize)) {
    if (!entry) continue;
    const match = choices.find((c) => normalize(c.label) === entry);
    if (match && !priority.includes(match)) priority.push(match);
  }
  return { priority, normal: choices.filter((c) => !priority.includes(c)) };
}

/** Adds or removes one value of a multi-select, leaving every other value alone. */
export function toggleValue(selected: number[], value: number): number[] {
  return selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
}

/**
 * Selects or clears every listed choice. Selected values that are not listed (for
 * example, a choice hidden by a form script) are kept, because the user can't see them.
 */
export function setAll(selected: number[], choices: Choice[], on: boolean): number[] {
  const unlisted = selected.filter((v) => !choices.some((c) => c.value === v));
  return on ? [...unlisted, ...choices.map((c) => c.value)] : unlisted;
}
