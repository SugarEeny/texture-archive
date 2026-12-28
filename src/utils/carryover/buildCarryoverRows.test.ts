import { describe, expect, it } from 'vitest';
import { buildCarryoverRows, summarizeCarryoverRows } from './buildCarryoverRows';
import type { CarryoverContext, CarryoverCurrent, CarryoverRow } from './carryoverTypes';
import type { CarryoverCandidate, CarryoverValues } from '../../services/api/carryoverApi';

function makeCandidate(values: Partial<CarryoverValues> = {}): CarryoverCandidate {
  return {
    contentId: 1,
    title: 'ダンジョン飯 2',
    thumbnailUrl: null,
    score: 1,
    values: {
      creators: [{ id: 10, name: '九井諒子', roleId: 'author' }],
      tags: [{ id: 20, name: 'ファンタジー', primaryParentTitle: 'ジャンル' }],
      seriesName: 'ダンジョン飯',
      publisher: null,
      author: null,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      platform: null,
      ...values
    }
  };
}

function makeCtx(overrides: Partial<CarryoverContext> = {}): CarryoverContext {
  return {
    target: 'purchase',
    allowedContentTypes: [{ id: 'manga', name: 'マンガ' }],
    maturityRatings: [{ id: 'all', name: '全年齢' }],
    platforms: [{ id: '5', name: 'DLsite', type: 'purchase' }],
    creatorTypes: [{ id: 'author', name: '作者' }],
    ...overrides
  };
}

function makeCurrent(overrides: Partial<CarryoverCurrent> = {}): CarryoverCurrent {
  return {
    creators: [],
    tags: [],
    seriesName: '',
    publisherName: '',
    authorName: '',
    ownerKind: undefined,
    purchaseAuthorName: '',
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '',
    ...overrides
  };
}

describe('buildCarryoverRows', () => {
  it('買い切りページで作者の候補を見ると、サークル行は出ず「作者」行が出る', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ publisher: null, author: { id: 3, name: '九井諒子' } }),
      makeCtx({ target: 'purchase' }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).not.toContain('publisher');
    expect(rows.find((r) => r.field === 'author')).toEqual({
      field: 'author',
      label: '作者',
      nextLabel: '九井諒子',
      currentLabel: '',
      defaultChecked: true
    });
  });

  describe('買い切りページの持ち主の行（種類つき）', () => {
    const publisherCandidate = makeCandidate({ publisher: { id: 7, name: 'ねこみみ工房' } });
    const authorCandidate = makeCandidate({ author: { id: 3, name: 'Mika Aoyama' } });

    it('今がサークルで、作者の候補なら「パブリッシャーを外して作者にします」を添え、既定 OFF・取り消し線なし', () => {
      const rows = buildCarryoverRows(
        authorCandidate,
        makeCtx(),
        makeCurrent({ ownerKind: 'publisher', publisherName: 'べつの社' })
      );
      expect(rows.find((r) => r.field === 'author')).toEqual({
        field: 'author',
        label: '作者',
        nextLabel: 'Mika Aoyama',
        currentLabel: '',
        defaultChecked: false,
        note: '選ぶとパブリッシャー べつの社 を外して作者にします'
      });
    });

    it('今が作者で、サークルの候補なら「作者を外してパブリッシャーにします」', () => {
      const rows = buildCarryoverRows(
        publisherCandidate,
        makeCtx(),
        makeCurrent({ ownerKind: 'author', purchaseAuthorName: 'Mika Aoyama' })
      );
      expect(rows.find((r) => r.field === 'publisher')).toMatchObject({
        label: 'パブリッシャー',
        defaultChecked: false,
        currentLabel: '',
        note: '選ぶと作者 Mika Aoyama を外してパブリッシャーにします'
      });
    });

    it('今の持ち主が空なら逆の種類でも注記なしで既定 ON', () => {
      const rows = buildCarryoverRows(
        authorCandidate,
        makeCtx(),
        makeCurrent({ ownerKind: 'publisher', publisherName: '' })
      );
      const row = rows.find((r) => r.field === 'author');
      expect(row?.defaultChecked).toBe(true);
      expect(row).not.toHaveProperty('note');
    });

    it('同じ種類の置き換えは従来どおり「現在値 → 新値」で注記なし', () => {
      const rows = buildCarryoverRows(
        authorCandidate,
        makeCtx(),
        makeCurrent({ ownerKind: 'author', purchaseAuthorName: '前の作者' })
      );
      const row = rows.find((r) => r.field === 'author');
      expect(row).toMatchObject({ currentLabel: '前の作者', defaultChecked: false });
      expect(row).not.toHaveProperty('note');
    });
  });

  it('定期購読ページでは author 行が出る', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ publisher: null, author: { id: 3, name: '九井諒子' } }),
      makeCtx({ target: 'subscription' }),
      makeCurrent()
    );

    const author = rows.find((r) => r.field === 'author');
    expect(author).toEqual({
      field: 'author',
      label: '作者',
      nextLabel: '九井諒子',
      currentLabel: '',
      defaultChecked: true
    });
  });

  it('買い切りページで買い切り候補を見ると publisher 行が出る', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ publisher: { id: 7, name: 'さんぷる社' }, author: null }),
      makeCtx({ target: 'purchase' }),
      makeCurrent({ publisherName: 'べつの社' })
    );

    const publisher = rows.find((r) => r.field === 'publisher');
    expect(publisher).toEqual({
      field: 'publisher',
      label: 'パブリッシャー',
      nextLabel: 'さんぷる社',
      currentLabel: 'べつの社',
      defaultChecked: false
    });
  });

  it('creators は「名前（役割名）」を並べ、マスタに無い役割は素の id を出す', () => {
    const rows = buildCarryoverRows(
      makeCandidate({
        creators: [
          { id: 10, name: '九井諒子', roleId: 'author' },
          { id: 11, name: '山田太郎', roleId: 'original' }
        ]
      }),
      makeCtx({ creatorTypes: [{ id: 'author', name: '作者' }] }),
      makeCurrent()
    );

    const creators = rows.find((r) => r.field === 'creators');
    expect(creators).toEqual({
      field: 'creators',
      label: 'クレジット',
      nextLabel: '九井諒子（作者）, 山田太郎（original）',
      currentLabel: '',
      defaultChecked: true
    });
  });

  it('tags は名前を , で連ね、現在値があれば初期チェック OFF になる', () => {
    const rows = buildCarryoverRows(
      makeCandidate({
        tags: [
          { id: 20, name: 'ファンタジー', primaryParentTitle: 'ジャンル' },
          { id: 21, name: 'グルメ', primaryParentTitle: null }
        ]
      }),
      makeCtx(),
      makeCurrent({ tags: [{ id: 30, name: '日常' }] })
    );

    const tags = rows.find((r) => r.field === 'tags');
    expect(tags).toEqual({
      field: 'tags',
      label: 'タグ',
      nextLabel: 'ファンタジー, グルメ',
      currentLabel: '日常',
      defaultChecked: false
    });
  });

  it('seriesName 行は候補の値をそのまま出す', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ seriesName: 'ダンジョン飯' }),
      makeCtx(),
      makeCurrent({ seriesName: '  ' })
    );

    // 空白だけの現在値は未入力扱い（＝初期チェック ON）
    expect(rows.find((r) => r.field === 'seriesName')).toEqual({
      field: 'seriesName',
      label: 'シリーズ',
      nextLabel: 'ダンジョン飯',
      currentLabel: '',
      defaultChecked: true
    });
  });

  it('contentTypeId 行はマスタから引いた名前を出す', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ contentTypeId: 'manga' }),
      makeCtx({
        allowedContentTypes: [
          { id: 'manga', name: 'マンガ' },
          { id: 'cg', name: 'CG集' }
        ]
      }),
      makeCurrent({ contentTypeId: 'cg' })
    );

    expect(rows.find((r) => r.field === 'contentTypeId')).toEqual({
      field: 'contentTypeId',
      label: '作品形式',
      nextLabel: 'マンガ',
      currentLabel: 'CG集',
      defaultChecked: false
    });
  });

  it('maturityRatingId 行はマスタから引いた名前を出す', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ maturityRatingId: 'r18' }),
      makeCtx({
        maturityRatings: [
          { id: 'all', name: '全年齢' },
          { id: 'r18', name: 'R18' }
        ]
      }),
      makeCurrent()
    );

    expect(rows.find((r) => r.field === 'maturityRatingId')).toEqual({
      field: 'maturityRatingId',
      label: 'レーティング',
      nextLabel: 'R18',
      currentLabel: '',
      defaultChecked: true
    });
  });

  it('platformId 行はマスタが string id・候補が number id でも突き合わせる', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ platform: { id: 5, type: 'purchase' } }),
      makeCtx({
        target: 'purchase',
        platforms: [
          { id: '5', name: 'DLsite', type: 'purchase' },
          { id: '6', name: 'FANZA', type: 'purchase' }
        ]
      }),
      makeCurrent({ platformId: 6 })
    );

    expect(rows.find((r) => r.field === 'platformId')).toEqual({
      field: 'platformId',
      label: 'プラットフォーム',
      nextLabel: 'DLsite',
      currentLabel: 'FANZA',
      defaultChecked: false
    });
  });

  it('行の並び順は固定である', () => {
    const rows = buildCarryoverRows(
      makeCandidate({
        publisher: { id: 7, name: 'さんぷる社' },
        platform: { id: 5, type: 'purchase' }
      }),
      makeCtx({ target: 'purchase' }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).toEqual([
      'creators',
      'tags',
      'seriesName',
      'publisher',
      'contentTypeId',
      'maturityRatingId',
      'platformId'
    ]);
  });

  it('target が purchase なら別種別（サブスク）のプラットフォームでも platformId 行が出る', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ platform: { id: 5, type: 'subscription' } }),
      makeCtx({
        target: 'purchase',
        platforms: [{ id: '5', name: 'Patreon', type: 'subscription' as const }]
      }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).toContain('platformId');
  });

  it('target が subscription で platform.type が purchase なら platformId 行は出ない', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ platform: { id: 5, type: 'purchase' } }),
      makeCtx({
        target: 'subscription',
        platforms: [{ id: '5', name: 'DLsite', type: 'purchase' as const }]
      }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).not.toContain('platformId');
  });

  it('platforms マスタに無い id なら platformId 行は出ない', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ platform: { id: 99, type: 'purchase' } }),
      makeCtx({
        target: 'purchase',
        platforms: [{ id: '5', name: 'DLsite', type: 'purchase' }]
      }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).not.toContain('platformId');
  });

  it('allowedContentTypes に無い contentTypeId は行が出ない', () => {
    // 出してしまうと useContentTypeAutoSelect の effect が反映直後に空文字へ戻す
    const rows = buildCarryoverRows(
      makeCandidate({ contentTypeId: 'novel' }),
      makeCtx({ allowedContentTypes: [{ id: 'manga', name: 'マンガ' }] }),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).not.toContain('contentTypeId');
  });

  it('maturityRatingId が null / マスタに無い なら行が出ない', () => {
    const missing = buildCarryoverRows(
      makeCandidate({ maturityRatingId: 'r15' }),
      makeCtx({ maturityRatings: [{ id: 'all', name: '全年齢' }] }),
      makeCurrent()
    );
    expect(missing.map((r) => r.field)).not.toContain('maturityRatingId');

    const none = buildCarryoverRows(
      makeCandidate({ maturityRatingId: null }),
      makeCtx(),
      makeCurrent()
    );
    expect(none.map((r) => r.field)).not.toContain('maturityRatingId');
  });

  it('候補側が空なら creators / tags / seriesName の行は出ない', () => {
    const rows = buildCarryoverRows(
      makeCandidate({ creators: [], tags: [], seriesName: null }),
      makeCtx(),
      makeCurrent()
    );

    expect(rows.map((r) => r.field)).toEqual(['contentTypeId', 'maturityRatingId']);
  });

  it('seriesName が空文字だけなら行は出ない', () => {
    const rows = buildCarryoverRows(makeCandidate({ seriesName: '   ' }), makeCtx(), makeCurrent());

    expect(rows.map((r) => r.field)).not.toContain('seriesName');
  });
});

function row(field: CarryoverRow['field'], label: string): CarryoverRow {
  return { field, label, nextLabel: 'x', currentLabel: '', defaultChecked: true };
}

describe('summarizeCarryoverRows', () => {
  it('行が無ければ空文字', () => {
    expect(summarizeCarryoverRows([])).toBe('');
  });

  it('3件以下ならすべての label を並べる', () => {
    const rows = [
      row('creators', 'クレジット'),
      row('tags', 'タグ'),
      row('seriesName', 'シリーズ')
    ];

    expect(summarizeCarryoverRows(rows)).toBe('クレジット・タグ・シリーズ');
    expect(summarizeCarryoverRows(rows.slice(0, 1))).toBe('クレジット');
  });

  it('4件以上なら先頭3件 + 「ほか{n}件」', () => {
    const rows = [
      row('creators', 'クレジット'),
      row('tags', 'タグ'),
      row('seriesName', 'シリーズ'),
      row('contentTypeId', '作品形式'),
      row('maturityRatingId', 'レーティング')
    ];

    expect(summarizeCarryoverRows(rows)).toBe('クレジット・タグ・シリーズ ほか2件');
    expect(summarizeCarryoverRows(rows.slice(0, 4))).toBe('クレジット・タグ・シリーズ ほか1件');
  });
});
