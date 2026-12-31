import { describe, expect, it } from 'vitest';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import type { CollectedResolved } from '../../services/api/inboxApi';
import { buildReviewRows } from '../fileMetadata/buildReviewRows';
import { buildCollectedMetadata } from './buildCollectedMetadata';

const OPTS = { supportedCurrencies: ['JPY'], canSetListPrice: false };

describe('buildCollectedMetadata - プラン', () => {
  it('planSuggestion を plan へ写す（planId は流さない）', () => {
    const resolved = makeCollectedResolved({
      planSuggestion: {
        creatorId: 21,
        planId: 7,
        name: 'スタンダード',
        fee: 500,
        currency: 'JPY',
        requiredFee: { amount: 300, currency: 'JPY' }
      }
    });
    const { metadata } = buildCollectedMetadata(resolved, OPTS);
    expect(metadata.plan).toEqual({
      creatorId: 21,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    });
  });

  it('planSuggestion が null なら plan のキーごと持たない', () => {
    const { metadata } = buildCollectedMetadata(makeCollectedResolved(), OPTS);
    expect(metadata).not.toHaveProperty('plan');
  });
});

describe('buildCollectedMetadata - タグ', () => {
  const resolved = makeCollectedResolved({
    resolved: {
      tags: [
        { name: '幻想', tagIds: [10], tagTitles: ['ファンタジー'] },
        { name: 'ファンタジー', tagIds: [10], tagTitles: ['ファンタジー'] },
        { name: '新しいタグ', tagIds: [], tagTitles: [] }
      ]
    }
  });

  it('別名は本来の名前で 1 つにまとめ、tagNames と tagIds の並びをそろえる', () => {
    const { metadata } = buildCollectedMetadata(resolved, OPTS);
    expect(metadata.tagNames).toEqual(['ファンタジー', '新しいタグ']);
    expect(metadata.tagIds).toEqual([[10], []]);
  });

  it('取り込みダイアログの要確認には、別名で届いた登録済みのタグを未登録として出さない', () => {
    const { metadata } = buildCollectedMetadata(resolved, OPTS);
    const rows = buildReviewRows({
      metadata,
      target: 'main',
      selection: null,
      creatorRoles: [],
      knownTagNames: ['ファンタジー'],
      dismissedTagNames: [],
      contentTypeChoices: [],
      contentTypeId: '',
      workFormatRow: null,
      maturityRatingRow: null,
      visibleRequired: [],
      requiredTitle: '',
      requiredPrimaryEntityName: '',
      primaryCreatorLabel: '作者'
    });
    expect(rows).toEqual([{ kind: 'tag', name: '新しいタグ' }]);
  });
});

describe('buildCollectedMetadata - パブリッシャー', () => {
  const withPayloadPublisher = (resolvedPublisher: CollectedResolved['resolved']['publisher']) =>
    makeCollectedResolved({
      collected: { payload: { creators: [], tagNames: [], publisher: '改名前の表記' } },
      resolved: { publisher: resolvedPublisher }
    });

  it('名前で引いたときは payload の表記をそのまま欄に出す', () => {
    const { metadata } = buildCollectedMetadata(
      withPayloadPublisher({ name: '改名前の表記', id: 5 }),
      OPTS
    );
    expect(metadata.publisher).toBe('改名前の表記');
    expect(metadata.publisherId).toBe(5);
  });

  it('サイト上の ID で決まったときは、欄に出る名前をマスタ上の名前にする（表示 = 保存）', () => {
    const { metadata } = buildCollectedMetadata(
      withPayloadPublisher({
        name: '改名前の表記',
        id: 5,
        matchedBy: 'externalId',
        publisherName: 'マスタ上の名前'
      }),
      OPTS
    );
    expect(metadata.publisher).toBe('マスタ上の名前');
    expect(metadata.publisherId).toBe(5);
  });

  it('payload に名前が無く ID だけでも、対応があればマスタ名が入る', () => {
    const { metadata } = buildCollectedMetadata(
      makeCollectedResolved({
        resolved: {
          publisher: {
            name: 'マスタ上の名前',
            id: 5,
            matchedBy: 'externalId',
            publisherName: 'マスタ上の名前'
          }
        }
      }),
      OPTS
    );
    expect(metadata.publisher).toBe('マスタ上の名前');
  });
});

describe('buildCollectedMetadata - 日付と日時', () => {
  const withPayload = (p: { releaseDate?: string; releasedAt?: string }) =>
    makeCollectedResolved({ collected: { payload: { creators: [], tagNames: [], ...p } } });

  it('日時は UTC へ、日付は releaseDate を正にして写す', () => {
    const { metadata } = buildCollectedMetadata(
      withPayload({ releaseDate: '2023-10-17', releasedAt: '2023-10-17T23:52:00+09:00' }),
      OPTS
    );
    expect(metadata.releaseDate).toBe('2023-10-17');
    expect(metadata.releasedAt).toBe('2023-10-17T14:52:00.000Z');
  });

  it('releaseDate が無ければ日時のオフセットでの日付', () => {
    const { metadata } = buildCollectedMetadata(
      withPayload({ releasedAt: '2023-10-17T23:52:00+09:00' }),
      OPTS
    );
    expect(metadata.releaseDate).toBe('2023-10-17');
  });

  it('日付だけなら releasedAt のキーを持たない', () => {
    const { metadata } = buildCollectedMetadata(withPayload({ releaseDate: '2023-10-17' }), OPTS);
    expect(metadata).not.toHaveProperty('releasedAt');
  });
});
