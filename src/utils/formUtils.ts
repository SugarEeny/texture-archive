/**
 * Utility functions for detecting form changes
 */

/**
 * Normalize values for comparison (treats null, undefined, and empty string as equivalent)
 */
export function normalize(val: unknown): string {
  return val === null || val === undefined ? '' : String(val);
}

/**
 * Check if two values are different using "sloppy equality"
 * (treats null, undefined, and '' as equal)
 */
export function isDifferent(val1: unknown, val2: unknown): boolean {
  return normalize(val1) !== normalize(val2);
}

/**
 * Check if two arrays are equal (using JSON comparison)
 */
export function arraysEqual(a: unknown[], b: unknown[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Sort and compare arrays (order-insensitive comparison)
 */
export function sortedArraysEqual(a: unknown[], b: unknown[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

/**
 * Compare creator lists for equality
 */
export function creatorsEqual(
  creators1: { roleId: string; name: string }[],
  creators2: { roleId: string; name: string }[]
): boolean {
  return (
    JSON.stringify(creators1.map((c) => ({ roleId: c.roleId, name: c.name }))) ===
    JSON.stringify(creators2.map((c) => ({ roleId: c.roleId, name: c.name })))
  );
}
