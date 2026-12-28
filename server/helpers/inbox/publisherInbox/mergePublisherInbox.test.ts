import { describe, expect, it } from 'vitest';
import {
  countPendingPublishers,
  mergePublisherInbox,
  sitePublisherKey,
  type MergePublisherProfileRow,
  type PublisherCandidateMatch,
  type PublisherTargetRow
} from './mergePublisherInbox';

function prof(over: Partial<MergePublisherProfileRow> = {}): MergePublisherProfileRow {
  return {
    id: 7,
    platformId: 1,
    platform: 'サイト A',
    publisherExternalId: 'circle-1',
    name: '月影工房',
    nameReading: 'つきかげこうぼう',
    iconPath: '.inbox/publisher-profiles/7/icon-abc.png',
    reflectedPublisherId: null,
    reflectedIconHash: null,
    reflectedNameReading: null,
    lastSeenAt: new Date('2026-10-01T00:00:00.000Z'),
    ...over
  };
}

const pub = (over: Partial<PublisherTargetRow> = {}): PublisherTargetRow => ({
  id: 11,
  name: '月影工房',
  iconPath: null,
  nameReading: null,
  ...over
});

const noRemembered = new Map<string, PublisherTargetRow>();
const noCandidates = new Map<string, PublisherCandidateMatch>();

describe('mergePublisherInbox', () => {
  it('対応の無い行は、名前で引けた候補を既定の対応先にして入る項目を出す', () => {
    const [item] = mergePublisherInbox({
      profiles: [prof()],
      remembered: noRemembered,
      candidates: new Map([['月影工房', { target: pub(), via: 'name' as const }]])
    });
    expect(item).toEqual({
      profileId: 7,
      platformId: 1,
      platform: 'サイト A',
      externalId: 'circle-1',
      name: '月影工房',
      nameReading: 'つきかげこうぼう',
      iconUrl: '/api/inbox/publisher-profiles/7/icon?v=icon-abc.png',
      lastSeenAt: '2026-10-01T00:00:00.000Z',
      remembered: null,
      candidate: { id: 11, name: '月影工房', via: 'name' },
      fill: { icon: true, nameReading: true },
      fillBasis: {
        hasIcon: true,
        nameReading: 'つきかげこうぼう',
        reflectedPublisherId: null,
        iconRemembered: false,
        reflectedNameReading: null
      }
    });
  });

  it('候補が無ければ candidate と fill は null', () => {
    const [item] = mergePublisherInbox({
      profiles: [prof({ iconPath: null })],
      remembered: noRemembered,
      candidates: noCandidates
    });
    expect(item).toMatchObject({ candidate: null, fill: null, iconUrl: null });
  });

  it('確定済みの行は覚えた対応先で fill を出し、候補は引かない', () => {
    // 確定済みの行に候補を出すと、覚えた対応と別の Publisher が既定に見えてしまう
    const [item] = mergePublisherInbox({
      profiles: [
        prof({
          reflectedPublisherId: 20,
          reflectedIconHash: 'h',
          reflectedNameReading: 'つきかげこうぼう'
        })
      ],
      remembered: new Map([
        [sitePublisherKey(1, 'circle-1'), pub({ id: 20, name: '月影工房（旧）' })]
      ]),
      candidates: new Map([['月影工房', { target: pub(), via: 'name' as const }]])
    });
    expect(item).toMatchObject({
      remembered: { id: 20, name: '月影工房（旧）' },
      candidate: null,
      fill: { icon: false, nameReading: false },
      fillBasis: { reflectedPublisherId: 20, iconRemembered: true }
    });
  });

  it('前に埋めた画像と今届いている画像が違えば、印は無いものとして入る項目に出す', () => {
    // 受け皿の画像のファイル名には中身の sha256 の先頭 12 桁が入るので、画像を読まずに比べられる
    const [item] = mergePublisherInbox({
      profiles: [
        prof({
          iconPath: '.inbox/publisher-profiles/7/icon-111111111111.png',
          reflectedPublisherId: 11,
          reflectedIconHash: '222222222222' + 'f'.repeat(52)
        })
      ],
      remembered: new Map([[sitePublisherKey(1, 'circle-1'), pub()]]),
      candidates: noCandidates
    });
    expect(item.fillBasis.iconRemembered).toBe(false);
    expect(item.fill?.icon).toBe(true);
  });

  it('前に埋めた画像と同じ画像なら、印として扱い入らない', () => {
    const [item] = mergePublisherInbox({
      profiles: [
        prof({
          iconPath: '.inbox/publisher-profiles/7/icon-111111111111.png',
          reflectedPublisherId: 11,
          reflectedIconHash: '111111111111' + 'f'.repeat(52)
        })
      ],
      remembered: new Map([[sitePublisherKey(1, 'circle-1'), pub()]]),
      candidates: noCandidates
    });
    expect(item.fillBasis.iconRemembered).toBe(true);
    expect(item.fill?.icon).toBe(false);
  });

  it('ファイル名からハッシュを読めなければ、印があるものとして控えめに倒す', () => {
    const [item] = mergePublisherInbox({
      profiles: [
        prof({
          iconPath: '.inbox/publisher-profiles/7/icon.png',
          reflectedPublisherId: 11,
          reflectedIconHash: '111111111111' + 'f'.repeat(52)
        })
      ],
      remembered: new Map([[sitePublisherKey(1, 'circle-1'), pub()]]),
      candidates: noCandidates
    });
    expect(item.fillBasis.iconRemembered).toBe(true);
  });

  it('別名で引けた候補は via が alias', () => {
    const [item] = mergePublisherInbox({
      profiles: [prof({ name: 'ネコマンマ堂' })],
      remembered: noRemembered,
      candidates: new Map([
        ['ネコマンマ堂', { target: pub({ id: 12, name: 'ねこまんま堂' }), via: 'alias' as const }]
      ])
    });
    expect(item.candidate).toEqual({ id: 12, name: 'ねこまんま堂', via: 'alias' });
  });

  it('対応先に値があれば入る項目は false', () => {
    const [item] = mergePublisherInbox({
      profiles: [prof()],
      remembered: noRemembered,
      candidates: new Map([
        ['月影工房', { target: pub({ iconPath: 'publishers/11.png' }), via: 'name' as const }]
      ])
    });
    expect(item.fill).toEqual({ icon: false, nameReading: true });
  });

  it('対応の鍵はサイトと ID の組。同じ ID でもサイトが違えば別の行', () => {
    const items = mergePublisherInbox({
      profiles: [prof({ id: 1, platformId: 1 }), prof({ id: 2, platformId: 2 })],
      remembered: new Map([[sitePublisherKey(2, 'circle-1'), pub({ id: 30 })]]),
      candidates: noCandidates
    });
    const byId = new Map(items.map((i) => [i.profileId, i]));
    expect(byId.get(1)?.remembered).toBeNull();
    expect(byId.get(2)?.remembered).toEqual({ id: 30, name: '月影工房' });
  });

  it('並びは最後に届いた時刻の新しい順、同時刻なら id の大きい順', () => {
    const items = mergePublisherInbox({
      profiles: [
        prof({ id: 1, lastSeenAt: new Date('2026-10-01T00:00:00.000Z') }),
        prof({ id: 2, lastSeenAt: new Date('2026-10-03T00:00:00.000Z') }),
        prof({ id: 3, lastSeenAt: new Date('2026-10-01T00:00:00.000Z') })
      ],
      remembered: noRemembered,
      candidates: noCandidates
    });
    expect(items.map((i) => i.profileId)).toEqual([2, 3, 1]);
  });
});

describe('countPendingPublishers', () => {
  it('対応を覚えていないプロフィールだけ数える', () => {
    expect(
      countPendingPublishers({
        profiles: [
          { platformId: 1, publisherExternalId: 'a' },
          { platformId: 1, publisherExternalId: 'b' },
          { platformId: 2, publisherExternalId: 'a' }
        ],
        rememberedKeys: new Set([sitePublisherKey(1, 'a')])
      })
    ).toBe(2);
  });
});
