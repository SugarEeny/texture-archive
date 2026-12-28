import { describe, expect, it } from 'vitest';
import { globalOffsetOf, resolveDomAnchor, resolveDomPoint } from './domOffsets';

/**
 * 正準形: block0='あい漢う'(offset 0, ルビ「漢《かん》」) / 区切り=4 / block1='かきく'(offset 5)
 * ルビの読み（rt）はオフセット空間に含まれない。
 */
function buildContainer(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML =
    '<div data-doc-offset="0">あい<ruby>漢<rt>かん</rt></ruby>う</div>' +
    '<div data-doc-offset="5">かきく</div>';
  return el;
}

function textNodeOf(el: HTMLElement, selector: string, nth = 0): Text {
  const target = selector ? el.querySelector(selector)! : el;
  const texts: Text[] = [];
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  return texts[nth];
}

describe('resolveDomPoint', () => {
  it('ブロック内のオフセットを (テキストノード, ローカル位置) に解決する', () => {
    const c = buildContainer();
    expect(resolveDomPoint(c, 0)).toMatchObject({ offset: 0 });
    expect(resolveDomPoint(c, 0)!.node.textContent).toBe('あい');
    expect(resolveDomPoint(c, 6)!.node.textContent).toBe('かきく');
    expect(resolveDomPoint(c, 6)!.offset).toBe(1);
  });

  it('ルビの読み（rt）をスキップして基底文字に解決する', () => {
    const c = buildContainer();
    const point = resolveDomPoint(c, 2)!;
    expect(point.node.textContent).toBe('漢');
    expect(point.offset).toBe(0);
    // ルビ直後の文字
    expect(resolveDomPoint(c, 3)!.node.textContent).toBe('う');
  });

  it('ブロック区切り位置は直前ブロックの末尾にクランプする', () => {
    const c = buildContainer();
    const point = resolveDomPoint(c, 4)!;
    expect(point.node.textContent).toBe('う');
    expect(point.offset).toBe(1);
  });

  it('ブロック要素が無ければ null', () => {
    expect(resolveDomPoint(document.createElement('div'), 0)).toBeNull();
  });
});

/**
 * テキストノードを持たないブロックを含むコンテナ（青空文庫 txt の空行を模す）。
 * 正準形: 'あいう'(0) / 空行段落(4) / 改ページ(5) / 挿絵(6, U+FFFC 1文字) / 'かき'(8)
 */
function buildContainerWithEmptyBlocks(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML =
    '<p data-doc-offset="0">あいう</p>' +
    '<p data-doc-offset="4"></p>' +
    '<div data-doc-offset="5"></div>' +
    '<div data-doc-offset="6"><img alt="挿絵" /></div>' +
    '<p data-doc-offset="8">かき</p>';
  return el;
}

describe('resolveDomAnchor', () => {
  it('テキストを持つブロックはテキストノードのアンカーを返す', () => {
    const c = buildContainerWithEmptyBlocks();
    expect(resolveDomAnchor(c, 1)).toMatchObject({ kind: 'text', offset: 1 });
    expect(resolveDomAnchor(c, 9)).toMatchObject({ kind: 'text', offset: 1 });
  });

  it('テキストノードを持たないブロック（空行 / 改ページ / 挿絵）は要素アンカーを返す', () => {
    const c = buildContainerWithEmptyBlocks();
    for (const [offset, expected] of [
      [4, 'P'],
      [5, 'DIV'],
      [6, 'DIV'],
      // 挿絵ブロックの区切り位置（U+FFFC の直後）も同じ要素に解決する
      [7, 'DIV']
    ] as const) {
      const anchor = resolveDomAnchor(c, offset);
      expect(anchor).toMatchObject({ kind: 'element' });
      expect((anchor as { el: HTMLElement }).el.tagName).toBe(expected);
      expect((anchor as { el: HTMLElement }).el.dataset.docOffset).toBe(
        offset === 7 ? '6' : String(offset)
      );
    }
  });

  it('ブロック要素が無ければ null', () => {
    expect(resolveDomAnchor(document.createElement('div'), 0)).toBeNull();
  });
});

describe('globalOffsetOf', () => {
  it('テキストノード内位置をグローバルオフセットへ逆変換する', () => {
    const c = buildContainer();
    expect(globalOffsetOf(c, textNodeOf(c, '[data-doc-offset="0"]', 0), 1)).toBe(1);
    expect(globalOffsetOf(c, textNodeOf(c, '[data-doc-offset="5"]', 0), 2)).toBe(7);
  });

  it('ルビ基底の位置は rt を除外して数える', () => {
    const c = buildContainer();
    // block0 のテキストノード: 'あい' / '漢' / 'かん'(rt) / 'う'
    expect(globalOffsetOf(c, textNodeOf(c, '[data-doc-offset="0"]', 1), 0)).toBe(2);
    expect(globalOffsetOf(c, textNodeOf(c, '[data-doc-offset="0"]', 3), 0)).toBe(3);
  });

  it('rt 内のノードは null（オフセット空間に存在しない）', () => {
    const c = buildContainer();
    expect(globalOffsetOf(c, textNodeOf(c, 'rt', 0), 1)).toBeNull();
  });

  it('resolveDomPoint との往復が一致する', () => {
    const c = buildContainer();
    for (const offset of [0, 1, 2, 3, 5, 6, 7]) {
      const point = resolveDomPoint(c, offset)!;
      expect(globalOffsetOf(c, point.node, point.offset)).toBe(offset);
    }
  });
});
