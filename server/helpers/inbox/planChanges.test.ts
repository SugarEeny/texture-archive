// @vitest-environment node
/**
 * planRow.ts から切り出した純関数（DB を使わない）。
 * 既存の applyPlan.test.ts で覆えていない「定価が2件以上ある」分岐と、
 * `PlanChange.replaces` / `before`（置き換え前の値）の組み立てを中心に確認する。
 */
import { describe, it, expect } from 'vitest';
import { ALL_FIELDS, type ApplyOptions } from './applyPlanTypes';
import { buildPlanChanges, type BuildPlanChangesParams } from './planChanges';
import type { MetadataPatch } from '../../../src/utils/fileMetadata/applyMetadataImport';
import { NO_PROVISIONAL } from './provisionalValues';

const DEFAULT_OPTIONS: ApplyOptions = { fields: ALL_FIELDS, overwrite: false };
const OVERWRITE_OPTIONS: ApplyOptions = { fields: ALL_FIELDS, overwrite: true };

const EMPTY_CURRENT: BuildPlanChangesParams['current'] = {
  title: '',
  publisherName: '',
  seriesName: '',
  volNumber: '',
  releaseDate: '',
  releasedAt: null,
  url: '',
  contentTypeName: '',
  maturityRatingName: ''
};

function contentWith(
  overrides: Partial<BuildPlanChangesParams['content']> = {}
): BuildPlanChangesParams['content'] {
  return {
    contentCreatorAssignments: [],
    contentTagAssignments: [],
    priceRecords: [],
    description: null,
    ...overrides
  };
}

/** 既定値をまとめた呼び出し。テストは変える箇所だけ渡す */
function callBuildPlanChanges(overrides: Partial<BuildPlanChangesParams>) {
  return buildPlanChanges({
    patch: {},
    metadataPurchase: undefined,
    content: contentWith(),
    current: EMPTY_CURRENT,
    collectedThumbnailPath: null,
    options: DEFAULT_OPTIONS,
    hasPaidPrice: false,
    hasThumbnail: false,
    provisional: NO_PROVISIONAL,
    ...overrides
  });
}

describe('buildPlanChanges - 定価', () => {
  it('定価が2件以上あるとスキップし、理由を notes に返す', () => {
    const patch: MetadataPatch = { listPrice: { price: 999, currency: 'JPY' } };
    const result = callBuildPlanChanges({
      patch,
      content: contentWith({
        priceRecords: [
          { id: 'r1', priceType: 'list', price: null, currency: 'JPY' },
          { id: 'r2', priceType: 'list', price: null, currency: 'JPY' }
        ]
      })
    });
    expect(result.list).toBeNull();
    expect(result.changes).toEqual([]);
    expect(result.notes).toEqual(['定価が2件以上あるため触りません']);
  });

  it('定価が1件以下なら書き換え先として計画に載る', () => {
    const patch: MetadataPatch = { listPrice: { price: 999, currency: 'JPY' } };
    const result = callBuildPlanChanges({
      patch,
      content: contentWith({
        priceRecords: [{ id: 'r1', priceType: 'list', price: null, currency: 'JPY' }]
      })
    });
    expect(result.list).toEqual({ price: 999, currency: 'JPY', recordId: 'r1' });
    expect(result.changes).toEqual([{ key: 'list', value: '999 JPY', replaces: false }]);
    expect(result.notes).toEqual([]);
  });
});

describe('buildPlanChanges - changes の並び順', () => {
  it('基本情報 → タグ/クレジット → 金額 → 説明文 → サムネイルの順で並ぶ', () => {
    const patch: MetadataPatch = {
      title: '新題名',
      creators: [{ id: null, name: '作者A', roleId: 'author' }],
      tags: [{ id: null, name: 'タグA' }],
      purchase: { price: 500, currency: 'JPY', purchasedAt: '2026-09-01' },
      listPrice: { price: 600, currency: 'JPY' },
      description: '紹介文の中身',
      thumbnailUrl: 'https://example.test/thumb.png'
    };
    const result = callBuildPlanChanges({
      patch,
      collectedThumbnailPath: 'collected/1/thumb.png'
    });
    expect(result.changes.map((c) => c.key)).toEqual([
      'title',
      'creators',
      'tags',
      'paid',
      'list',
      'description',
      'thumbnail'
    ]);
  });
});

describe('buildPlanChanges - replaces / before（置き換え前の値）', () => {
  it('既定モードでは、空欄を埋める変更でも replaces は false で before は付かない', () => {
    const patch: MetadataPatch = { title: '採録の題名', releaseDate: '2026-02-01' };
    const result = callBuildPlanChanges({ patch, options: DEFAULT_OPTIONS });
    const title = result.changes.find((c) => c.key === 'title');
    const releaseDate = result.changes.find((c) => c.key === 'releaseDate');
    expect(title).toEqual({ key: 'title', value: '採録の題名', replaces: false });
    expect(releaseDate).toEqual({
      key: 'releaseDate',
      value: '2026-02-01',
      replaces: false
    });
  });

  it('日時が届いたら update に releaseDate と releasedAt を載せ、変更点には UTC の瞬間を添える', () => {
    const patch: MetadataPatch = {
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T14:52:00.000Z'
    };
    const result = callBuildPlanChanges({ patch, options: DEFAULT_OPTIONS });
    expect(result.update).toMatchObject({
      releaseDate: '2026-02-01',
      releasedAt: '2026-02-01T14:52:00.000Z'
    });
    expect(result.changes.find((c) => c.key === 'releaseDate')).toEqual({
      key: 'releaseDate',
      value: '2026-02-01',
      replaces: false,
      releasedAt: '2026-02-01T14:52:00.000Z'
    });
  });

  it('日付だけなら update に releasedAt のキーを載せない', () => {
    const patch: MetadataPatch = { releaseDate: '2026-02-01' };
    const result = callBuildPlanChanges({ patch, options: OVERWRITE_OPTIONS });
    expect(result.update).not.toHaveProperty('releasedAt');
  });

  it('置き換え前の日時があれば beforeReleasedAt に添える', () => {
    const patch: MetadataPatch = { releaseDate: '2026-02-01' };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      current: {
        ...EMPTY_CURRENT,
        releaseDate: '2026-01-01',
        releasedAt: '2026-01-01T03:00:00.000Z'
      }
    });
    expect(result.changes.find((c) => c.key === 'releaseDate')).toMatchObject({
      replaces: true,
      before: '2026-01-01',
      beforeReleasedAt: '2026-01-01T03:00:00.000Z'
    });
  });

  it('上書きモードで現在値がある基本情報を置き換えると、before に現在値の表示文字列が入る', () => {
    const patch: MetadataPatch = {
      title: '採録の題名',
      releaseDate: '2026-02-01',
      contentTypeId: 'novel'
    };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      current: {
        ...EMPTY_CURRENT,
        title: '人が付けた題名',
        releaseDate: '2025-01-01',
        contentTypeName: '漫画'
      }
    });
    expect(result.changes.find((c) => c.key === 'title')).toEqual({
      key: 'title',
      value: '採録の題名',
      replaces: true,
      before: '人が付けた題名'
    });
    expect(result.changes.find((c) => c.key === 'releaseDate')).toEqual({
      key: 'releaseDate',
      value: '2026-02-01',
      replaces: true,
      before: '2025-01-01'
    });
    expect(result.changes.find((c) => c.key === 'contentType')).toEqual({
      key: 'contentType',
      value: 'novel',
      replaces: true,
      before: '漫画'
    });
  });

  it('上書きモードでも現在値が空なら、空欄を埋めるだけなので replaces は false', () => {
    const patch: MetadataPatch = { title: '採録の題名' };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      current: EMPTY_CURRENT
    });
    expect(result.changes.find((c) => c.key === 'title')).toEqual({
      key: 'title',
      value: '採録の題名',
      replaces: false
    });
  });

  it('上書きモードで購入価格を置き換えるとき、before が「1,100 JPY」の形になる', () => {
    const patch: MetadataPatch = {
      purchase: { price: 1320, currency: 'JPY', purchasedAt: '2026-02-01T00:00:00.000Z' }
    };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      content: contentWith({
        priceRecords: [{ id: 'r1', priceType: 'paid', price: 1100, currency: 'JPY' }]
      })
    });
    expect(result.changes.find((c) => c.key === 'paid')).toEqual({
      key: 'paid',
      value: '1320 JPY',
      replaces: true,
      before: '1,100 JPY'
    });
  });

  // 時刻を出さないサイトの購入日は、価格記録でも時刻不明の暦の日付にする
  it('購入日が日付だけなら paid は時刻不明（UTC 0 時の暦の日付）', () => {
    const patch: MetadataPatch = {
      purchase: { price: 1320, currency: 'JPY', purchasedAt: '2026-02-01' }
    };
    const result = callBuildPlanChanges({ patch, options: DEFAULT_OPTIONS });
    expect(result.paid?.acquiredAt.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(result.paid?.acquiredTimeKnown).toBe(false);
  });

  it('購入日が日時なら paid は時刻あり', () => {
    const patch: MetadataPatch = {
      purchase: { price: 1320, currency: 'JPY', purchasedAt: '2026-02-01T04:24:00.000Z' }
    };
    const result = callBuildPlanChanges({ patch, options: DEFAULT_OPTIONS });
    expect(result.paid?.acquiredAt.toISOString()).toBe('2026-02-01T04:24:00.000Z');
    expect(result.paid?.acquiredTimeKnown).toBe(true);
  });

  it('既定モードでは、金額は既存が無いときしか計画に載らないので before は付かない', () => {
    const patch: MetadataPatch = {
      purchase: { price: 1320, currency: 'JPY', purchasedAt: '2026-02-01T00:00:00.000Z' }
    };
    const result = callBuildPlanChanges({ patch, options: DEFAULT_OPTIONS });
    expect(result.changes.find((c) => c.key === 'paid')).toEqual({
      key: 'paid',
      value: '1320 JPY',
      replaces: false
    });
  });

  it('タグ・クレジットは追加のみなので、上書きモードでも replaces は false で before は無い', () => {
    const patch: MetadataPatch = {
      creators: [{ id: null, name: '作者A', roleId: 'author' }],
      tags: [{ id: null, name: 'タグA' }]
    };
    const result = callBuildPlanChanges({ patch, options: OVERWRITE_OPTIONS });
    expect(result.changes.find((c) => c.key === 'creators')).toEqual({
      key: 'creators',
      value: '+1',
      replaces: false
    });
    expect(result.changes.find((c) => c.key === 'tags')).toEqual({
      key: 'tags',
      value: '+1',
      replaces: false
    });
  });

  it('サムネイルは置き換え時 replaces: true になるが、before は付かない（表示できる値が無い）', () => {
    const patch: MetadataPatch = { thumbnailUrl: 'https://example.test/thumb.png' };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      collectedThumbnailPath: 'collected/1/thumb.png',
      hasThumbnail: true
    });
    expect(result.changes.find((c) => c.key === 'thumbnail')).toEqual({
      key: 'thumbnail',
      value: '商品ページの画像',
      replaces: true
    });
  });

  it('説明文の before は80文字で切って「…」を付ける', () => {
    const longBody = 'あ'.repeat(90);
    const patch: MetadataPatch = { description: '新しい紹介文' };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      content: contentWith({ description: longBody })
    });
    const change = result.changes.find((c) => c.key === 'description');
    expect(change?.replaces).toBe(true);
    expect(change?.before).toBe(`${'あ'.repeat(80)}…`);
  });

  it('説明文が80文字以下なら、before はそのまま（「…」を付けない）', () => {
    const patch: MetadataPatch = { description: '新しい紹介文' };
    const result = callBuildPlanChanges({
      patch,
      options: OVERWRITE_OPTIONS,
      content: contentWith({ description: '短い紹介文' })
    });
    const change = result.changes.find((c) => c.key === 'description');
    expect(change?.before).toBe('短い紹介文');
  });
});
