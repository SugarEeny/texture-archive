import { describe, it, expect } from 'vitest';
import type { PublisherInboxItem } from '../../services/api/inboxPublishersApi';
import {
  filterPublisherRows,
  countUnconfirmed,
  countNoCandidate,
  collectConfirmAllTargets,
  publisherRowTag,
  type PublisherSelection
} from './publisherInboxView';

function item(over: Partial<PublisherInboxItem> & { profileId: number }): PublisherInboxItem {
  return {
    platformId: 1,
    platform: 'Fanbox',
    externalId: `ext${over.profileId}`,
    name: `名前${over.profileId}`,
    nameReading: null,
    iconUrl: null,
    lastSeenAt: '2026-10-01T00:00:00.000Z',
    remembered: null,
    candidate: null,
    fill: null,
    fillBasis: {
      hasIcon: false,
      nameReading: null,
      reflectedPublisherId: null,
      iconRemembered: false,
      reflectedNameReading: null
    },
    ...over
  };
}

const cand = (id: number, via: 'name' | 'alias' = 'name') => ({ id, name: `P${id}`, via });
const sel = (id: number, name = `P${id}`, created = false): PublisherSelection => ({
  id,
  name,
  created
});
const none = () => null;

describe('countUnconfirmed / countNoCandidate', () => {
  const items = [
    item({ profileId: 1, candidate: cand(10) }),
    item({ profileId: 2 }),
    item({ profileId: 3, remembered: { id: 5, name: 'X' } })
  ];
  it('未確定だけ数える', () => expect(countUnconfirmed(items)).toBe(2));
  it('候補なしは未確定で candidate が無い行', () => expect(countNoCandidate(items)).toBe(1));
});

describe('filterPublisherRows', () => {
  const items = [
    item({ profileId: 1, name: 'ミルク', nameReading: 'みるく' }),
    item({ profileId: 2, name: 'Zed', remembered: { id: 5, name: 'ゼッド' } })
  ];
  it('確定済みを隠す（既定）', () => {
    const r = filterPublisherRows(items, { showConfirmed: false, query: '', selectionOf: none });
    expect(r.map((i) => i.profileId)).toEqual([1]);
  });
  it('確定済みも表示', () => {
    const r = filterPublisherRows(items, { showConfirmed: true, query: '', selectionOf: none });
    expect(r).toHaveLength(2);
  });
  it('読みの検索はかなを区別しない', () => {
    const base = { showConfirmed: true, selectionOf: none };
    const r = filterPublisherRows(items, { ...base, query: 'ミルク' });
    expect(r.map((i) => i.profileId)).toEqual([1]);
    const r2 = filterPublisherRows(items, { ...base, query: 'みるく' });
    expect(r2.map((i) => i.profileId)).toEqual([1]);
  });
  it('対応先の名前（今の選択）にも当てる', () => {
    const r = filterPublisherRows(items, {
      showConfirmed: true,
      query: 'ゼッド',
      selectionOf: (i) => (i.profileId === 2 ? sel(5, 'ゼッド') : null)
    });
    expect(r.map((i) => i.profileId)).toEqual([2]);
  });
});

describe('collectConfirmAllTargets', () => {
  it('未確定かつ candidate ありの行だけ。publisherId は今の選択', () => {
    const items = [
      item({ profileId: 1, candidate: cand(10) }),
      item({ profileId: 2 }),
      item({ profileId: 3, candidate: cand(30), remembered: { id: 30, name: 'P30' } }),
      item({ profileId: 4, candidate: cand(40) })
    ];
    // 2 は候補なしで人が選んだ行（含めない）。4 は選択を外した行（含めない）
    const selectionOf = (i: PublisherInboxItem) =>
      i.profileId === 1 ? sel(11) : i.profileId === 2 ? sel(99) : null;
    const r = collectConfirmAllTargets(items, selectionOf);
    expect(r).toEqual([{ item: items[0], publisherId: 11 }]);
  });
});

describe('publisherRowTag', () => {
  it('確定済み', () => {
    const i = item({ profileId: 1, remembered: { id: 1, name: 'a' } });
    expect(publisherRowTag(i, sel(1))).toBe('confirmed');
  });
  it('作成した行', () => {
    expect(publisherRowTag(item({ profileId: 1 }), sel(7, 'N', true))).toBe('created');
  });
  it('本名・別名で一致（選択が候補のまま）', () => {
    const n = item({ profileId: 1, candidate: cand(10, 'name') });
    const a = item({ profileId: 1, candidate: cand(10, 'alias') });
    expect(publisherRowTag(n, sel(10))).toBe('name');
    expect(publisherRowTag(a, sel(10))).toBe('alias');
  });
  it('未選択で候補なしは none', () => {
    expect(publisherRowTag(item({ profileId: 1 }), null)).toBe('none');
  });
  it('候補と別のものを人が選んだら印なし', () => {
    expect(publisherRowTag(item({ profileId: 1, candidate: cand(10) }), sel(20))).toBeNull();
  });
});
