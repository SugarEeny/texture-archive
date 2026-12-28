import { describe, it, expect } from 'vitest';
import {
  buildBookmarkListEntries,
  countByKind,
  filterByKind,
  positionOf,
  thumbUrlOf,
  totalDurationMs
} from './bookmarkListEntry';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListFile,
  createMockBookmarkListItem,
  createMockListContent
} from '../../test-utils/mockBookmarkListDetail';

const detail = createMockBookmarkListDetail({
  contents: [
    createMockListContent(1, 'manga', '漫画'),
    createMockListContent(2, 'video', '映画'),
    createMockListContent(3, 'audio', '曲集'),
    createMockListContent(4, 'novel', '小説')
  ],
  files: [
    createMockBookmarkListFile({
      contentId: 3,
      fileIndex: 1,
      durationMs: 200_000,
      trackTitle: 'ラスト曲'
    })
  ],
  items: [
    createMockBookmarkListItem({
      bookmarkId: 10,
      contentId: 1,
      positionStart: 23,
      comment: '構図'
    }),
    createMockBookmarkListItem({
      bookmarkId: 11,
      contentId: 2,
      fileIndex: 1,
      positionStart: 754_560,
      positionEnd: 800_000
    }),
    createMockBookmarkListItem({
      bookmarkId: 12,
      contentId: 3,
      fileIndex: 1,
      positionStart: 5000,
      positionEnd: 65_000
    }),
    createMockBookmarkListItem({
      bookmarkId: 13,
      contentId: 3,
      fileIndex: 1,
      kind: 'file',
      positionStart: 0
    }),
    createMockBookmarkListItem({
      bookmarkId: 14,
      contentId: 4,
      positionStart: 1200,
      chapterTitle: '第3章',
      excerpt: '雨の匂い'
    }),
    createMockBookmarkListItem({
      bookmarkId: 15,
      contentId: 9,
      positionStart: 1000,
      unavailable: 'deleted'
    }),
    createMockBookmarkListItem({
      bookmarkId: 16,
      contentId: 8,
      positionStart: 1000,
      unavailable: 'hidden'
    })
  ]
});

const entries = buildBookmarkListEntries(detail);
const byId = (id: number) => entries.find((e) => e.id === id)!;

describe('buildBookmarkListEntries', () => {
  it('項目の順をそのまま保つ', () => {
    expect(entries.map((e) => e.id)).toEqual([10, 11, 12, 13, 14, 15, 16]);
  });

  it('画像: ページ印・p.N・ページ画像のサムネ・ビューアーの page へ移動', () => {
    const e = byId(10);
    expect(e.kind).toBe('image');
    expect(e.marker).toBe('page');
    expect(e.title).toBe('漫画');
    expect(e.position).toBe('p.23');
    expect(e.thumbUrl).toContain('/contents/1/page/23');
    expect(e.gotoUrl).toBe('/contents/1/view?page=23');
    expect(e.lengthMs).toBeNull();
  });

  it('動画: 区間は 1/100 秒の範囲・長さ・フレームのサムネ', () => {
    const e = byId(11);
    expect(e.kind).toBe('video');
    expect(e.marker).toBe('range');
    expect(e.position).toBe('12:34.56–13:20.00');
    expect(e.lengthMs).toBe(45_440);
    expect(e.lengthLabel).toBe('0:45.44');
    expect(e.thumbUrl).toContain('/video/frame?fileIndex=1&t=754560');
    expect(e.gotoUrl).toBe('/contents/2/view?file=1&t=754560&seek=1');
  });

  it('音声: 区間は作品サムネ・トラック名を持つ', () => {
    const e = byId(12);
    expect(e.kind).toBe('audio');
    expect(e.marker).toBe('range');
    expect(e.thumbUrl).toBe('/thumb/3.jpg');
    expect(e.trackTitle).toBe('ラスト曲');
  });

  it('音声の曲単体: 曲の印・時刻なし・先頭から再生', () => {
    const e = byId(13);
    expect(e.marker).toBe('track');
    expect(e.position).toBe('');
    expect(e.lengthMs).toBe(200_000);
    expect(e.gotoUrl).toBe('/contents/3/view?file=1&restart=1');
  });

  it('動画の点は点の印', () => {
    const d = createMockBookmarkListDetail({
      contents: [createMockListContent(2, 'video')],
      items: [createMockBookmarkListItem({ contentId: 2, positionStart: 1000 })]
    });
    const [e] = buildBookmarkListEntries(d);
    expect(e.marker).toBe('point');
    expect(e.position).toBe('0:01.00');
  });

  it('小説: 章名と抜粋を使い、位置が無くても壊れない', () => {
    const e = byId(14);
    expect(e.kind).toBe('document');
    // 位置は「章名 ‘抜粋の先頭…’」（承認済みデザイン B1）。抜粋が短ければ省略記号を付けない
    expect(e.position).toBe('第3章 ‘雨の匂い’');
    expect(e.excerpt).toBe('雨の匂い');
    expect(e.gotoUrl).toBe('/contents/4/view?pos=1200');
    const bare = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        contents: [createMockListContent(4, 'novel')],
        items: [createMockBookmarkListItem({ contentId: 4 })]
      })
    )[0];
    expect(bare.position).toBe('');
  });

  it('小説: 抜粋の先頭は 8 文字で切って省略記号を付け、章名が無ければ抜粋だけ', () => {
    const [e] = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        contents: [createMockListContent(4, 'novel')],
        items: [
          createMockBookmarkListItem({ contentId: 4, excerpt: '改札を抜けると、雨の匂いがした。' })
        ]
      })
    );
    expect(e.position).toBe('‘改札を抜けると、…’');
  });

  it('小説の範囲は文字数を長さに出し、時間には数えない', () => {
    const entries = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        contents: [createMockListContent(4, 'novel')],
        items: [
          createMockBookmarkListItem({
            contentId: 4,
            positionStart: 100,
            positionEnd: 1340,
            chapterTitle: '第1章'
          })
        ]
      })
    );
    const [e] = entries;
    expect(e.marker).toBe('range');
    expect(e.lengthMs).toBeNull();
    expect(e.lengthLabel).toBe('1,240 字');
    expect(totalDurationMs(entries)).toBe(0);
  });

  it('欠番: 理由に応じた題・移動先なし・サムネなし', () => {
    expect(byId(15).title).toBe('作品が削除されました');
    expect(byId(16).title).toBe('表示できない作品です');
    expect(byId(15).gotoUrl).toBeNull();
    expect(byId(15).thumbUrl).toBeNull();
    expect(byId(15).unavailable).toBe('deleted');
  });
});

describe('countByKind / filterByKind', () => {
  it('種類ごとの件数（欠番は推定した種類に数える）', () => {
    const c = countByKind(entries);
    expect(c.all).toBe(7);
    expect(c.image + c.video + c.audio + c.document).toBe(7);
    expect(c.video).toBe(1);
    expect(c.audio).toBe(2);
  });

  it('all は全件・種類は該当だけ（順は保つ）', () => {
    expect(filterByKind(entries, 'all')).toBe(entries);
    expect(filterByKind(entries, 'audio').map((e) => e.id)).toEqual([12, 13]);
  });
});

describe('totalDurationMs', () => {
  it('区間の長さ + 曲単体のファイル長。点・ページ・小説は 0', () => {
    expect(totalDurationMs(entries)).toBe(45_440 + 60_000 + 200_000);
  });

  it('欠番は数えない', () => {
    const d = createMockBookmarkListDetail({
      items: [
        createMockBookmarkListItem({
          contentId: 9,
          positionStart: 0,
          positionEnd: 5000,
          unavailable: 'deleted'
        })
      ]
    });
    expect(totalDurationMs(buildBookmarkListEntries(d))).toBe(0);
  });

  it('ファイル長が無い曲単体は 0', () => {
    const d = createMockBookmarkListDetail({
      contents: [createMockListContent(3, 'audio')],
      items: [createMockBookmarkListItem({ contentId: 3, kind: 'file' })]
    });
    expect(totalDurationMs(buildBookmarkListEntries(d))).toBe(0);
  });
});

describe('positionOf / thumbUrlOf（狭めた引数）', () => {
  it('抜粋・章名の無い項目でも位置を組める', () => {
    expect(positionOf({ kind: 'point', positionStart: 3, positionEnd: null }, 'image')).toBe('p.3');
    expect(positionOf({ kind: 'file', positionStart: 0, positionEnd: null }, 'audio')).toBe('');
    expect(positionOf({ kind: 'point', positionStart: 65000, positionEnd: null }, 'video')).toBe(
      '1:05.00'
    );
  });

  it('サムネ URL は画像=ページ・音声=作品の絵', () => {
    const base = { contentId: 7, kind: 'point', fileIndex: 0, positionStart: 2 };
    expect(thumbUrlOf(base, 'image', null)).toContain('/7/');
    expect(thumbUrlOf(base, 'audio', '/t.jpg')).toBe('/t.jpg');
  });
});
