import { act, fireEvent, render } from '@testing-library/react';
import type { MutableRefObject } from 'react';
import { describe, expect, it } from 'vitest';
import type { DocBlock, DocumentModel } from '../../../utils/document/documentModel';
import type { ScrollMeasure } from '../../../utils/document/domScrollMeasure';
import {
  useDocumentScroll,
  type DocumentScrollApi,
  type DocumentScrollOptions
} from './useDocumentScroll';

/** 25段落 × 39文字（区切り込み40文字/ブロック、全長1000文字） */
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

/** 1画面 = 200文字（= 200px）。チャンクは 400/400/200 文字 → 400/400/200 px */
const CLIENT_EXTENT = 200;

/**
 * 「1文字 = 1px」の線形レイアウトのフェイク実測。
 * マウント中のチャンクはハーネスが data-doc-chunk / data-start / data-len を書く契約。
 * blind = true なら実測不能（null）を返す＝テキストノードを持たないブロックの退化ケース。
 */
function createFakeMeasure(state: { pos: number }, blind = false): ScrollMeasure {
  const chunkEls = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>('[data-doc-chunk]'));
  const startOffset = (el: HTMLElement) => Number(chunkEls(el)[0]?.dataset.start ?? 0);
  const scrollExtent = (el: HTMLElement) =>
    chunkEls(el).reduce((sum, c) => sum + Number(c.dataset.len), 0);

  return {
    box: el => {
      const extent = scrollExtent(el);
      const max = Math.max(0, extent - CLIENT_EXTENT);
      return {
        pos: Math.min(state.pos, max),
        max,
        clientExtent: CLIENT_EXTENT,
        scrollExtent: extent
      };
    },
    setReadingPos: (el, pos) => {
      state.pos = Math.max(0, Math.min(pos, Math.max(0, scrollExtent(el) - CLIENT_EXTENT)));
    },
    readingDistanceOf: (el, offset) => (blind ? null : offset - startOffset(el)),
    offsetAtLeadingEdge: el => (blind ? null : startOffset(el) + state.pos),
    chunkExtents: el => {
      const map = new Map<number, number>();
      for (const c of chunkEls(el)) map.set(Number(c.dataset.docChunk), Number(c.dataset.len));
      return map;
    }
  };
}

function Harness({
  apiRef,
  options
}: {
  apiRef: MutableRefObject<DocumentScrollApi | null>;
  options: DocumentScrollOptions;
}) {
  const api = useDocumentScroll(options);
  apiRef.current = api;
  const mounted = api.chunks.slice(api.mount.start, api.mount.end + 1);
  return (
    <div ref={api.scrollRef} data-testid='scroll'>
      {mounted.map((chunk, i) => {
        const index = api.mount.start + i;
        return (
          <div
            key={index}
            data-doc-chunk={index}
            data-start={chunk.startOffset}
            data-len={chunk.endOffset - chunk.startOffset}
          />
        );
      })}
    </div>
  );
}

function setup(overrides?: Partial<DocumentScrollOptions>, blind = false) {
  const apiRef: MutableRefObject<DocumentScrollApi | null> = { current: null };
  const state = { pos: 0 };
  const measure = createFakeMeasure(state, blind);
  const options: DocumentScrollOptions = {
    model: buildModel(),
    viewport: { width: 400, height: CLIENT_EXTENT },
    writingMode: 'horizontal',
    layoutKey: 'k1',
    enabled: true,
    chunkChars: 400,
    measureFactory: () => measure,
    ...overrides
  };
  const view = render(<Harness apiRef={apiRef} options={options} />);
  const el = view.getByTestId('scroll');
  /** ユーザーのスクロールを再現する（実測位置を動かして scroll を発火し、rAF を1回進める） */
  const scrollTo = async (pos: number) => {
    await act(async () => {
      state.pos = pos;
      fireEvent.scroll(el);
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  };
  return { apiRef, view, options, state, scrollTo };
}

describe('useDocumentScroll', () => {
  it('初期状態: 先頭チャンクだけを載せ、読書位置は先頭', () => {
    const { apiRef } = setup();
    const api = apiRef.current!;
    expect(api.chunks).toHaveLength(3);
    expect(api.mount).toEqual({ start: 0, end: 0 });
    expect(api.anchorOffset).toBe(0);
    expect(api.atStart).toBe(true);
  });

  it('initialOffset のチャンクだけを載せ、その位置までスクロールする', () => {
    const { apiRef, state } = setup({ initialOffset: 450 });
    expect(apiRef.current!.mount).toEqual({ start: 1, end: 1 });
    expect(apiRef.current!.anchorOffset).toBe(450);
    // チャンク1 は 400 文字目から。450 - 400 = 50px 分スクロールされる
    expect(state.pos).toBe(50);
  });

  it('スクロールすると読書位置（文字オフセット）が追従する', async () => {
    const { apiRef, scrollTo } = setup();
    await scrollTo(120);
    expect(apiRef.current!.anchorOffset).toBe(120);
  });

  it('末尾まで1画面を切ったら次チャンクを継ぎ足す', async () => {
    const { apiRef, scrollTo } = setup();
    // チャンク0 は 400px、1画面 200px → 読み進み量の最大は 200px
    await scrollTo(50);
    expect(apiRef.current!.mount).toEqual({ start: 0, end: 1 });
  });

  it('継ぎ足しは1回のスクロールにつき1チャンクだけ（一気に全部載せない）', async () => {
    const { apiRef, scrollTo } = setup();
    await scrollTo(50);
    expect(apiRef.current!.mount.end).toBe(1);
    await scrollTo(600);
    expect(apiRef.current!.mount.end).toBe(2);
  });

  it('先頭まで1画面を切ったら前チャンクを継ぎ足し、表示位置がズレないよう補正する', async () => {
    const { apiRef, state, scrollTo } = setup({ initialOffset: 850 });
    expect(apiRef.current!.mount).toEqual({ start: 2, end: 2 });

    await scrollTo(0);
    // 前チャンク（400px）が前に入るので、同じ文字を見続けるには読み進み量を 400px 足す
    expect(apiRef.current!.mount).toEqual({ start: 1, end: 2 });
    expect(state.pos).toBe(400);
    expect(apiRef.current!.anchorOffset).toBe(800);
  });

  it('遠方へのジャンプはマウント範囲をそのチャンクだけにリセットする', async () => {
    const { apiRef, state } = setup();
    await act(async () => apiRef.current!.gotoOffset(450));
    expect(apiRef.current!.mount).toEqual({ start: 1, end: 1 });
    expect(apiRef.current!.anchorOffset).toBe(450);
    expect(state.pos).toBe(50);
  });

  it('next() は1画面分進み、prev() は戻る', async () => {
    const { apiRef, state, scrollTo } = setup();
    await act(async () => apiRef.current!.next());
    // 1画面（200px）の 0.9 倍 = 180px
    expect(state.pos).toBe(180);
    await scrollTo(180);
    await act(async () => apiRef.current!.prev());
    expect(state.pos).toBe(0);
  });

  it('末尾に達すると atEnd になる', async () => {
    const { apiRef, scrollTo } = setup({ initialOffset: 850 });
    // 全チャンクを載せるため一度先頭側へ戻してから末尾へ
    await scrollTo(0);
    await scrollTo(99999);
    expect(apiRef.current!.atEnd).toBe(true);
  });

  it('レイアウト変更後も同じ読書位置へ復帰する', async () => {
    const { apiRef, view, options, state, scrollTo } = setup();
    await scrollTo(120);
    expect(apiRef.current!.anchorOffset).toBe(120);

    state.pos = 0; // レイアウト再計算でスクロール位置が失われた状況を再現
    await act(async () => {
      view.rerender(<Harness apiRef={apiRef} options={{ ...options, layoutKey: 'k2' }} />);
    });
    expect(apiRef.current!.anchorOffset).toBe(120);
    expect(state.pos).toBe(120);
  });

  it('無効時（ページ送りモード）は何も測らず操作もしない', async () => {
    const { apiRef, state } = setup({ enabled: false, initialOffset: 850 });
    expect(state.pos).toBe(0);
    await act(async () => apiRef.current!.next());
    expect(state.pos).toBe(0);
  });

  // 回帰: 実測が壊れてもスクロール操作自体は死なせない（useDocumentPagination と同じ精神）
  it('実測できなくてもスクロール操作は機能する', async () => {
    const { apiRef, state } = setup({}, true);
    await act(async () => apiRef.current!.next());
    expect(state.pos).toBe(180);
    expect(apiRef.current!.chunks).toHaveLength(3);
  });

  it('モデルが無い間は空の状態を返す', () => {
    const { apiRef } = setup({ model: null });
    expect(apiRef.current!.chunks).toHaveLength(0);
    expect(apiRef.current!.totalPages).toBe(0);
  });

  // 縦書きスクロールは本文箱を全幅化するため、ページ数推定の可視読書幅も containerWidth を使う
  // （viewport.width のままだと総ページが pageMargin×2 ぶん過大になる）。
  // chunk0 実測で pxPerChar=1 → totalExtent≈1000。÷ viewportExtent で総ページが決まる
  it('縦書きは viewportExtent に containerWidth を使う（総ページ=1000/幅）', () => {
    const { apiRef } = setup({ writingMode: 'vertical', containerWidth: 500 });
    expect(apiRef.current!.totalPages).toBe(2); // 1000 / 500
  });

  it('縦書きの containerWidth が狭いほど総ページは増える（全幅が効いている対照）', () => {
    const { apiRef } = setup({ writingMode: 'vertical', containerWidth: 250 });
    expect(apiRef.current!.totalPages).toBe(4); // 1000 / 250
  });

  it('縦書きで containerWidth 未指定なら viewport.width にフォールバックする', () => {
    // viewport.width=400 → 1000/400 = ceil 2.5 = 3
    const { apiRef } = setup({ writingMode: 'vertical' });
    expect(apiRef.current!.totalPages).toBe(3);
  });

  // 横書き（縦スクロール）も本文箱を全高化するため、可視読書高に containerHeight を使う
  it('横書きは viewportExtent に containerHeight を使う（総ページ=1000/高さ）', () => {
    const { apiRef } = setup({ writingMode: 'horizontal', containerHeight: 500 });
    expect(apiRef.current!.totalPages).toBe(2); // 1000 / 500
  });

  it('横書きで containerHeight 未指定なら viewport.height にフォールバックする', () => {
    // viewport.height=200 → 1000/200 = 5
    const { apiRef } = setup({ writingMode: 'horizontal' });
    expect(apiRef.current!.totalPages).toBe(5);
  });
});
