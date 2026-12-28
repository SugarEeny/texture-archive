import { render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentPageTrack } from './DocumentPageTrack';

const viewport = { width: 400, height: 600 };
const blocksA: DocBlock[] = [
  { type: 'paragraph', offset: 0, text: 'ぺージA', rubies: [], decorations: [] }
];
const blocksB: DocBlock[] = [
  { type: 'paragraph', offset: 100, text: 'ぺージB', rubies: [], decorations: [] }
];

function renderTrack(overrides: Partial<ComponentProps<typeof DocumentPageTrack>> = {}) {
  const props: ComponentProps<typeof DocumentPageTrack> = {
    writingMode: 'horizontal',
    viewport,
    gap: 40,
    showRuby: false,
    imageUrls: new Map<string, string>(),
    center: { blocks: blocksA, page: 2 },
    prev: { blocks: blocksA, page: 1 },
    next: { blocks: blocksB, page: 0 },
    ...overrides
  };
  const view = render(<DocumentPageTrack {...props} />);
  return { container: view.container, rerender: view.rerender, props };
}

const slot = (c: HTMLElement, role: string) =>
  c.querySelector<HTMLElement>(`[data-slot='${role}']`);
const flowOf = (el: HTMLElement | null) => el?.querySelector<HTMLElement>('[data-document-flow]');

describe('DocumentPageTrack', () => {
  it('横書き(LTR): 次ページ=右スロット(+100%) / 前ページ=左スロット(-100%)、各スロットは該当ページを静止描画', () => {
    const { container } = renderTrack();
    // center: page2 → translateX(-2*(400+40))
    expect(flowOf(slot(container, 'center'))!.style.transform).toBe('translateX(-880px)');
    // next は右スロット（コンテナ全幅ぶん右へ）。別チャンク blocksB を page0 で描画
    const next = slot(container, 'next')!;
    expect(next.style.transform).toBe('translateX(100%)');
    expect(flowOf(next)!.style.transform).toBe('translateX(0px)');
    expect(next.textContent).toContain('ぺージB');
    // prev は左スロット
    const prev = slot(container, 'prev')!;
    expect(prev.style.transform).toBe('translateX(-100%)');
    expect(flowOf(prev)!.style.transform).toBe('translateX(-440px)');
  });

  it('縦書き(RTL): 次ページ=左スロット(-100%) / 前ページ=右スロット(+100%)、translateY で静止ページ', () => {
    const { container } = renderTrack({
      writingMode: 'vertical',
      center: { blocks: blocksA, page: 1 },
      prev: { blocks: blocksA, page: 0 },
      next: { blocks: blocksB, page: 0 }
    });
    expect(flowOf(slot(container, 'center'))!.style.transform).toBe('translateY(-640px)');
    // RTL: next は左スロット
    expect(slot(container, 'next')!.style.transform).toBe('translateX(-100%)');
    // RTL: prev は右スロット
    expect(slot(container, 'prev')!.style.transform).toBe('translateX(100%)');
  });

  // ドラッグ量の transform は useDocumentSwipe が trackInnerRef 経由で直接書く。
  // style prop に transform / transition を持たせない（再レンダーが直接書いた値を消さない構成）
  it('trackInnerRef は data-track-inner 要素で呼ばれ、style に transform / transition を持たない', () => {
    const trackInnerRef = vi.fn();
    const { container } = renderTrack({ trackInnerRef });
    const inner = container.querySelector<HTMLElement>('[data-track-inner]')!;
    expect(trackInnerRef).toHaveBeenCalledWith(inner);
    expect(inner.style.transform).toBe('');
    expect(inner.style.transition).toBe('');
  });

  it('再レンダー（ページ切替）しても直接書かれた transform を消さない', () => {
    const { container, rerender, props } = renderTrack();
    const inner = container.querySelector<HTMLElement>('[data-track-inner]')!;
    inner.style.transform = 'translateX(-30px)';
    rerender(<DocumentPageTrack {...props} center={{ blocks: blocksA, page: 3 }} />);
    expect(inner.style.transform).toBe('translateX(-30px)');
  });

  it('prev=null / next=null では該当スロットを描かない（文書端のラバーバンド）', () => {
    const end = renderTrack({ next: null });
    expect(slot(end.container, 'next')).toBeNull();
    expect(slot(end.container, 'center')).not.toBeNull();

    const start = renderTrack({ prev: null });
    expect(slot(start.container, 'prev')).toBeNull();
  });

  // 複製スロットが offset を持つと resolveDomAnchor の二分探索が壊れるため、center だけが offset を持つ
  it('data-doc-offset は center スロットにのみ存在する（prev/next は非インタラクティブ）', () => {
    const { container } = renderTrack();
    expect(container.querySelectorAll('[data-doc-offset]').length).toBe(blocksA.length);
    expect(slot(container, 'center')!.querySelectorAll('[data-doc-offset]').length).toBe(
      blocksA.length
    );
    expect(slot(container, 'next')!.querySelectorAll('[data-doc-offset]').length).toBe(0);
    expect(slot(container, 'prev')!.querySelectorAll('[data-doc-offset]').length).toBe(0);
  });

  it('flowRef は center スロットの multicol 要素で呼ばれる（計測用）', () => {
    const flowRef = vi.fn();
    const { container } = renderTrack({ flowRef });
    expect(flowRef).toHaveBeenCalledWith(flowOf(slot(container, 'center')));
  });

  // 見開き: 1スロット = DocumentFlow 2枚（viewport は既にフロー1枚分＝半幅が渡ってくる）
  describe('見開き（spread）', () => {
    const spreadProps = {
      spread: { gutter: 48, divider: true },
      center: { blocks: blocksA, page: 2, second: { blocks: blocksA, page: 3 } },
      prev: { blocks: blocksA, page: 0, second: { blocks: blocksA, page: 1 } },
      next: { blocks: blocksB, page: 0, second: { blocks: blocksB, page: 1 } }
    };

    it('各スロットが2枚のフローを持ち、2ページ目は次のページを描く', () => {
      const { container } = renderTrack(spreadProps);
      const center = slot(container, 'center')!;
      const flows = center.querySelectorAll<HTMLElement>('[data-document-flow]');
      expect(flows).toHaveLength(2);
      // page2 → translateX(-2*(400+40)) / page3 → translateX(-3*440)
      expect(flows[0].style.transform).toBe('translateX(-880px)');
      expect(flows[1].style.transform).toBe('translateX(-1320px)');
    });

    it('見開きの左右ページはどちらも offset 空間に参加する（両ページでハイライト・選択が要る）', () => {
      const { container } = renderTrack(spreadProps);
      const center = slot(container, 'center')!;
      expect(center.querySelectorAll('[data-doc-offset]').length).toBe(blocksA.length * 2);
      // prev/next は装飾用の複製なので従来どおり offset を出さない
      expect(slot(container, 'next')!.querySelectorAll('[data-doc-offset]').length).toBe(0);
      expect(slot(container, 'prev')!.querySelectorAll('[data-doc-offset]').length).toBe(0);
    });

    it('計測は見開きの1ページ目のフローで行う', () => {
      const flowRef = vi.fn();
      const { container } = renderTrack({ ...spreadProps, flowRef });
      const flows = slot(container, 'center')!.querySelectorAll<HTMLElement>(
        '[data-document-flow]'
      );
      expect(flowRef).toHaveBeenCalledWith(flows[0]);
      expect(flowRef).not.toHaveBeenCalledWith(flows[1]);
    });

    it('文書末尾（2ページ目なし）でも見開きとして描く', () => {
      const { container } = renderTrack({
        ...spreadProps,
        center: { blocks: blocksA, page: 2, second: null },
        next: null
      });
      const center = slot(container, 'center')!;
      expect(center.querySelectorAll('[data-document-flow]')).toHaveLength(1);
      expect(center.querySelector('[data-spread-blank]')).not.toBeNull();
    });

    it('spread を渡さなければ従来どおり1スロット1フロー', () => {
      const { container } = renderTrack();
      expect(slot(container, 'center')!.querySelectorAll('[data-document-flow]')).toHaveLength(1);
      expect(container.querySelector('[data-document-spread]')).toBeNull();
    });
  });

  // 全スロットに転送する: スライド中は隣ページのフルページ見出しも同じ高さで描かれる必要がある
  it('pageBlockSize を各スロットの本文へ転送する', () => {
    const heading: DocBlock[] = [
      {
        type: 'heading',
        level: 1,
        offset: 0,
        text: '第一章',
        rubies: [],
        decorations: [],
        fullPage: true
      }
    ];
    const { container } = renderTrack({
      center: { blocks: heading, page: 0 },
      prev: { blocks: heading, page: 0 },
      next: { blocks: heading, page: 0 },
      pageBlockSize: 600
    });
    const headings = container.querySelectorAll<HTMLElement>('h2');
    expect(headings).toHaveLength(3);
    for (const el of headings) expect(el.style.blockSize).toBe('600px');
  });
});
