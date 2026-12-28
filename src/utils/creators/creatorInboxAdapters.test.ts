import { describe, it, expect } from 'vitest';
import { createMockCreatorInboxItem } from '../../test-utils/mockCreatorInboxItem';
import { toPayeeRef, toPlanCreatorItem } from './creatorInboxAdapters';

describe('toPlanCreatorItem', () => {
  it('名前・externalId を既存の PlanCreatorItem のキーへ写し、プランの要約を持ち込む', () => {
    const item = createMockCreatorInboxItem({ name: 'A', externalId: 'x/1' });
    const p = toPlanCreatorItem(item);
    expect(p).toMatchObject({
      platformId: 1,
      platform: 'pixivFANBOX',
      creatorExternalId: 'x/1',
      creatorName: 'A',
      planCount: 3,
      unregisteredCount: 2,
      goneUnboundCount: 0,
      plans: [],
      creator: null,
      match: null,
      lastReceivedAt: item.lastReceivedAt
    });
  });

  it('プランが無い人は 0 件・空配列', () => {
    const p = toPlanCreatorItem(createMockCreatorInboxItem({ plans: null }));
    expect(p).toMatchObject({
      planCount: 0,
      unregisteredCount: 0,
      goneUnboundCount: 0,
      plans: []
    });
  });
});

describe('toPayeeRef', () => {
  it('決済の案を取るフックが要る platform（名前）と payee（externalId）を返す', () => {
    const ref = toPayeeRef(createMockCreatorInboxItem({ externalId: 'p-9', name: 'B' }));
    expect(ref).toEqual({
      platformId: 1,
      platform: 'pixivFANBOX',
      payee: 'p-9',
      payeeName: 'B'
    });
  });
});
