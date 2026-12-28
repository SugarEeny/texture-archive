import { describe, expect, it } from 'vitest';
import {
  importDialogReasons,
  missingRequiredFields,
  shouldOpenImportDialog
} from './importDialogGate';
import type { MetadataSelection } from './applyMetadataImport';

const FILLED = {
  target: 'main' as const,
  contentTypeId: 'manga',
  title: '魔女の旅',
  primaryEntityName: 'さんぷる社'
};

describe('missingRequiredFields', () => {
  it('すべて埋まっていれば空', () => {
    expect(missingRequiredFields(FILLED)).toEqual([]);
  });

  // 出所は保存時 validation（runAddValidation / 各 useAddXxxForm）と1対1
  it('main では作品形式・タイトル・代表者を見る', () => {
    expect(
      missingRequiredFields({ target: 'main', contentTypeId: '', title: '', primaryEntityName: '' })
    ).toEqual(['contentTypeId', 'title', 'primaryEntity']);
  });

  it('空白だけの入力は未入力として扱う', () => {
    expect(missingRequiredFields({ ...FILLED, title: '   ' })).toEqual(['title']);
  });

  // 差分スロットが持つ必須は自分の作品形式だけ（タイトルと代表者は作品共通で main が持つ）
  it('variant では作品形式だけを見る', () => {
    expect(
      missingRequiredFields({
        target: 'variant',
        contentTypeId: '',
        title: '',
        primaryEntityName: ''
      })
    ).toEqual(['contentTypeId']);
  });

  it('代表者の欄を持たないページでは代表者を求めない', () => {
    expect(missingRequiredFields({ ...FILLED, primaryEntityName: undefined })).toEqual([]);
  });

  // 採録由来で main にファイルが無いとき。形式はファイル投下時の自動判定に任せ、
  // 採録ダイアログと解析ダイアログの 2 回聞かない（判断 4-4）
  it('skipContentType なら作品形式が空でも求めない（形式はファイル投下時に決まる）', () => {
    expect(missingRequiredFields({ ...FILLED, contentTypeId: '', skipContentType: true })).toEqual(
      []
    );
  });

  it('skipContentType でもタイトル・代表者は見る', () => {
    expect(
      missingRequiredFields({
        target: 'main',
        contentTypeId: '',
        title: '',
        primaryEntityName: '',
        skipContentType: true
      })
    ).toEqual(['title', 'primaryEntity']);
  });
});

const NOTHING_TO_IMPORT: MetadataSelection = {
  title: false,
  titleSource: 'primary',
  url: false,
  listPrice: false,
  purchase: false,
  thumbnail: false,
  description: false,
  articleBody: false,
  primaryCreator: false,
  publisher: false,
  seriesName: false,
  volNumber: false,
  releaseDate: false,
  creators: [],
  creatorRoles: [],
  tags: [],
  plan: false,
  contentType: false,
  maturityRating: false
};

const QUIET = {
  selection: NOTHING_TO_IMPORT,
  contentTypeChoices: [{ id: 'manga' }],
  missingRequired: []
};

describe('importDialogReasons', () => {
  it('聞くことが無ければ開かない', () => {
    expect(importDialogReasons(QUIET)).toEqual([]);
    expect(shouldOpenImportDialog(QUIET)).toBe(false);
  });

  it('作品形式の候補が複数なら開く', () => {
    const input = { ...QUIET, contentTypeChoices: [{ id: 'audio' }, { id: 'voice' }] };
    expect(importDialogReasons(input)).toEqual(['contentTypeAmbiguous']);
    expect(shouldOpenImportDialog(input)).toBe(true);
  });

  it('取り込めるメタデータがあれば開く', () => {
    const input = { ...QUIET, selection: { ...NOTHING_TO_IMPORT, title: true } };
    expect(importDialogReasons(input)).toEqual(['importable']);
  });

  it('保存時必須が未入力なら開く', () => {
    const input = { ...QUIET, missingRequired: ['primaryEntity' as const] };
    expect(importDialogReasons(input)).toEqual(['missingRequired']);
  });

  // 解析できないファイル（ただの画像など）でも、形式や必須項目は聞く必要がある
  it('解析結果が無くても他の理由があれば開く', () => {
    const input = { ...QUIET, selection: null, missingRequired: ['title' as const] };
    expect(shouldOpenImportDialog(input)).toBe(true);
  });

  it('理由が重なれば全て返す', () => {
    const input = {
      selection: { ...NOTHING_TO_IMPORT, title: true },
      contentTypeChoices: [{ id: 'audio' }, { id: 'voice' }],
      missingRequired: ['primaryEntity' as const]
    };
    expect(importDialogReasons(input)).toEqual([
      'contentTypeAmbiguous',
      'importable',
      'missingRequired'
    ]);
  });
});
