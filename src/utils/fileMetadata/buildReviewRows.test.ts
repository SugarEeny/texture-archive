import { describe, expect, it } from 'vitest';
import { buildReviewRows, type ReviewInput } from './buildReviewRows';
import type { ExtractedMetadata } from './types';
import type { MetadataSelection } from './applyMetadataImport';
import { UNASSIGNED_ROLE } from './resolveCreatorRoles';

const METADATA: ExtractedMetadata = {
  source: 'collected',
  title: '作品名',
  creators: [
    { name: '声優A', sourceRole: 'CV' },
    { name: '声優B', sourceRole: 'Illustration' }
  ],
  tagNames: ['ASMR', '未登録タグ', 'メイド'],
  workFormat: { name: 'ボイス・ASMR', contentTypeId: null },
  ageRating: { name: 'R18', maturityRatingId: 'adult' }
};

function baseSelection(overrides: Partial<MetadataSelection> = {}): MetadataSelection {
  return {
    title: false,
    titleSource: 'primary',
    primaryCreator: false,
    publisher: false,
    seriesName: false,
    volNumber: false,
    releaseDate: false,
    creators: [false, true],
    creatorRoles: [UNASSIGNED_ROLE, 'illustrator'],
    tags: [],
    url: false,
    listPrice: false,
    purchase: false,
    thumbnail: false,
    description: false,
    articleBody: false,
    plan: false,
    contentType: false,
    maturityRating: false,
    ...overrides
  };
}

function baseInput(overrides: Partial<ReviewInput> = {}): ReviewInput {
  return {
    metadata: METADATA,
    target: 'main',
    selection: baseSelection(),
    creatorRoles: [UNASSIGNED_ROLE, 'illustrator'],
    knownTagNames: ['ASMR', 'メイド'],
    dismissedTagNames: [],
    contentTypeChoices: [],
    contentTypeId: '',
    workFormatRow: null,
    maturityRatingRow: null,
    visibleRequired: [],
    requiredTitle: '',
    requiredPrimaryEntityName: '',
    primaryCreatorLabel: 'サークル',
    ...overrides
  };
}

describe('buildReviewRows', () => {
  it('対応表に無い役割（UNASSIGNED_ROLE）の行だけ出す', () => {
    const rows = buildReviewRows(baseInput());

    const roleRows = rows.filter((r) => r.kind === 'role');
    expect(roleRows).toEqual([
      { kind: 'role', index: 0, name: '声優A', sourceRole: 'CV', checked: false }
    ]);
  });

  it('全員の役割が解決済みなら role の行は無い', () => {
    const rows = buildReviewRows(
      baseInput({
        creatorRoles: ['author', 'illustrator']
      })
    );

    expect(rows.some((r) => r.kind === 'role')).toBe(false);
  });

  it('未登録のタグだけを出し、登録済みタグは出さない', () => {
    const rows = buildReviewRows(baseInput());

    const tagRows = rows.filter((r) => r.kind === 'tag');
    expect(tagRows).toEqual([{ kind: 'tag', name: '未登録タグ' }]);
  });

  it('dismissed したタグは出さない', () => {
    const rows = buildReviewRows(baseInput({ dismissedTagNames: ['未登録タグ'] }));

    expect(rows.some((r) => r.kind === 'tag')).toBe(false);
  });

  it('未割当の用語（作品形式・レーティング）が出る', () => {
    const rows = buildReviewRows(
      baseInput({
        workFormatRow: {
          sourceTerm: 'ボイス・ASMR',
          value: '',
          choices: [{ id: 'voice', name: '音声作品' }],
          checked: false
        },
        maturityRatingRow: {
          sourceTerm: 'R18',
          value: '',
          choices: [{ id: 'adult', name: 'R18+' }],
          checked: false
        }
      })
    );

    const termRows = rows.filter((r) => r.kind === 'term');
    expect(termRows).toEqual([
      {
        kind: 'term',
        termKind: 'workFormat',
        sourceTerm: 'ボイス・ASMR',
        value: null,
        options: [{ id: 'voice', name: '音声作品' }]
      },
      {
        kind: 'term',
        termKind: 'ageRating',
        sourceTerm: 'R18',
        value: null,
        options: [{ id: 'adult', name: 'R18+' }]
      }
    ]);
  });

  it('用語が既に解決済み（value あり）なら要確認に出さない', () => {
    const rows = buildReviewRows(
      baseInput({
        workFormatRow: {
          sourceTerm: 'ボイス・ASMR',
          value: 'voice',
          choices: [{ id: 'voice', name: '音声作品' }],
          checked: true
        }
      })
    );

    expect(rows.some((r) => r.kind === 'term')).toBe(false);
  });

  it('必須欄（タイトル・代表者）の未入力が出る', () => {
    const rows = buildReviewRows(
      baseInput({
        visibleRequired: ['title', 'primaryEntity'],
        requiredTitle: '',
        requiredPrimaryEntityName: ''
      })
    );

    const requiredRows = rows.filter((r) => r.kind === 'required');
    expect(requiredRows).toEqual([
      { kind: 'required', field: 'title', label: 'タイトル', value: '' },
      {
        kind: 'required',
        field: 'primaryEntity',
        label: 'サークル',
        value: ''
      }
    ]);
  });

  it('contentTypeChoices が2件以上なら先頭に出る', () => {
    const rows = buildReviewRows(
      baseInput({
        contentTypeChoices: [
          { id: 'manga', name: 'マンガ' },
          { id: 'cg', name: 'CG' }
        ],
        contentTypeId: 'manga'
      })
    );

    expect(rows[0]).toEqual({
      kind: 'contentType',
      choices: [
        { id: 'manga', name: 'マンガ' },
        { id: 'cg', name: 'CG' }
      ],
      value: 'manga'
    });
  });

  it('contentTypeChoices が1件以下なら出ない', () => {
    const rows = buildReviewRows(
      baseInput({ contentTypeChoices: [{ id: 'manga', name: 'マンガ' }] })
    );

    expect(rows.some((r) => r.kind === 'contentType')).toBe(false);
  });

  // contentType はスロット自身の形式（variant は自分のファイルから算出される）なので
  // 「作品全体」には数えない。作品全体なのは required（タイトル・代表者）と
  // term（採録レーンの作品形式・レーティング）だけ
  it('variant では required・term の行が出ない（contentType・role・tag は出る）', () => {
    const rows = buildReviewRows(
      baseInput({
        target: 'variant',
        contentTypeChoices: [
          { id: 'manga', name: 'マンガ' },
          { id: 'cg', name: 'CG' }
        ],
        visibleRequired: ['title', 'primaryEntity'],
        workFormatRow: {
          sourceTerm: 'ボイス・ASMR',
          value: '',
          choices: [{ id: 'voice', name: '音声作品' }],
          checked: false
        }
      })
    );

    expect(rows.every((r) => r.kind !== 'required' && r.kind !== 'term')).toBe(true);
    expect(rows.some((r) => r.kind === 'contentType')).toBe(true);
    expect(rows.some((r) => r.kind === 'role')).toBe(true);
    expect(rows.some((r) => r.kind === 'tag')).toBe(true);
  });

  it('ファイル由来（collected の行が無い）でも動く', () => {
    const rows = buildReviewRows(
      baseInput({
        metadata: {
          source: 'comicinfo',
          title: 'マンガ作品',
          creators: [{ name: '山田太郎', sourceRole: 'Writer' }],
          tagNames: ['ファンタジー']
        },
        creatorRoles: ['author'],
        selection: baseSelection({ creators: [true], tags: [] }),
        knownTagNames: [],
        dismissedTagNames: []
      })
    );

    expect(rows).toEqual([{ kind: 'tag', name: 'ファンタジー' }]);
  });

  it('並び順は contentType → required → role → term → tag', () => {
    const rows = buildReviewRows(
      baseInput({
        contentTypeChoices: [
          { id: 'manga', name: 'マンガ' },
          { id: 'cg', name: 'CG' }
        ],
        visibleRequired: ['title'],
        workFormatRow: {
          sourceTerm: 'ボイス・ASMR',
          value: '',
          choices: [{ id: 'voice', name: '音声作品' }],
          checked: false
        }
      })
    );

    expect(rows.map((r) => r.kind)).toEqual(['contentType', 'required', 'role', 'term', 'tag']);
  });
});
