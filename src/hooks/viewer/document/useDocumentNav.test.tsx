import { act, render } from '@testing-library/react';
import type { MutableRefObject } from 'react';
import { describe, expect, it } from 'vitest';
import type { FlowMeasure } from '../../../utils/document/domPageProbe';
import type { ScrollMeasure } from '../../../utils/document/domScrollMeasure';
import type { DocBlock, DocumentModel } from '../../../utils/document/documentModel';
import { useDocumentNav, type DocumentNavResult, type DocumentNavOptions } from './useDocumentNav';

/** 全長1000文字。チャンク 400/400/200、1ページ = 1画面 = 100文字（= 100px） */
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

const CHARS_PER_SCREEN = 100;
const EXTENT = 100;

/** ページ送り用のフェイク実測（100文字 = 1ページ） */
const fakeFlowMeasure = (): FlowMeasure => ({
  scrollExtent: el =>
    Math.ceil((Number(el.dataset.end) - Number(el.dataset.start)) / CHARS_PER_SCREEN) * EXTENT,
  offsetPosition: (el, offset) =>
    Math.floor((offset - Number(el.dataset.start)) / CHARS_PER_SCREEN) * EXTENT
});

/** スクロール用のフェイク実測（1文字 = 1px） */
function fakeScrollMeasure(state: { pos: number }): ScrollMeasure {
  const chunkEls = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>('[data-doc-chunk]'));
  const startOffset = (el: HTMLElement) => Number(chunkEls(el)[0]?.dataset.start ?? 0);
  const scrollExtent = (el: HTMLElement) =>
    chunkEls(el).reduce((sum, c) => sum + Number(c.dataset.len), 0);
  return {
    box: el => {
      const extent = scrollExtent(el);
      const max = Math.max(0, extent - EXTENT);
      return { pos: Math.min(state.pos, max), max, clientExtent: EXTENT, scrollExtent: extent };
    },
    setReadingPos: (el, pos) => {
      state.pos = Math.max(0, Math.min(pos, Math.max(0, scrollExtent(el) - EXTENT)));
    },
    readingDistanceOf: (el, offset) => offset - startOffset(el),
    offsetAtLeadingEdge: el => startOffset(el) + state.pos,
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
  apiRef: MutableRefObject<DocumentNavResult | null>;
  options: DocumentNavOptions;
}) {
  const result = useDocumentNav(options);
  apiRef.current = result;
  if (result.scrollMode) {
    const { scroll } = result;
    const mounted = scroll.chunks.slice(scroll.mount.start, scroll.mount.end + 1);
    return (
      <div ref={scroll.scrollRef}>
        {mounted.map((chunk, i) => {
          const index = scroll.mount.start + i;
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
  const chunk = result.paged.chunks[result.paged.chunkIndex];
  return (
    <div ref={result.paged.flowRef} data-start={chunk?.startOffset} data-end={chunk?.endOffset} />
  );
}

function setup(overrides?: Partial<DocumentNavOptions>) {
  const apiRef: MutableRefObject<DocumentNavResult | null> = { current: null };
  const state = { pos: 0 };
  const options: DocumentNavOptions = {
    model: buildModel(),
    viewport: { width: EXTENT, height: EXTENT },
    writingMode: 'horizontal',
    layoutKey: 'k1',
    pageMode: 'paged',
    gap: 0,
    chunkChars: 400,
    flowMeasureFactory: fakeFlowMeasure,
    scrollMeasureFactory: () => fakeScrollMeasure(state),
    ...overrides
  };
  const view = render(<Harness apiRef={apiRef} options={options} />);
  const rerenderWith = async (patch: Partial<DocumentNavOptions>) => {
    await act(async () => {
      view.rerender(<Harness apiRef={apiRef} options={{ ...options, ...patch }} />);
    });
  };
  return { apiRef, view, options, state, rerenderWith };
}

describe('useDocumentNav', () => {
  it('ページ送りモードでは pagination を nav として返す', () => {
    const { apiRef } = setup();
    expect(apiRef.current!.scrollMode).toBe(false);
    expect(apiRef.current!.nav).toBe(apiRef.current!.paged);
  });

  it('スクロールモードでは scroll を nav として返す', () => {
    const { apiRef } = setup({ pageMode: 'scroll' });
    expect(apiRef.current!.scrollMode).toBe(true);
    expect(apiRef.current!.nav).toBe(apiRef.current!.scroll);
  });

  it('ページ送り → スクロール の切替で読書位置が引き継がれる', async () => {
    const { apiRef, rerenderWith } = setup();
    act(() => apiRef.current!.nav.gotoOffset(520));
    // ページ送りでは読書位置はページ先頭（500）に正規化される
    expect(apiRef.current!.nav.anchorOffset).toBe(500);

    await rerenderWith({ pageMode: 'scroll' });
    expect(apiRef.current!.scrollMode).toBe(true);
    expect(apiRef.current!.nav.anchorOffset).toBe(500);
  });

  it('スクロール → ページ送り の切替でも読書位置が引き継がれる', async () => {
    const { apiRef, rerenderWith } = setup({ pageMode: 'scroll' });
    act(() => apiRef.current!.nav.gotoOffset(520));
    // スクロールでは文字単位のまま保持される
    expect(apiRef.current!.nav.anchorOffset).toBe(520);

    await rerenderWith({ pageMode: 'paged' });
    expect(apiRef.current!.scrollMode).toBe(false);
    // 520 を含むページの先頭（500）へ引き継がれる
    expect(apiRef.current!.nav.anchorOffset).toBe(500);
    expect(apiRef.current!.paged.chunkIndex).toBe(1);
    expect(apiRef.current!.paged.localPage).toBe(1);
  });
});
