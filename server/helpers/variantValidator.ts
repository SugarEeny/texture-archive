export function validateVariantTags(
  variantTagIds: number[],
  mainTagIds: number[]
): { valid: boolean; conflicts: number[] } {
  const mainSet = new Set(mainTagIds);
  const conflicts = variantTagIds.filter((id) => mainSet.has(id));
  return { valid: conflicts.length === 0, conflicts };
}
