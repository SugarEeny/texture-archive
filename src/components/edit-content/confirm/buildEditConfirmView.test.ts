import { describe, it, expect } from 'vitest';
import { buildEditConfirmView, type EditConfirmViewInput } from './buildEditConfirmView';
import type { ContentDiff, ContentDiffFieldChange } from '../../../hooks/useContentDiff';

const emptyDiff: ContentDiff = {
  changedFields: [],
  tagsAdded: [],
  tagsRemoved: [],
  creatorsAdded: [],
  creatorsRemoved: [],
  variantsToDelete: [],
  newVariantsCount: 0,
  hasFileChanges: false,
  hasRebuildChanges: false,
  hasThumbnailChanges: false,
  hasSlotLabelChanges: false,
  hasVariantMetaChanges: false,
  hasDestructiveChanges: false,
  hasAnyChanges: false,
  variantDiffs: []
};
const noThumb: { before: string | null; after: string | null } = { before: null, after: null };
const row = (key: ContentDiffFieldChange['key'], o = 'a', n = 'b'): ContentDiffFieldChange => ({
  key,
  label: key,
  oldValue: o,
  newValue: n
});
type Input = Partial<ContentDiff> &
  Pick<EditConfirmViewInput, 'articleChanges' | 'fileRebuildRoute'>;
const build = (d: Input = {}, thumb = noThumb) =>
  buildEditConfirmView({ ...emptyDiff, ...d }, thumb);

describe('buildEditConfirmView: 基本情報の行', () => {
  it('並び順はキャンバスどおり、長い値はタイトル・URL・紹介文だけ', () => {
    const keys = [
      'platformId',
      'contentTypeId',
      'maturityRatingId',
      'score',
      'seriesName',
      'publisherName',
      'description',
      'externalId',
      'volNumber',
      'releaseDate',
      'url',
      'title'
    ] as const;
    const v = build({ changedFields: keys.map((k) => row(k, '1', '2')) });
    expect(v.rows.map((r) => r.key)).toEqual([
      'title',
      'releaseDate',
      'volNumber',
      'externalId',
      'url',
      'description',
      'publisherName',
      'seriesName',
      'score',
      'maturityRatingId',
      'contentTypeId',
      'platformId'
    ]);
    expect(v.rows.filter((r) => r.layout === 'long').map((r) => r.key)).toEqual([
      'title',
      'url',
      'description'
    ]);
  });

  it('空の値は empty、評価は数値か null を残す', () => {
    const v = build({
      changedFields: [row('seriesName', '', '夏色'), row('score', '未評価', '4')]
    });
    const [score, series] = [v.rows[1], v.rows[0]];
    expect(series.old).toEqual({ type: 'empty' });
    expect(series.new).toEqual({ type: 'entity', ref: { kind: 'series', id: null, name: '夏色' } });
    expect(score.old).toEqual({ type: 'score', score: null });
    expect(score.new).toEqual({ type: 'score', score: 4 });
  });

  it('プラットフォームは名前の参照にする', () => {
    const v = build({ changedFields: [row('platformId', 'DLsite', 'BOOTH')] });
    expect(v.rows[0].new).toEqual({
      type: 'entity',
      ref: { kind: 'platforms', id: null, name: 'BOOTH' }
    });
  });
});

describe('buildEditConfirmView: 出版社の表記', () => {
  const owner = (o: ContentDiffFieldChange['oldRef'], n: ContentDiffFieldChange['newRef']) =>
    build({
      changedFields: [
        { ...row('publisherName', 'サークル「X」', n ? '作者「Y」' : ''), oldRef: o, newRef: n }
      ]
    }).rows[0];

  it('kind が同じなら ref.name をそのまま出す', () => {
    const r = owner(
      { kind: 'publishers', id: 1, name: 'X' },
      { kind: 'publishers', id: 2, name: 'Y' }
    );
    expect(r.old).toEqual({
      type: 'entity',
      ref: { kind: 'publishers', id: 1, name: 'X' }
    });
    expect(r.new).toMatchObject({ type: 'entity', ref: { name: 'Y' } });
  });

  it('サークルと作者が入れ替わる時だけ種類を付ける', () => {
    const r = owner(
      { kind: 'publishers', id: 1, name: 'X' },
      { kind: 'creators', id: null, name: 'Y' }
    );
    expect(r.old).toMatchObject({ type: 'entity', kindLabel: 'サークル' });
    expect(r.new).toMatchObject({ type: 'entity', kindLabel: '作者' });
  });

  it('値が空の側は参照が無く、空として扱う', () => {
    const r = owner({ kind: 'creators', id: 1, name: 'X' }, undefined);
    expect(r.new).toEqual({ type: 'empty' });
  });
});

describe('buildEditConfirmView: サムネイル', () => {
  it('変更が無ければ行を出さない', () => {
    expect(build({}, { before: '/a', after: '/b' }).rows).toHaveLength(0);
  });

  it('差し替え / 設定 / 外す の文言（空文字は null）', () => {
    const t = (before: string | null, after: string | null) =>
      build({ hasThumbnailChanges: true }, { before, after }).rows[0];
    expect(t('/a', '/b')).toMatchObject({
      key: 'thumbnail',
      layout: 'short',
      old: { type: 'thumb', url: '/a' },
      new: { type: 'thumb', url: '/b' },
      note: '画像を差し替え'
    });
    expect(t('', '/b')).toMatchObject({ old: { type: 'thumb', url: null }, note: '画像を設定' });
    expect(t('/a', '')).toMatchObject({ new: { type: 'thumb', url: null }, note: '画像を外す' });
  });

  it('サムネは最後の行', () => {
    const v = build(
      { changedFields: [row('title')], hasThumbnailChanges: true },
      {
        before: '/a',
        after: '/b'
      }
    );
    expect(v.rows.map((r) => r.key)).toEqual(['title', 'thumbnail']);
  });
});

describe('buildEditConfirmView: 集計文', () => {
  it('0 件の部分を省く', () => {
    expect(build({ changedFields: [row('title')] }).summary).toBe('1 項目の変更');
    expect(build({ tagsAdded: ['a'] }).summary).toBe('タグ +1');
    expect(build().summary).toBe('');
  });

  it('全部入り。項目数にサムネを含める', () => {
    const v = build(
      {
        changedFields: [row('title'), row('url')],
        hasThumbnailChanges: true,
        articleChanges: { added: ['a'], updated: ['b', 'c'], removed: ['d'], mainBody: true },
        tagsAdded: ['a', 'b', 'c'],
        tagsRemoved: ['d'],
        creatorsAdded: [{ id: 1, name: 'x' }],
        creatorsRemoved: [{ id: 2, name: 'y' }],
        variantDiffs: [1, 2, 3].map((n) => ({ ...variant(n) }))
      },
      { before: null, after: '/b' }
    );
    expect(v.summary).toBe(
      '3 項目の変更 ・ タグ +3 −1 ・ クリエイター +1 −1 ・ 記事 4 ・ バリアント 3'
    );
  });
});

function variant(n: number) {
  return {
    key: `v${n}`,
    label: `v${n}`,
    isNew: false,
    fileAddedCount: 1,
    contentTypeChanged: false,
    maturityChanged: false,
    scoreChanged: false,
    thumbnailChanged: false,
    thumbnailUrl: null,
    contentTypeId: null,
    creatorsAdded: [],
    creatorsRemoved: [],
    tagsAdded: [],
    tagsRemoved: []
  };
}

describe('buildEditConfirmView: その他・バリアント・警告・確定', () => {
  it('その他の行は該当する時だけ', () => {
    expect(build().others).toEqual([]);
    expect(build({ hasSlotLabelChanges: true, hasVariantMetaChanges: true }).others).toEqual([
      'スロットのラベルを変更',
      'バリアントの情報を変更'
    ]);
  });

  it('バリアント節の添え字は新規が 0 なら省く', () => {
    const items = [variant(1), variant(2)];
    expect(build({ variantDiffs: items }).variants).toMatchObject({ caption: '2 件' });
    expect(build({ variantDiffs: items, newVariantsCount: 1 }).variants).toMatchObject({
      caption: '2 件 ・ 新規 1'
    });
    expect(build().variants).toBeNull();
  });

  it('警告はファイル再構築とスロット削除、どちらかがある時だけ固定欄を出す', () => {
    expect(build().warnings.showWarnings).toBe(false);
    const w = build({
      hasFileChanges: true,
      hasRebuildChanges: true,
      variantsToDelete: [
        { contentId: 1, label: 'ボイス版' },
        { contentId: 482, label: null }
      ]
    }).warnings;
    expect(w.showWarnings).toBe(true);
    expect(w.fileRebuild?.title).toBe('ファイルを再構築します');
    expect(w.slotDelete?.title).toBe('スロット 2 件を削除します');
    expect(w.slotDelete?.labels).toEqual(['ボイス版', 'スロット #482']);
    expect(build({ hasFileChanges: true, hasRebuildChanges: true }).warnings.slotDelete).toBeNull();
    expect(
      build({ variantsToDelete: [{ contentId: 1, label: 'a' }] }).warnings.fileRebuild
    ).toBeNull();
  });

  // バリアントを消すだけでも hasFileChanges（保存時のファイル処理の要否）は立つが、
  // ページ番号が変わるのは既存スロットのファイルが変わる時だけ
  it('ファイル再構築の警告は hasRebuildChanges の時だけ（hasFileChanges だけでは出さない）', () => {
    const w = build({
      hasFileChanges: true,
      hasRebuildChanges: false,
      variantsToDelete: [{ contentId: 1, label: 'a' }]
    }).warnings;
    expect(w.fileRebuild).toBeNull();
    expect(w.slotDelete).not.toBeNull();
  });

  it('再構築の固定文言は経路で分かれ、経路の入力が無ければ従来のまま', () => {
    const desc = (route?: { hasDeletion: boolean; unit: 'page' | 'file' }) =>
      build({ hasFileChanges: true, hasRebuildChanges: true, fileRebuildRoute: route }).warnings
        .fileRebuild?.description;
    expect(desc()).toContain('新しいページ番号に引き継がれます');
    expect(desc({ hasDeletion: true, unit: 'page' })).toBe(
      '削除するページの進捗データは削除され、残るページの進捗は新しいページ番号へ引き継ぎます。'
    );
    expect(desc({ hasDeletion: true, unit: 'file' })).toContain('新しいファイルの並び');
    expect(desc({ hasDeletion: true, unit: 'file' })).not.toContain('ページ番号');
    expect(desc({ hasDeletion: false, unit: 'page' })).toBe(
      'この作品の進捗データはリセットされます。'
    );
  });

  it('確定ボタンは破壊的変更の時だけ destructive', () => {
    expect(build().confirm).toEqual({ variant: 'default', label: '更新する' });
    expect(build({ hasDestructiveChanges: true }).confirm).toEqual({
      variant: 'destructive',
      label: '削除して更新する'
    });
  });
});

describe('buildEditConfirmView: 関連付け', () => {
  it('行をそのまま渡し、件数を要約に入れる', () => {
    const rows = [
      { kind: 'added' as const, text: '続き「A」' },
      { kind: 'updated' as const, text: '挿絵「B」（メモを変更）' },
      { kind: 'removed' as const, text: '関連「C」' }
    ];
    const v = build({ relationRows: rows });
    expect(v.relations).toEqual(rows);
    expect(v.summary).toBe('関連付け 3');
  });

  it('差分が無ければ空', () => {
    expect(build().relations).toEqual([]);
  });
});
