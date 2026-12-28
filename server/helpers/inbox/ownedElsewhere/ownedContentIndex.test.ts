import { describe, expect, it } from 'vitest';
import type { TitleIndex, TitleIndexRow } from '../../titleCarryover/titleIndexCache';
import { deriveOwnedContentIndex } from './ownedContentIndex';
import { titleKey } from './titleCompare';

const row = (id: number, title: string): TitleIndexRow => ({
  id,
  title,
  stem: title,
  thumbnailPath: null,
  maturityRatingId: null,
  createdAt: new Date(0)
});
const indexOf = (rows: TitleIndexRow[]): TitleIndex => ({ rows, byStem: new Map() });

describe('deriveOwnedContentIndex', () => {
  it('同じ TitleIndex なら派生を使い回し、別の TitleIndex なら作り直す', () => {
    const a = indexOf([row(1, '魔女の旅')]);
    expect(deriveOwnedContentIndex(a)).toBe(deriveOwnedContentIndex(a));
    expect(deriveOwnedContentIndex(indexOf([row(1, '魔女の旅')]))).not.toBe(
      deriveOwnedContentIndex(a)
    );
  });

  it('【】付き題名と素の題名が同じ byKey のバケットに入る', () => {
    const d = deriveOwnedContentIndex(indexOf([row(1, '【50%OFF】魔女の旅'), row(2, '魔女の旅')]));
    expect(d.byKey.get(titleKey('魔女の旅'))).toEqual([1, 2]);
    expect(d.infoById.get(1)?.volume).toBeNull();
  });

  it('key が空の題名は byKey に載せない（infoById には載る）', () => {
    const d = deriveOwnedContentIndex(indexOf([row(1, '！！')]));
    expect(d.byKey.size).toBe(0);
    expect(d.infoById.has(1)).toBe(true);
  });
});
