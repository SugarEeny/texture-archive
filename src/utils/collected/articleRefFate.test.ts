import { describe, expect, it } from 'vitest';
import {
  articleDroppedWarnings,
  articleRefFate,
  articleRowNote,
  isConnectedFate,
  tallyArticleRefs,
  type ArticleRefRow
} from './articleRefFate';
import type { CollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';

function row(over: Partial<ArticleRefRow> = {}): ArticleRefRow {
  return {
    kind: 'images',
    fileCount: 10,
    checked: true,
    isMain: true,
    status: 'ready',
    setId: 1,
    variantNumber: null,
    ...over
  };
}
const ref = (kind: CollectedRef['kind'], position: number): CollectedRef => ({ kind, position });

describe('articleRefFate', () => {
  it('チェック ON の本体 → main、本体でない ON → variant', () => {
    expect(articleRefFate(ref('images', 1), [row()])).toBe('main');
    expect(articleRefFate(ref('images', 1), [row({ isMain: false, variantNumber: 1 })])).toBe(
      'variant'
    );
  });

  it('OFF / 受信中 / 取り込み済みは dropped', () => {
    expect(articleRefFate(ref('images', 1), [row({ checked: false, isMain: false })])).toEqual({
      fate: 'dropped',
      reason: 'off',
      setId: 1
    });
    expect(
      articleRefFate(ref('images', 1), [row({ status: 'receiving', checked: false })])
    ).toEqual({ fate: 'dropped', reason: 'receiving', setId: 1 });
    expect(articleRefFate(ref('images', 1), [row({ status: 'imported', checked: false })])).toEqual(
      { fate: 'dropped', reason: 'imported', setId: 1 }
    );
  });

  it('束が無い・範囲外は missing（境界 n = fileCount は繋がる）', () => {
    expect(articleRefFate(ref('audio', 1), [row()])).toBe('missing');
    expect(articleRefFate(ref('images', 11), [row()])).toBe('missing');
    expect(articleRefFate(ref('images', 10), [row()])).toBe('main');
  });
});

describe('tallyArticleRefs / 文言', () => {
  const rows = [
    row({ checked: false, isMain: false }),
    row({ kind: 'audio', setId: 2, status: 'receiving', checked: false, isMain: false })
  ];

  it('同じ参照が複数回出たら回数分数える', () => {
    const t = tallyArticleRefs([ref('images', 1), ref('images', 1), ref('images', 2)], rows);
    expect(t.images.off).toBe(3);
    expect(t.audio.receiving).toBe(0);
  });

  it('警告は種類・理由ごとに 1 行', () => {
    const t = tallyArticleRefs(
      [ref('images', 1), ref('images', 2), ref('audio', 1), ref('video', 1)],
      rows
    );
    expect(articleDroppedWarnings(t)).toEqual([
      'うち画像 2 件は取り込まれません（画像の束が OFF）',
      'うち音声 1 件は取り込まれません（音声の束は受信中）'
    ]);
  });

  it('取り込み済みの文言', () => {
    const t = tallyArticleRefs([ref('images', 1)], [row({ status: 'imported', checked: false })]);
    expect(articleDroppedWarnings(t)).toEqual([
      'うち画像 1 件は取り込まれません（画像の束は取り込み済み）'
    ]);
  });

  it('警告は繋がる参照・missing だけなら出ない', () => {
    const t = tallyArticleRefs([ref('images', 1), ref('images', 99)], [row()]);
    expect(articleDroppedWarnings(t)).toEqual([]);
  });

  it('行の注記: 本体・差分とも「繋がります」、OFF は「入れると、」', () => {
    const on = tallyArticleRefs(
      Array.from({ length: 8 }, (_, i) => ref('images', i + 1)),
      [row()]
    );
    expect(articleRowNote('images', on.images)).toBe('記事の画像 8 件が繋がります');
    const variant = tallyArticleRefs(
      Array.from({ length: 8 }, (_, i) => ref('images', i + 1)),
      [row({ isMain: false, variantNumber: 1 })]
    );
    expect(articleRowNote('images', variant.images)).toBe('記事の画像 8 件が繋がります');
    const off = tallyArticleRefs(
      Array.from({ length: 8 }, (_, i) => ref('images', i + 1)),
      [row({ checked: false, isMain: false })]
    );
    expect(articleRowNote('images', off.images)).toBe('入れると、記事の画像 8 件が繋がります');
  });

  it('参照が無い・受信中の行の注記は null', () => {
    const t = tallyArticleRefs([ref('audio', 1)], rows);
    expect(articleRowNote('images', t.images)).toBeNull();
    expect(articleRowNote('audio', t.audio)).toBeNull();
  });

  it('isConnectedFate', () => {
    expect(isConnectedFate('main')).toBe(true);
    expect(isConnectedFate('variant')).toBe(true);
    expect(isConnectedFate('missing')).toBe(false);
    expect(isConnectedFate({ fate: 'dropped', reason: 'off', setId: 1 })).toBe(false);
  });
});
