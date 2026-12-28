import { act, render } from '@testing-library/react';
import type { MutableRefObject } from 'react';
import { describe, expect, it } from 'vitest';
import type { FlowMeasure } from '../../../utils/document/domPageProbe';
import type { DocBlock, DocumentModel } from '../../../utils/document/documentModel';
import {
  useDocumentPagination,
  type DocumentPaginationApi,
  type DocumentPaginationOptions
} from './useDocumentPagination';

/** 25段落 × 39文字（区切り込み40文字/ブロック、全長1000文字）のモデル */
function buildModel(): DocumentModel {
  const blocks: DocBlock[] = [];
  for (let i = 0; i < 25; i++) {
    blocks.push({
      type: 'paragraph',
      offset: i * 40,
      text: 'あ'.repeat(39),
      rubies: [],
      decorations: []
    });
  }
  return { blocks, totalLength: 24 * 40 + 39, toc: [], images: new Map() };
}

/**
 * 均一レイアウトのフェイク測定: 100文字 = 1ページ（extent 1000, gap 0）。
 * ハーネスが data-start / data-end に現在チャンクの範囲を書く契約。
 * blindOffsets に含まれるオフセットは測定不能（null）を返す
 * ＝ 空行段落・改ページ・挿絵のようにテキストノードを持たないブロックの退化ケース。
 */
const CHARS_PER_PAGE = 100;
const EXTENT = 1000;
function fakeMeasureFactory(blindOffsets?: (offset: number) => boolean): () => FlowMeasure {
  return () => ({
    scrollExtent: (el) => {
      const size = Number(el.dataset.end) - Number(el.dataset.start);
      return Math.ceil(size / CHARS_PER_PAGE) * EXTENT;
    },
    offsetPosition: (el, offset) =>
      blindOffsets?.(offset)
        ? null
        : Math.floor((offset - Number(el.dataset.start)) / CHARS_PER_PAGE) * EXTENT
  });
}

function Harness({
  apiRef,
  options
}: {
  apiRef: MutableRefObject<DocumentPaginationApi | null>;
  options: DocumentPaginationOptions;
}) {
  const api = useDocumentPagination(options);
  apiRef.current = api;
  const chunk = api.chunks[api.chunkIndex];
  return <div ref={api.flowRef} data-start={chunk?.startOffset} data-end={chunk?.endOffset} />;
}

function setup(overrides?: Partial<DocumentPaginationOptions>) {
  const apiRef: MutableRefObject<DocumentPaginationApi | null> = { current: null };
  const options: DocumentPaginationOptions = {
    model: buildModel(),
    viewport: { width: EXTENT, height: 800 },
    writingMode: 'horizontal',
    layoutKey: 'k1',
    gap: 0,
    chunkChars: 400,
    measureFactory: fakeMeasureFactory(),
    ...overrides
  };
  const view = render(<Harness apiRef={apiRef} options={options} />);
  return { apiRef, view, options };
}

describe('useDocumentPagination', () => {
  it('初期状態: チャンク0 ページ0、実測 + 推定の総ページ数を返す', () => {
    const { apiRef } = setup();
    const api = apiRef.current!;
    // チャンク分割: 400/400/200 文字 → 4+4+2 ページ
    expect(api.chunks).toHaveLength(3);
    expect(api.chunkIndex).toBe(0);
    expect(api.localPage).toBe(0);
    expect(api.globalPage).toBe(1);
    expect(api.totalPages).toBe(10);
    expect(api.atStart).toBe(true);
  });

  it('next() でページが進み、anchorOffset がページ先頭に揃う', () => {
    const { apiRef } = setup();
    act(() => apiRef.current!.next());
    expect(apiRef.current!.localPage).toBe(1);
    expect(apiRef.current!.anchorOffset).toBe(100);
    expect(apiRef.current!.globalPage).toBe(2);
  });

  it('チャンク末尾の next() で次チャンクの先頭ページへ移る', () => {
    const { apiRef } = setup({ initialOffset: 399 });
    expect(apiRef.current!.chunkIndex).toBe(0);
    expect(apiRef.current!.localPage).toBe(3);
    act(() => apiRef.current!.next());
    expect(apiRef.current!.chunkIndex).toBe(1);
    expect(apiRef.current!.localPage).toBe(0);
    expect(apiRef.current!.globalPage).toBe(5);
  });

  it('チャンク先頭の prev() で前チャンクの最終ページへ移る', () => {
    const { apiRef } = setup({ initialOffset: 400 });
    expect(apiRef.current!.chunkIndex).toBe(1);
    act(() => apiRef.current!.prev());
    expect(apiRef.current!.chunkIndex).toBe(0);
    expect(apiRef.current!.localPage).toBe(3);
  });

  it('gotoOffset で任意位置へジャンプできる（範囲はクランプ）', () => {
    const { apiRef } = setup();
    act(() => apiRef.current!.gotoOffset(850));
    expect(apiRef.current!.chunkIndex).toBe(2);
    expect(apiRef.current!.localPage).toBe(0);
    act(() => apiRef.current!.gotoOffset(999999));
    expect(apiRef.current!.chunkIndex).toBe(2);
    act(() => apiRef.current!.gotoOffset(-1));
    expect(apiRef.current!.chunkIndex).toBe(0);
    expect(apiRef.current!.atStart).toBe(true);
  });

  it('最終ページで atEnd になり、next() しても進まない', () => {
    const { apiRef } = setup({ initialOffset: 950 });
    expect(apiRef.current!.chunkIndex).toBe(2);
    expect(apiRef.current!.localPage).toBe(1);
    expect(apiRef.current!.atEnd).toBe(true);
    act(() => apiRef.current!.next());
    expect(apiRef.current!.localPage).toBe(1);
  });

  it('モデルが無い間は空の状態を返す', () => {
    const { apiRef } = setup({ model: null });
    expect(apiRef.current!.chunks).toHaveLength(0);
    expect(apiRef.current!.totalPages).toBe(0);
  });

  // 回帰: 青空文庫 txt は空行（テキストノードを持たないブロック）だらけで、
  // そこに当たると DOM 実測が null を返す。実測に依存してページ送りが死んでいた
  it('測定できないオフセットがあってもページ送りは機能する', () => {
    // チャンク末尾（endOffset - 1）を含む一部オフセットが測定不能なケース
    const blind = (offset: number) => offset >= 380;
    const { apiRef } = setup({ measureFactory: fakeMeasureFactory(blind) });

    act(() => apiRef.current!.next());
    expect(apiRef.current!.localPage).toBe(1);
    act(() => apiRef.current!.next());
    act(() => apiRef.current!.next());
    expect(apiRef.current!.localPage).toBe(3);
    // 測定不能領域を跨いでも次チャンクへ進める
    act(() => apiRef.current!.next());
    expect(apiRef.current!.chunkIndex).toBe(1);
    expect(apiRef.current!.localPage).toBe(0);
    act(() => apiRef.current!.prev());
    expect(apiRef.current!.chunkIndex).toBe(0);
    expect(apiRef.current!.localPage).toBe(3);
  });

  // 隣接ページ参照（DocumentPageTrack の先読みスロット用）: チャンク境界をまたぐ
  describe('nextRef / prevRef（隣接ページの所在）', () => {
    it('チャンク内では同一チャンクの ±1 ページを指す', () => {
      const { apiRef } = setup();
      act(() => apiRef.current!.next()); // chunk0 page1
      expect(apiRef.current!.nextRef).toEqual({ chunkIndex: 0, page: 2 });
      expect(apiRef.current!.prevRef).toEqual({ chunkIndex: 0, page: 0 });
    });

    it('文書先頭では prevRef=null、文書末尾では nextRef=null', () => {
      const { apiRef } = setup();
      expect(apiRef.current!.prevRef).toBeNull();
      expect(apiRef.current!.nextRef).toEqual({ chunkIndex: 0, page: 1 });

      const end = setup({ initialOffset: 950 }); // chunk2 page1 = 文書末尾
      expect(end.apiRef.current!.atEnd).toBe(true);
      expect(end.apiRef.current!.nextRef).toBeNull();
      expect(end.apiRef.current!.prevRef).toEqual({ chunkIndex: 2, page: 0 });
    });

    it('チャンク末尾の nextRef は次チャンクの先頭ページを指す', () => {
      const { apiRef } = setup({ initialOffset: 399 }); // chunk0 page3（末尾）
      expect(apiRef.current!.atChunkEnd).toBe(true);
      expect(apiRef.current!.nextRef).toEqual({ chunkIndex: 1, page: 0 });
      expect(apiRef.current!.prevRef).toEqual({ chunkIndex: 0, page: 2 });
    });

    it('チャンク先頭の prevRef は前チャンクの最終ページを指す', () => {
      const { apiRef } = setup({ initialOffset: 400 }); // chunk1 page0（先頭）
      expect(apiRef.current!.chunkIndex).toBe(1);
      // 前チャンク(chunk0)は 4 ページ → 最終ページ index 3
      expect(apiRef.current!.prevRef).toEqual({ chunkIndex: 0, page: 3 });
      expect(apiRef.current!.nextRef).toEqual({ chunkIndex: 1, page: 1 });
    });
  });

  // 見開きは「現在ページ + 次ページ」を並べる純カーソル方式。ページの割り付けは単ページと同一で、
  // 送り幅だけが 2 になる（チャンク 400/400/200 = 4/4/2 ページ）
  describe('見開き（step=2）', () => {
    it('next() / prev() で2ページずつ動く', () => {
      const { apiRef } = setup({ step: 2 });
      act(() => apiRef.current!.next());
      expect(apiRef.current!.localPage).toBe(2);
      act(() => apiRef.current!.prev());
      expect(apiRef.current!.localPage).toBe(0);
    });

    it('prev/next が対称（進んで戻ると同じ見開きに戻る）', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 150 }); // chunk0 page1
      const before = { c: apiRef.current!.chunkIndex, p: apiRef.current!.localPage };
      act(() => apiRef.current!.next());
      act(() => apiRef.current!.prev());
      expect({ c: apiRef.current!.chunkIndex, p: apiRef.current!.localPage }).toEqual(before);
    });

    it('prev/next はチャンク境界をまたいでも対称', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 399 }); // chunk0 page3（末尾）
      const before = { c: apiRef.current!.chunkIndex, p: apiRef.current!.localPage };
      act(() => apiRef.current!.next()); // → chunk1 page1
      expect(apiRef.current!.chunkIndex).toBe(1);
      expect(apiRef.current!.localPage).toBe(1);
      act(() => apiRef.current!.prev());
      expect({ c: apiRef.current!.chunkIndex, p: apiRef.current!.localPage }).toEqual(before);
    });

    it('2ページ進んで次チャンクへ溢れる', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 250 }); // chunk0 page2
      act(() => apiRef.current!.next()); // page4 → chunk1 page0
      expect(apiRef.current!.chunkIndex).toBe(1);
      expect(apiRef.current!.localPage).toBe(0);
    });

    it('チャンク先頭の prev() は前チャンクの最終-1ページへ（負値予約 -2）', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 400 }); // chunk1 page0
      act(() => apiRef.current!.prev());
      expect(apiRef.current!.chunkIndex).toBe(0);
      expect(apiRef.current!.localPage).toBe(2); // chunk0 は4ページ → 4-2
    });

    it('チャンク2ページ目の prev() は前チャンクの最終ページへ（負値予約 -1）', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 550 }); // chunk1 page1
      expect(apiRef.current!.localPage).toBe(1);
      act(() => apiRef.current!.prev());
      expect(apiRef.current!.chunkIndex).toBe(0);
      expect(apiRef.current!.localPage).toBe(3); // chunk0 は4ページ → 4-1
    });

    it('見開きの2ページ目が文書末尾なら atEnd で、next() しても進まない', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 850 }); // chunk2 page0、見開きは(0,1)=末尾
      expect(apiRef.current!.chunkIndex).toBe(2);
      expect(apiRef.current!.localPage).toBe(0);
      expect(apiRef.current!.atEnd).toBe(true);
      act(() => apiRef.current!.next());
      expect(apiRef.current!.localPage).toBe(0);
    });
  });

  // 見開きのトラックは 中央(p, p+1) / 次(p+2, p+3) / 前(p-2, p-1) を先読みするため ±1..±3 を要求する
  describe('refAt（任意 delta の隣接ページ）', () => {
    it('見開きの2ページ目・次スプレッドの2ページを引ける', () => {
      const { apiRef } = setup({ step: 2 }); // chunk0 page0
      expect(apiRef.current!.refAt(1)).toEqual({ chunkIndex: 0, page: 1 });
      expect(apiRef.current!.refAt(2)).toEqual({ chunkIndex: 0, page: 2 });
      expect(apiRef.current!.refAt(3)).toEqual({ chunkIndex: 0, page: 3 });
    });

    it('見開きがチャンク境界をまたぐ位置では2ページ目が次チャンクを指す', () => {
      const { apiRef } = setup({ step: 2, initialOffset: 399 }); // chunk0 page3（末尾）
      expect(apiRef.current!.refAt(1)).toEqual({ chunkIndex: 1, page: 0 });
      expect(apiRef.current!.refAt(2)).toEqual({ chunkIndex: 1, page: 1 });
    });

    it('文書の外は null', () => {
      const { apiRef } = setup({ step: 2 });
      expect(apiRef.current!.refAt(-1)).toBeNull();
      const end = setup({ step: 2, initialOffset: 950 }); // chunk2 page1 = 文書末尾
      expect(end.apiRef.current!.refAt(1)).toBeNull();
    });
  });

  it('レイアウト変更後は anchorOffset のページへ復帰する', () => {
    const { apiRef, view, options } = setup();
    act(() => apiRef.current!.gotoOffset(520));
    expect(apiRef.current!.chunkIndex).toBe(1);
    expect(apiRef.current!.localPage).toBe(1);
    const anchor = apiRef.current!.anchorOffset;

    // 1ページあたりの文字数が変わらないフェイク測定なので、同じページへ戻ることを確認する
    view.rerender(<Harness apiRef={apiRef} options={{ ...options, layoutKey: 'k2' }} />);
    expect(apiRef.current!.chunkIndex).toBe(1);
    expect(apiRef.current!.localPage).toBe(1);
    expect(apiRef.current!.anchorOffset).toBe(anchor);
  });
});
