import { describe, expect, it } from 'vitest';
import { createMockPublisherInboxItem as mk } from '../../test-utils/mockPublisherInboxItem';
import { publisherFillFor, fillLabels } from './publisherFillFor';

const target = (id: number, iconPath: string | null, nameReading: string | null) => ({
  id,
  iconPath,
  nameReading
});
const basis = {
  hasIcon: true,
  nameReading: 'みるく',
  reflectedPublisherId: null,
  iconRemembered: false,
  reflectedNameReading: null
};

describe('publisherFillFor', () => {
  it('選択が無ければ null', () => {
    expect(publisherFillFor(mk({ profileId: 1 }), null, new Map())).toBeNull();
  });

  it('選択が既定（覚えた対応 → 候補）のままならサーバーの fill を使う', () => {
    const fill = { icon: true, nameReading: false };
    const item = mk({ profileId: 1, candidate: { id: 5, name: 'a', via: 'name' }, fill });
    expect(publisherFillFor(item, { id: 5, name: 'a', created: false }, new Map())).toEqual(fill);
  });

  it('人が別の Publisher を選んだら、その行の値で計算し直す', () => {
    const item = mk({
      profileId: 1,
      candidate: { id: 5, name: 'a', via: 'name' },
      fill: { icon: false, nameReading: false },
      fillBasis: basis
    });
    const options = new Map([[9, target(9, null, null)]]);
    expect(publisherFillFor(item, { id: 9, name: 'z', created: false }, options)).toEqual({
      icon: true,
      nameReading: true
    });
    const filled = new Map([[9, target(9, '/icon.png', 'よみ')]]);
    expect(publisherFillFor(item, { id: 9, name: 'z', created: false }, filled)).toEqual({
      icon: false,
      nameReading: false
    });
  });

  it('選択肢に無い Publisher は判定できないので null', () => {
    const item = mk({ profileId: 1, fillBasis: basis });
    expect(publisherFillFor(item, { id: 9, name: 'z', created: false }, new Map())).toBeNull();
  });
});

describe('fillLabels', () => {
  it('入る項目名だけを並べる', () => {
    expect(fillLabels({ icon: true, nameReading: true })).toEqual(['アイコン', '読み']);
    expect(fillLabels({ icon: false, nameReading: true })).toEqual(['読み']);
    expect(fillLabels(null)).toEqual([]);
  });
});
