import { describe, expect, it } from 'vitest';
import { payeeKey, type PayeeCreatorMatch } from '../payments/payeeCreator';
import type { PayeeAggregate } from '../payments/payeeAggregates';
import type { PlanCreatorGroup } from '../plans/planCreators';
import {
  countPendingCreators,
  isProfilePending,
  mergeCreatorInbox,
  type MergeProfileRow
} from './mergeCreatorInbox';

function payee(over: Partial<PayeeAggregate> = {}): PayeeAggregate {
  return {
    platformId: 1,
    platform: 'fanbox',
    payeeExternalId: 'p1',
    payeeName: '決済名',
    pendingCount: 0,
    importedCount: 2,
    latestPaidDay: '2026-01-10',
    open: { new: 0, extend: 0, review: 0, end: 0 },
    ...over
  };
}

function plan(over: Partial<PlanCreatorGroup> = {}): PlanCreatorGroup {
  return {
    platformId: 1,
    platform: 'fanbox',
    creatorExternalId: 'p1',
    creatorName: 'プラン名',
    lastReceivedAt: '2026-02-01T00:00:00.000Z',
    planCount: 1,
    unregisteredCount: 0,
    goneUnboundCount: 0,
    plans: [],
    ...over
  };
}

function prof(over: Partial<MergeProfileRow> = {}): MergeProfileRow {
  return {
    id: 7,
    platformId: 1,
    platform: 'fanbox',
    creatorExternalId: 'p1',
    name: 'プロフィール名',
    lastSeenAt: new Date('2026-03-01T00:00:00.000Z'),
    reflectedCreatorId: null,
    ...over
  };
}

const none = new Map<string, PayeeCreatorMatch>();
const remembered = (id: number): PayeeCreatorMatch => ({
  creator: { id, name: 'マスタ' },
  match: 'remembered',
  candidates: []
});

describe('isProfilePending', () => {
  it('覚えた対応が無ければ未処理', () => {
    expect(isProfilePending(null, null)).toBe(true);
    expect(isProfilePending(3, null)).toBe(true);
  });
  it('反映先が覚えた対応と違えば未処理、同じなら処理済み', () => {
    expect(isProfilePending(null, 3)).toBe(true);
    expect(isProfilePending(2, 3)).toBe(true);
    expect(isProfilePending(3, 3)).toBe(false);
  });
});

describe('mergeCreatorInbox', () => {
  it('3 種を鍵で 1 人に束ね、名前はプロフィール → プラン → 決済の順', () => {
    const [item] = mergeCreatorInbox({
      payees: [payee()],
      plans: [plan()],
      profiles: [prof()],
      resolved: none
    });
    expect(item.name).toBe('プロフィール名');
    expect(item.payments?.latestPaidDay).toBe('2026-01-10');
    expect(item.plans?.planCount).toBe(1);
    expect(item.profile).toEqual({ id: 7, pending: true });

    const [noProfile] = mergeCreatorInbox({
      payees: [payee()],
      plans: [plan()],
      profiles: [],
      resolved: none
    });
    expect(noProfile.name).toBe('プラン名');
    expect(noProfile.profile).toBeNull();

    const [payOnly] = mergeCreatorInbox({
      payees: [payee()],
      plans: [],
      profiles: [],
      resolved: none
    });
    expect(payOnly.name).toBe('決済名');
    expect(payOnly.plans).toBeNull();
  });

  it('片方だけの人も含め、別プラットフォームの同じ ID は別人', () => {
    const items = mergeCreatorInbox({
      payees: [payee({ payeeExternalId: 'a' })],
      plans: [plan({ creatorExternalId: 'b' })],
      profiles: [prof({ creatorExternalId: 'c' }), prof({ id: 8, platformId: 2 })],
      resolved: none
    });
    expect(items).toHaveLength(4);
  });

  it('platform 名は決済 → プラン → プロフィールの順で取る', () => {
    const [item] = mergeCreatorInbox({
      payees: [],
      plans: [],
      profiles: [prof({ platform: 'ci-en' })],
      resolved: none
    });
    expect(item.platform).toBe('ci-en');
    const [withPlan] = mergeCreatorInbox({
      payees: [],
      plans: [plan({ platform: 'plan-site' })],
      profiles: [prof({ platform: 'ci-en' })],
      resolved: none
    });
    expect(withPlan.platform).toBe('plan-site');
  });

  it('lastReceivedAt は 3 種の最大', () => {
    const [a] = mergeCreatorInbox({
      payees: [payee({ latestPaidDay: '2026-05-01' })],
      plans: [plan()],
      profiles: [prof()],
      resolved: none
    });
    expect(a.lastReceivedAt).toBe('2026-05-01T00:00:00.000Z');
    const [b] = mergeCreatorInbox({
      payees: [payee()],
      plans: [plan()],
      profiles: [prof()],
      resolved: none
    });
    expect(b.lastReceivedAt).toBe('2026-03-01T00:00:00.000Z');
  });

  it('解決結果を載せ、覚えた対応に反映済みなら profile.pending は false', () => {
    const key = payeeKey(1, 'p1');
    const [item] = mergeCreatorInbox({
      payees: [payee()],
      plans: [],
      profiles: [prof({ reflectedCreatorId: 5 })],
      resolved: new Map([[key, remembered(5)]])
    });
    expect(item.creator).toEqual({ id: 5, name: 'マスタ' });
    expect(item.match).toBe('remembered');
    expect(item.profile?.pending).toBe(false);
  });

  it('名前一致(match=name)は覚えた対応ではないので profile は未処理のまま', () => {
    const [item] = mergeCreatorInbox({
      payees: [],
      plans: [],
      profiles: [prof({ reflectedCreatorId: 5 })],
      resolved: new Map([
        [
          payeeKey(1, 'p1'),
          {
            creator: { id: 5, name: 'x' },
            match: 'name',
            candidates: [{ id: 5, name: 'x', distinguishingText: null, via: 'name' }]
          }
        ]
      ])
    });
    expect(item.profile?.pending).toBe(true);
    expect(item.creatorCandidates).toHaveLength(1);
  });

  it('並びは 未処理あり → lastReceivedAt が新しい順 → 名前', () => {
    const clean = { open: { new: 0, extend: 0, review: 0, end: 0 } };
    const items = mergeCreatorInbox({
      payees: [
        payee({
          payeeExternalId: 'old-clean',
          payeeName: 'い',
          latestPaidDay: '2026-01-01',
          ...clean
        }),
        payee({
          payeeExternalId: 'new-clean',
          payeeName: 'あ',
          latestPaidDay: '2026-04-01',
          ...clean
        }),
        payee({
          payeeExternalId: 'same-b',
          payeeName: 'ろ',
          latestPaidDay: '2026-04-01',
          ...clean
        }),
        payee({
          payeeExternalId: 'open',
          payeeName: 'う',
          latestPaidDay: '2025-01-01',
          open: { new: 0, extend: 0, review: 0, end: 1 }
        })
      ],
      plans: [],
      profiles: [],
      resolved: none
    });
    expect(items.map((i) => i.externalId)).toEqual(['open', 'new-clean', 'same-b', 'old-clean']);
  });

  it('未処理の判定: 決済は open 合計、プランは未登録 + 廃止待ち、プロフィールは pending', () => {
    const base = { open: { new: 0, extend: 0, review: 0, end: 0 } };
    const items = mergeCreatorInbox({
      payees: [payee({ payeeExternalId: 'pay', latestPaidDay: '2020-01-01', ...base })],
      plans: [
        plan({
          creatorExternalId: 'gone',
          lastReceivedAt: '2020-01-01T00:00:00.000Z',
          goneUnboundCount: 1
        }),
        plan({ creatorExternalId: 'done', lastReceivedAt: '2030-01-01T00:00:00.000Z' })
      ],
      profiles: [prof({ creatorExternalId: 'pf', lastSeenAt: new Date('2020-01-01') })],
      resolved: new Map([[payeeKey(1, 'done'), remembered(1)]])
    });
    // done は最新でも未処理が無いので、未処理の gone・pf（同時刻は名前順）の後ろ
    expect(items.map((i) => i.externalId)).toEqual(['gone', 'pf', 'done', 'pay']);
  });
});

describe('countPendingCreators', () => {
  const k = (id: string) => payeeKey(1, id);

  it('3 種の未処理の鍵の和集合を数える（同じ人は 1 人）', () => {
    const n = countPendingCreators({
      pendingPaymentKeys: [k('a'), k('b')],
      unregisteredPlanKeys: [k('b'), k('c')],
      profiles: [{ platformId: 1, creatorExternalId: 'd', reflectedCreatorId: null }],
      remembered: new Map()
    });
    expect(n).toBe(4);
  });

  it('プロフィールは反映先が覚えた対応と同じなら数えない', () => {
    const n = countPendingCreators({
      pendingPaymentKeys: [],
      unregisteredPlanKeys: [],
      profiles: [
        { platformId: 1, creatorExternalId: 'ok', reflectedCreatorId: 3 },
        { platformId: 1, creatorExternalId: 'moved', reflectedCreatorId: 2 },
        { platformId: 1, creatorExternalId: 'unmapped', reflectedCreatorId: 3 }
      ],
      remembered: new Map([
        [k('ok'), 3],
        [k('moved'), 3]
      ])
    });
    expect(n).toBe(2);
  });

  it('何も無ければ 0', () => {
    expect(
      countPendingCreators({
        pendingPaymentKeys: [],
        unregisteredPlanKeys: [],
        profiles: [],
        remembered: new Map()
      })
    ).toBe(0);
  });
});
