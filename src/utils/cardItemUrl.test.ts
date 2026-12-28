import { describe, it, expect } from 'vitest';
import { resolveCardItemUrl } from './cardItemUrl';
import type { CardActiveItem } from './cardActiveItem';

function createItem(overrides: Partial<CardActiveItem> = {}): CardActiveItem {
  return {
    id: 1,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    title: 'テスト',
    progressPercent: null,
    positionPercent: null,
    isCompleted: false,
    lastReadPosition: null,
    lastReadFileIndex: null,
    currentFileLength: null,
    fileCount: 1,
    files: [],
    ...overrides
  };
}

describe('resolveCardItemUrl', () => {
  it('記事はビューアーへ（本文が無くても。バリアントが記事のときも同じ）', () => {
    expect(resolveCardItemUrl(createItem({ id: 7, contentTypeId: 'article', fileCount: 0 }))).toBe(
      '/contents/7/view'
    );
  });

  it('画像系は進捗ページから開く', () => {
    const url = resolveCardItemUrl(createItem({ contentTypeId: 'manga', lastReadPosition: 5 }));
    expect(url).toBe('/contents/1/view?page=5');
  });

  it('画像系で進捗が1ページ以下なら page を付けない', () => {
    const url = resolveCardItemUrl(createItem({ contentTypeId: 'cg', lastReadPosition: 1 }));
    expect(url).toBe('/contents/1/view');
  });

  it('複数ファイル動画は file と t を付けて再開する', () => {
    const url = resolveCardItemUrl(
      createItem({
        contentTypeId: 'video',
        fileCount: 3,
        lastReadFileIndex: 2,
        lastReadPosition: 3000
      })
    );
    expect(url).toBe('/contents/1/view?file=2&t=3000');
  });

  it('単一ファイル動画は URL パラメータなし（ビューアーが自動再開する）', () => {
    const url = resolveCardItemUrl(
      createItem({ contentTypeId: 'video', fileCount: 1, lastReadPosition: 3000 })
    );
    expect(url).toBe('/contents/1/view');
  });

  it('複数ファイル音声も file と t を付けて再開する', () => {
    const url = resolveCardItemUrl(
      createItem({
        contentTypeId: 'voice',
        fileCount: 2,
        lastReadFileIndex: 1,
        lastReadPosition: 500
      })
    );
    expect(url).toBe('/contents/1/view?file=1&t=500');
  });

  it('単一ファイル音声はビューアーをそのまま開く', () => {
    const url = resolveCardItemUrl(createItem({ contentTypeId: 'audio', fileCount: 1 }));
    expect(url).toBe('/contents/1/view');
  });

  it('ファイルを持つ文章はビューアーを開く（進捗から自動復帰）', () => {
    const url = resolveCardItemUrl(createItem({ contentTypeId: 'novel', fileCount: 1 }));
    expect(url).toBe('/contents/1/view');
  });

  it('ファイルを持たない文章（Web小説）は詳細ページへ落とす', () => {
    const url = resolveCardItemUrl(createItem({ contentTypeId: 'novel', fileCount: 0 }));
    expect(url).toBe('/contents/1');
  });

  it('ビューアー非対応タイプは詳細ページへ落とす', () => {
    const url = resolveCardItemUrl(createItem({ id: 42, contentTypeId: 'game' }));
    expect(url).toBe('/contents/42');
  });
});
