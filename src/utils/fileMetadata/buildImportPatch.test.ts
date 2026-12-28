import { describe, expect, it } from 'vitest';
import { buildImportPatch } from './buildImportPatch';
import type { MetadataSelection } from './applyMetadataImport';
import type { ExtractedMetadata } from './types';

const METADATA: ExtractedMetadata = {
  source: 'audio',
  title: '魔女の旅',
  primaryCreator: 'サークルA',
  creators: [{ name: '花子', sourceRole: 'artist' }],
  tagNames: []
};

const SELECTION: MetadataSelection = {
  title: true,
  titleSource: 'primary',
  url: false,
  listPrice: false,
  purchase: false,
  thumbnail: false,
  description: false,
  articleBody: false,
  primaryCreator: true,
  publisher: false,
  seriesName: false,
  volNumber: false,
  releaseDate: false,
  creators: [true],
  creatorRoles: ['voice'],
  tags: [],
  plan: false,
  contentType: false,
  maturityRating: false
};

const CURRENT = { contentTypeId: 'audio', creators: [], tags: [] };

describe('buildImportPatch - プランは最終的な作者で決める', () => {
  const METADATA_WITH_PLAN: ExtractedMetadata = {
    source: 'collected',
    primaryCreator: '山田太郎',
    primaryCreatorId: 21,
    creators: [],
    tagNames: [],
    plan: {
      creatorId: 21,
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: { amount: 300, currency: 'JPY' }
    }
  };
  const run = (required: { primaryEntity?: { id: number | null; name: string } }) =>
    buildImportPatch({
      metadata: METADATA_WITH_PLAN,
      state: {
        contentTypeId: 'audio',
        selection: { ...SELECTION, plan: true, title: false, creators: [], creatorRoles: [] },
        required
      },
      current: CURRENT,
      target: 'main'
    });

  it('取り込む作者が候補の作者ならプランも入る', () => {
    expect(run({}).planName).toBe('スタンダード');
  });

  it('作者の行を外していても、フォームの作者が候補の作者ならプランが入る', () => {
    const patch = buildImportPatch({
      metadata: METADATA_WITH_PLAN,
      state: {
        contentTypeId: 'audio',
        selection: {
          ...SELECTION,
          plan: true,
          primaryCreator: false,
          creators: [],
          creatorRoles: []
        },
        required: {}
      },
      current: { ...CURRENT, primaryCreatorId: 21 },
      target: 'main'
    });
    expect(patch.planName).toBe('スタンダード');
  });

  it('必須欄で別の作者に直接確定したらプランは外す', () => {
    const patch = run({ primaryEntity: { id: 99, name: '別人' } });
    expect(patch).not.toHaveProperty('planName');
    expect(patch.primaryEntity).toEqual({ id: 99, name: '別人' });
  });

  it('必須欄で名前だけ入れた（id 無し）ときもプランは外す', () => {
    expect(run({ primaryEntity: { id: null, name: '山田太郎' } })).not.toHaveProperty('planName');
  });

  it('必須欄で候補の作者を選べばプランが入る（作者の取り込みが OFF でも）', () => {
    const patch = buildImportPatch({
      metadata: METADATA_WITH_PLAN,
      state: {
        contentTypeId: 'audio',
        selection: {
          ...SELECTION,
          plan: true,
          primaryCreator: false,
          creators: [],
          creatorRoles: []
        },
        required: { primaryEntity: { id: 21, name: '山田太郎' } }
      },
      current: CURRENT,
      target: 'main'
    });
    expect(patch.planName).toBe('スタンダード');
  });
});

describe('buildImportPatch', () => {
  it('選んだ作品形式が現在値と違えばパッチに載せる', () => {
    const patch = buildImportPatch({
      metadata: METADATA,
      state: { contentTypeId: 'voice', selection: SELECTION, required: {} },
      current: CURRENT,
      target: 'main'
    });

    expect(patch.contentTypeId).toBe('voice');
    expect(patch.title).toBe('魔女の旅');
    expect(patch.creators).toEqual([{ id: null, name: '花子', roleId: 'voice' }]);
  });

  // 変えていない欄までパッチに載せると、フォーム側で余計な setter が走る
  it('作品形式が現在値と同じならパッチに載せない', () => {
    const patch = buildImportPatch({
      metadata: METADATA,
      state: { contentTypeId: 'audio', selection: SELECTION, required: {} },
      current: CURRENT,
      target: 'main'
    });

    expect(patch.contentTypeId).toBeUndefined();
  });

  it('必須欄に直接入力した値を載せる', () => {
    const patch = buildImportPatch({
      metadata: null,
      state: {
        contentTypeId: 'audio',
        selection: null,
        required: { title: '手入力', primaryEntity: { id: 7, name: 'さんぷる社' } }
      },
      current: CURRENT,
      target: 'main'
    });

    expect(patch.title).toBe('手入力');
    expect(patch.primaryEntity).toEqual({ id: 7, name: 'さんぷる社' });
  });

  // 必須欄はダイアログの一番下にあり、取り込みチェックより後に触る
  it('必須欄の直接入力は取り込み値より優先する', () => {
    const patch = buildImportPatch({
      metadata: METADATA,
      state: { contentTypeId: 'audio', selection: SELECTION, required: { title: '手入力' } },
      current: CURRENT,
      target: 'main'
    });

    expect(patch.title).toBe('手入力');
  });

  it('差分スロットには作品共通の項目を当てない', () => {
    const patch = buildImportPatch({
      metadata: METADATA,
      state: {
        contentTypeId: 'voice',
        selection: SELECTION,
        required: { title: '手入力', primaryEntity: { id: 7, name: 'さんぷる社' } }
      },
      current: CURRENT,
      target: 'variant'
    });

    expect(patch.contentTypeId).toBe('voice');
    expect(patch.title).toBeUndefined();
    expect(patch.primaryEntity).toBeUndefined();
  });
});

describe('buildImportPatch - 代表者の欄がサークルのページ', () => {
  const COLLECTED: ExtractedMetadata = {
    ...METADATA,
    source: 'collected',
    primaryCreator: '山田',
    // クリエイターとして引いた id。サークルの欄へ持ち込むと別の Publisher に結ばれる
    primaryCreatorId: 21
  };
  const run = (required: { primaryEntity?: { id: number | null; name: string } } = {}) =>
    buildImportPatch({
      metadata: COLLECTED,
      state: { contentTypeId: 'audio', selection: SELECTION, required },
      current: CURRENT,
      target: 'main',
      primaryEntityKind: 'purchaseOwner'
    });

  it('採録の代表者は購入の作者へ渡す（サークルの欄へは入れない）', () => {
    const patch = run();
    expect(patch.purchaseAuthor).toEqual({ id: 21, name: '山田' });
    expect(patch).not.toHaveProperty('publisherName');
    expect(patch).not.toHaveProperty('primaryEntity');
    expect(patch).not.toHaveProperty('primaryCreatorName');
  });

  it('ダイアログの必須欄で直接選んだサークルは id 付きで最後に勝つ', () => {
    expect(run({ primaryEntity: { id: 5, name: 'サークルA' } }).primaryEntity).toEqual({
      id: 5,
      name: 'サークルA'
    });
  });
});
