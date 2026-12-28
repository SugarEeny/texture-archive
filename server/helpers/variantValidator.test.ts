// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { validateVariantTags } from './variantValidator';

describe('validateVariantTags', () => {
  it('バリアントのタグが空なら valid=true', () => {
    const result = validateVariantTags([], [1, 2]);
    expect(result).toEqual({ valid: true, conflicts: [] });
  });

  it('メインのタグが空なら valid=true', () => {
    const result = validateVariantTags([1], []);
    expect(result).toEqual({ valid: true, conflicts: [] });
  });

  it('重複しない tagId は valid=true', () => {
    const result = validateVariantTags([3, 4], [1, 2]);
    expect(result).toEqual({ valid: true, conflicts: [] });
  });

  it('重複する tagId がある場合は valid=false かつ conflicts に含まれる', () => {
    const result = validateVariantTags([1, 3], [1, 2]);
    expect(result.valid).toBe(false);
    expect(result.conflicts).toEqual([1]);
  });

  it('複数の重複 tagId はすべて conflicts に含まれる', () => {
    const result = validateVariantTags([1, 2, 3], [1, 2]);
    expect(result.valid).toBe(false);
    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts).toContain(1);
    expect(result.conflicts).toContain(2);
  });
});
