import { describe, it, expect } from 'vitest';
import {
  buildAudioBookmarkEntries,
  buildImageBookmarkEntries,
  buildVideoBookmarkEntries,
  formatRangeLength
} from './bookmarkEntry';
import type { ContentDetailBookmark, ContentDetailFile } from '../../../types/ui';
import type { PageAnnotationMap } from '../../../hooks/viewer/usePageAnnotations';
import type { MomentAnnotationMap } from '../../../hooks/viewer/useVideoMomentAnnotations';

function bm(
  id: number,
  start: number,
  opts: Partial<ContentDetailBookmark> = {}
): ContentDetailBookmark {
  return {
    id,
    fileIndex: 0,
    positionStart: start,
    positionEnd: null,
    comment: null,
    createdAt: '',
    ...opts
  };
}

describe('buildImageBookmarkEntries', () => {
  it('ページ昇順・同ページは id 順に並べる（入力が createdAt desc 順でも）', () => {
    const entries = buildImageBookmarkEntries(
      1,
      [bm(5, 42), bm(4, 3), bm(2, 42), bm(9, 10)],
      new Map()
    );
    expect(entries.map((e) => e.id)).toEqual([4, 9, 2, 5]);
  });

  it('入力配列を破壊しない', () => {
    const input = [bm(2, 9), bm(1, 1)];
    buildImageBookmarkEntries(1, input, new Map());
    expect(input.map((b) => b.id)).toEqual([2, 1]);
  });

  it('ラベル・移動文言・サムネ URL・種別', () => {
    const [e] = buildImageBookmarkEntries(7, [bm(1, 42)], new Map());
    expect(e.label).toBe('p.42');
    expect(e.detailLabel).toBe('p.42');
    expect(e.gotoLabel).toBe('このページへ移動');
    expect(e.thumbUrl).toBe('/api/contents/7/page/42?q=thumb');
    expect(e.isRange).toBe(false);
    expect(e.position).toBe(42);
    expect(e.positionEnd).toBeNull();
  });

  it('注釈（評価・タグ）とコメントを載せる', () => {
    const ann: PageAnnotationMap = new Map([
      [42, { page: 42, score: 4, tags: [{ id: 1, title: '背景' }] }]
    ]);
    const [e] = buildImageBookmarkEntries(1, [bm(1, 42, { comment: 'メモ' })], ann);
    expect(e.score).toBe(4);
    expect(e.tags).toEqual([{ id: 1, title: '背景' }]);
    expect(e.comment).toBe('メモ');
    expect(e.hasAnnotation).toBe(true);
  });

  it('注釈が無ければ score null・tags 空・hasAnnotation false', () => {
    const [e] = buildImageBookmarkEntries(1, [bm(1, 42)], new Map());
    expect(e.score).toBeNull();
    expect(e.tags).toEqual([]);
    expect(e.comment).toBeNull();
    expect(e.hasAnnotation).toBe(false);
  });
});

describe('buildVideoBookmarkEntries', () => {
  it('時刻昇順・同時刻は id 順', () => {
    const entries = buildVideoBookmarkEntries(
      1,
      [bm(3, 9000), bm(2, 1000), bm(1, 9000)],
      new Map()
    );
    expect(entries.map((e) => e.id)).toEqual([2, 1, 3]);
  });

  it('点のラベルは 3:15・移動文言は「3:15 へ移動」・サムネは動画フレーム', () => {
    const [e] = buildVideoBookmarkEntries(7, [bm(1, 195000, { fileIndex: 2 })], new Map());
    expect(e.label).toBe('3:15');
    expect(e.gotoLabel).toBe('3:15 へ移動');
    expect(e.thumbUrl).toContain('/api/contents/7/');
    expect(e.isRange).toBe(false);
  });

  it('範囲のラベルは「3:15 – 4:02」で isRange', () => {
    const [e] = buildVideoBookmarkEntries(1, [bm(1, 195000, { positionEnd: 242000 })], new Map());
    expect(e.label).toBe('3:15 – 4:02');
    expect(e.gotoLabel).toBe('3:15 へ移動');
    expect(e.isRange).toBe(true);
    expect(e.positionEnd).toBe(242000);
  });

  it('詳細の見出しは 1/100 秒まで出す（一覧のラベルは秒で切り捨てのまま）', () => {
    const [point, range] = buildVideoBookmarkEntries(
      1,
      [bm(1, 195254), bm(2, 195254, { positionEnd: 242807 })],
      new Map()
    );
    expect(point.label).toBe('3:15');
    expect(point.detailLabel).toBe('3:15.25');
    expect(range.label).toBe('3:15 – 4:02');
    expect(range.detailLabel).toBe('3:15.25 – 4:02.81');
  });

  it('注釈は `${fileIndex}:${positionStart}` キーで引く', () => {
    const ann: MomentAnnotationMap = new Map([
      ['2:195000', { fileIndex: 2, positionMs: 195000, score: 5, tags: [{ id: 3, title: 'T' }] }]
    ]);
    const [hit, miss] = buildVideoBookmarkEntries(
      1,
      [bm(1, 195000, { fileIndex: 2 }), bm(2, 195000, { fileIndex: 1 })],
      ann
    ).sort((a, b) => a.id - b.id);
    expect(hit.score).toBe(5);
    expect(hit.tags).toEqual([{ id: 3, title: 'T' }]);
    expect(miss.score).toBeNull();
  });
});

function file(fileIndex: number, opts: Partial<ContentDetailFile> = {}): ContentDetailFile {
  return { fileIndex, fileName: `000${fileIndex}.mp3`, length: null, fileSize: null, ...opts };
}

describe('buildAudioBookmarkEntries', () => {
  const files = new Map([
    [0, file(0, { trackTitle: '朝の歌', length: 180000 })],
    [1, file(1, { originalName: 'night.wav', length: null })]
  ]);

  it('fileIndex 昇順 → 時刻昇順 → id 昇順に並べる', () => {
    const entries = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 5000, { fileIndex: 1 }), bm(5, 9000), bm(4, 9000), bm(3, 1000)],
      annotations: new Map(),
      files
    });
    expect(entries.map((e) => e.id)).toEqual([3, 4, 5, 1]);
  });

  it('点は「1:15」「1:15 から再生」、範囲は「1:15 – 2:02」', () => {
    const [point, range] = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 75000), bm(2, 75000, { positionEnd: 122000 })],
      annotations: new Map(),
      files
    });
    expect(point).toMatchObject({
      kind: 'audio',
      label: '1:15',
      gotoLabel: '1:15 から再生',
      isRange: false,
      position: 75000,
      positionEnd: null
    });
    expect(range).toMatchObject({
      label: '1:15 – 2:02',
      gotoLabel: '1:15 から再生',
      isRange: true,
      positionEnd: 122000
    });
  });

  it('詳細の見出しは 1/100 秒まで出す', () => {
    const [point, range] = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 75120), bm(2, 75120, { positionEnd: 122014 })],
      annotations: new Map(),
      files
    });
    expect(point.detailLabel).toBe('1:15.12');
    expect(range.detailLabel).toBe('1:15.12 – 2:02.01');
  });

  it('トラック名と長さを files から解決する', () => {
    const entries = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 0), bm(2, 0, { fileIndex: 1 }), bm(3, 0, { fileIndex: 7 })],
      annotations: new Map(),
      files
    });
    expect(entries[0].track).toEqual({ title: '朝の歌', durationMs: 180000 });
    expect(entries[1].track).toEqual({ title: 'night', durationMs: null });
    expect(entries[2].track).toEqual({ title: 'トラック 8', durationMs: null });
  });

  it('注釈は fileIndex:positionStart キー・thumbUrl は引数か空', () => {
    const annotations: MomentAnnotationMap = new Map([
      ['1:5000', { fileIndex: 1, positionMs: 5000, score: 4, tags: [{ id: 1, title: 'a' }] }]
    ]);
    const [a, b] = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 5000, { fileIndex: 1, comment: 'メモ' }), bm(2, 5000)],
      annotations,
      files,
      thumbUrl: '/t.jpg'
    });
    expect(b).toMatchObject({ score: 4, hasAnnotation: true, comment: 'メモ', thumbUrl: '/t.jpg' });
    expect(a).toMatchObject({ score: null, hasAnnotation: false });
    expect(
      buildAudioBookmarkEntries({ bookmarks: [bm(1, 0)], annotations, files })[0].thumbUrl
    ).toBe('');
  });

  it('入力配列を破壊しない', () => {
    const input = [bm(2, 9), bm(1, 1)];
    buildAudioBookmarkEntries({ bookmarks: input, annotations: new Map(), files });
    expect(input.map((b) => b.id)).toEqual([2, 1]);
  });
});

describe('formatRangeLength', () => {
  // 範囲は詳細調整モーダルで秒未満まで合わせられるので、長さも 1/100 秒まで出す
  it('1 秒未満', () => expect(formatRangeLength(350)).toBe('0.35 秒の範囲'));
  it('1/100 秒未満は四捨五入', () => expect(formatRangeLength(47006)).toBe('47.01 秒の範囲'));
  it('ちょうどの秒も小数 2 桁', () => expect(formatRangeLength(47000)).toBe('47.00 秒の範囲'));
  it('2 分 05.30 秒', () => expect(formatRangeLength(125300)).toBe('2 分 05.30 秒の範囲'));
  it('ちょうど 2 分', () => expect(formatRangeLength(120000)).toBe('2 分の範囲'));
  it('1 時間以上', () => expect(formatRangeLength(3725500)).toBe('1 時間 02 分 05.50 秒の範囲'));
  it('ちょうど 1 時間', () => expect(formatRangeLength(3600000)).toBe('1 時間の範囲'));
  it('繰り上がりで分が増える', () => expect(formatRangeLength(119996)).toBe('2 分の範囲'));
  it('0 以下は 0.00 秒', () => expect(formatRangeLength(-5)).toBe('0.00 秒の範囲'));
});

describe('buildAudioBookmarkEntries: 曲単体', () => {
  const files = new Map([[0, file(0, { trackTitle: '朝の歌', length: 180000 })]]);
  const whole = (id: number, fileIndex = 0) =>
    bm(id, 0, { fileIndex, kind: 'file', positionEnd: null });

  it('曲単体は isWholeTrack・点でも範囲でもない・「この曲を頭から再生」', () => {
    const [e] = buildAudioBookmarkEntries({
      bookmarks: [whole(1)],
      annotations: new Map(),
      files
    });
    expect(e).toMatchObject({
      isWholeTrack: true,
      isRange: false,
      label: '曲全体',
      detailLabel: '曲全体',
      gotoLabel: 'この曲を頭から再生',
      positionEnd: null
    });
  });

  it('点・範囲は isWholeTrack=false（kind 省略 / position）', () => {
    const entries = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 1000), bm(2, 1000, { kind: 'position' })],
      annotations: new Map(),
      files
    });
    expect(entries.map((e) => e.isWholeTrack)).toEqual([false, false]);
  });

  it('並びは fileIndex → 曲単体を先 → 時刻 → id', () => {
    const entries = buildAudioBookmarkEntries({
      bookmarks: [bm(1, 0, { fileIndex: 1 }), bm(2, 500), whole(3), whole(4, 1), bm(5, 100)],
      annotations: new Map(),
      files
    });
    expect(entries.map((e) => e.id)).toEqual([3, 5, 2, 4, 1]);
  });

  it('注釈は曲単体が `${fileIndex}:file`、点が `${fileIndex}:${positionStart}` で引ける', () => {
    const annotations: MomentAnnotationMap = new Map([
      ['0:file', { fileIndex: 0, positionMs: 0, score: 4, tags: [] }],
      ['0:0', { fileIndex: 0, positionMs: 0, score: 1, tags: [] }]
    ]);
    const entries = buildAudioBookmarkEntries({
      bookmarks: [whole(1), bm(2, 0)],
      annotations,
      files
    });
    expect(entries.map((e) => e.score)).toEqual([4, 1]);
  });
});

describe('画像・動画の isWholeTrack', () => {
  it('常に false', () => {
    expect(buildImageBookmarkEntries(1, [bm(1, 3)], new Map())[0].isWholeTrack).toBe(false);
    expect(buildVideoBookmarkEntries(1, [bm(1, 3)], new Map())[0].isWholeTrack).toBe(false);
  });
});
