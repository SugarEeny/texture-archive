import { describe, expect, it } from 'vitest';
import {
  completionCardLabel,
  completionTarget,
  formatCompletionPages,
  toCompletionSummary
} from './completionDisplay';
import { getContentTypeLabel } from './contentTypeVisual';
import { buildViewerUrl } from './viewerUrl';

const names = new Map([['manga', 'マンガ']]);

describe('completionCardLabel', () => {
  it.each([
    [0, '第0巻'],
    [1, '第1巻'],
    [1.5, '第1.5巻']
  ])('巻数 %s は %s', (volNumber, expected) => {
    expect(completionCardLabel({ volNumber, contentTypeId: 'manga' }, names)).toBe(expected);
  });

  it('巻数 null は形式名マップを優先する', () => {
    expect(completionCardLabel({ volNumber: null, contentTypeId: 'manga' }, names)).toBe('マンガ');
  });

  it('マップに無ければ既定ラベル、未知 id は「作品」', () => {
    expect(completionCardLabel({ volNumber: null, contentTypeId: 'video' }, new Map())).toBe(
      getContentTypeLabel('video')
    );
    expect(completionCardLabel({ volNumber: null, contentTypeId: 'zzz' }, new Map())).toBe('作品');
  });
});

describe('formatCompletionPages', () => {
  it('正の数だけ表示する', () => {
    expect(formatCompletionPages(32)).toBe('全32ページ');
    expect(formatCompletionPages(1)).toBe('全1ページ');
  });
  it.each([0, -1, null, undefined])('%s は null', (v) => {
    expect(formatCompletionPages(v)).toBeNull();
  });
});

describe('toCompletionSummary', () => {
  const base = {
    title: 'バリアント題',
    thumbnailUrl: '/t.jpg',
    contentTypeId: 'manga',
    totalPages: 10
  };

  it('本体はそのままのタイトル', () => {
    expect(toCompletionSummary({ ...base, parentContent: null })).toEqual({
      title: 'バリアント題',
      thumbnailUrl: '/t.jpg',
      contentTypeId: 'manga',
      pagesLabel: '全10ページ'
    });
  });

  it('バリアントは本体のタイトル', () => {
    const r = toCompletionSummary({
      ...base,
      totalPages: 0,
      thumbnailUrl: null,
      parentContent: { id: 1, title: '本体題' }
    });
    expect(r.title).toBe('本体題');
    expect(r.pagesLabel).toBeNull();
    expect(r.thumbnailUrl).toBeNull();
  });
});

describe('completionTarget', () => {
  it('ビューア対応形式はビューア URL で replace', () => {
    expect(completionTarget({ id: 5, contentTypeId: 'manga' })).toEqual({
      to: buildViewerUrl(5),
      replace: true
    });
  });

  it('非対応・未知の形式は詳細へ push', () => {
    expect(completionTarget({ id: 7, contentTypeId: 'zzz' })).toEqual({
      to: '/contents/7',
      replace: false
    });
  });
});
