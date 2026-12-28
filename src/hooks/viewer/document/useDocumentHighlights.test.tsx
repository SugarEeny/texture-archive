import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDocumentHighlights } from './useDocumentHighlights';

class FakeHighlight {
  ranges: Range[];
  constructor(...ranges: Range[]) {
    this.ranges = ranges;
  }
}

/** CSS Custom Highlight API のスタブ。登録された Highlight を覗けるようにする */
function stubHighlightApi() {
  const registry = new Map<string, FakeHighlight>();
  vi.stubGlobal('Highlight', FakeHighlight);
  vi.stubGlobal('CSS', {
    highlights: {
      set: (k: string, v: FakeHighlight) => registry.set(k, v),
      delete: (k: string) => registry.delete(k),
      clear: () => registry.clear()
    }
  });
  return registry;
}

function mount(html: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

/** 連続スクロール: multicol フローを持たず、コンテナ直下に本文がある */
const buildContainer = () => mount('<div data-doc-offset="0">あいうえお</div>');

/** 見開き（同一チャンク）: 同じ内容のフローが2枚 = data-doc-offset が重複する */
const buildSpreadContainer = () =>
  mount(
    '<div data-document-flow><div data-doc-offset="0">あいうえお</div></div>' +
      '<div data-document-flow><div data-doc-offset="0">あいうえお</div></div>'
  );

// オーケストレータ側は useMemo で参照を安定させている。テストでも安定参照にしないと
// 「毎レンダー新しい配列 → effect が毎回再実行」で再登録の検証にならない
const BOOKMARKS = [{ start: 0, end: 3 }];
const ACTIVE_HIT = { start: 1, end: 4 };

function renderHighlights(container: HTMLElement | null, epoch = 'e0') {
  return renderHook(
    ({ el, ep }: { el: HTMLElement | null; ep: string }) =>
      useDocumentHighlights(el, BOOKMARKS, ACTIVE_HIT, ep),
    { initialProps: { el: container, ep: epoch } }
  );
}

const bookmarkRanges = (registry: Map<string, FakeHighlight>) =>
  registry.get('doc-bookmark')?.ranges ?? [];

describe('useDocumentHighlights', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('CSS Custom Highlight API 非対応環境では何もせず落ちない', () => {
    vi.stubGlobal('CSS', {});
    const container = buildContainer();
    expect(() => renderHighlights(container)).not.toThrow();
  });

  it('対応環境では bookmark ハイライトを登録する', () => {
    const registry = stubHighlightApi();
    renderHighlights(buildContainer());
    expect(registry.has('doc-bookmark')).toBe(true);
    expect(registry.has('doc-search-active')).toBe(true);
  });

  // 回帰: 本文コンテナは model のロード完了後にマウントされる。RefObject を effect の依存に
  // すると参照が不変なので初回 null のまま二度と再実行されず、ハイライトが一度も登録されない
  // （docs/lessons.md「後からマウントされる要素を購読するフックは RefObject を依存にできない」）
  it('コンテナが後からマウントされてもハイライトを登録する', () => {
    const registry = stubHighlightApi();
    const { rerender } = renderHighlights(null);
    expect(registry.has('doc-bookmark')).toBe(false);

    rerender({ el: buildContainer(), ep: 'e0' });
    expect(registry.has('doc-bookmark')).toBe(true);
  });

  // 回帰: Range は live なので、境界ノードが DOM から外れると親へ潰れて空になる（＝何も描かれない）。
  // 見開きの2ページ目のフローは実測完了後に初めてマウントされるため、登録済みの Range が必ずこうなる
  it('コンテナが同じでも本文が作り直されたら epoch の変化で登録し直す', () => {
    const flow = '<div data-document-flow><div data-doc-offset="0">あいうえお</div></div>';
    const registry = stubHighlightApi();
    const container = mount(flow);
    const { rerender } = renderHighlights(container, 'e0');
    const before = bookmarkRanges(registry)[0];
    expect(before.toString()).toBe('あいう');

    // 本文のフローが作り直されると、登録済み Range は潰れて空になる
    container.innerHTML = flow;
    expect(before.toString()).toBe('');

    rerender({ el: container, ep: 'e1' });
    expect(bookmarkRanges(registry)[0].toString()).toBe('あいう');
  });

  // 連続スクロールは multicol フローを持たない（DocumentScrollFlow）。
  // フロー単位にスコープする実装がここでハイライトを落とさないこと
  it('フロー要素が無ければコンテナ全体を1つのスコープとして扱う', () => {
    const registry = stubHighlightApi();
    renderHighlights(buildContainer());
    expect(registry.get('doc-bookmark')!.ranges).toHaveLength(1);
  });

  // 見開きは同じチャンクを2枚のフローに描くため data-doc-offset が重複する。
  // コンテナ全体を offset 昇順前提で二分探索すると片方のフローしか当たらず、
  // 左右どちらか一方のページでハイライトが消える
  it('見開き（フロー2枚）では左右ページそれぞれに Range を張る', () => {
    const registry = stubHighlightApi();
    const container = buildSpreadContainer();
    renderHighlights(container);

    const ranges = registry.get('doc-bookmark')!.ranges;
    expect(ranges).toHaveLength(2);

    const flows = container.querySelectorAll<HTMLElement>('[data-document-flow]');
    expect(flows[0].contains(ranges[0].startContainer)).toBe(true);
    expect(flows[1].contains(ranges[1].startContainer)).toBe(true);
  });
});
