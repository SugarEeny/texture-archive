import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useLandingCorrection } from './useLandingCorrection';
import type { PageGroup } from './pageGrouping';

// 表紙 1 枚（ヒント未着の暫定）: [1] [2,3] [4,5] [6,7]
const COVER1: PageGroup[] = [
  { kind: 'single', page: 1 },
  { kind: 'pair', right: 2, left: 3 },
  { kind: 'pair', right: 4, left: 5 },
  { kind: 'pair', right: 6, left: 7 }
];
// 表紙 2 枚（ヒント確定）: [1] [2] [3,4] [5,6] [7]
const COVER2: PageGroup[] = [
  { kind: 'single', page: 1 },
  { kind: 'single', page: 2 },
  { kind: 'pair', right: 3, left: 4 },
  { kind: 'pair', right: 5, left: 6 },
  { kind: 'single', page: 7 }
];

interface Props {
  contentId?: number;
  groups: PageGroup[];
  ready: boolean;
  initialPage?: number;
  pageNumber: number;
}

function setup(initial: Props) {
  const goto = vi.fn();
  const hook = renderHook(
    (p: Props) =>
      useLandingCorrection({
        contentId: p.contentId ?? 1,
        groups: p.groups,
        ready: p.ready,
        initialPage: p.initialPage ?? 1,
        pageNumber: p.pageNumber,
        goto
      }),
    { initialProps: initial }
  );
  return { ...hook, goto };
}

describe('useLandingCorrection', () => {
  // 従来は暫定の組み方で 2 へ寄せた後、確定後も「今のページ」基準で 2 に留まっていた
  it('表紙 2 枚の作品を ?page=3 で開くと、暫定では 2 へ寄るが確定で 3 に着地する', () => {
    const { rerender, goto } = setup({
      groups: COVER1,
      ready: false,
      initialPage: 3,
      pageNumber: 3
    });
    expect(goto).toHaveBeenLastCalledWith(2);

    rerender({ groups: COVER2, ready: true, initialPage: 3, pageNumber: 2 });
    expect(goto).toHaveBeenLastCalledWith(3);
    expect(goto).toHaveBeenCalledTimes(2);
  });

  it('暫定の組み方で既に先頭に居るなら動かさず、確定で意図の先頭へ着地する', () => {
    const { rerender, goto } = setup({
      groups: COVER1,
      ready: false,
      initialPage: 3,
      pageNumber: 2
    });
    expect(goto).not.toHaveBeenCalled();

    rerender({ groups: COVER2, ready: true, initialPage: 3, pageNumber: 2 });
    expect(goto).toHaveBeenCalledWith(3);
  });

  it('確定後は現在ページを基準に補正する（一括適用でグループが組み直された時）', () => {
    const { rerender, goto } = setup({
      groups: COVER2,
      ready: true,
      initialPage: 3,
      pageNumber: 3
    });
    expect(goto).not.toHaveBeenCalled();

    // 2 ページ目の表紙が消えて表紙 1 枚の組み方へ。3 は [2,3] の先頭ではないので 2 へ
    rerender({ groups: COVER1, ready: true, initialPage: 3, pageNumber: 3 });
    expect(goto).toHaveBeenCalledWith(2);
  });

  it('groups と ready が変わらなければ pageNumber が変わっても何もしない', () => {
    const { rerender, goto } = setup({
      groups: COVER2,
      ready: true,
      initialPage: 1,
      pageNumber: 1
    });
    rerender({ groups: COVER2, ready: true, initialPage: 1, pageNumber: 4 });
    expect(goto).not.toHaveBeenCalled();
  });

  // ビューアは切替で画面を作り直さないため、新しい作品のヒントが揃うまでの暫定の組み方で
  // 現在ページが流されないよう、切替時点の現在ページを意図として持ち直す
  it('作品が切り替わったら意図を切替時点の現在ページで持ち直し、確定でそこへ着地する', () => {
    // 5 ページ目で開いて読んでいる（意図 = 現在ページ = 5）
    const { rerender, goto } = setup({
      contentId: 1,
      groups: COVER2,
      ready: true,
      initialPage: 5,
      pageNumber: 5
    });
    expect(goto).not.toHaveBeenCalled();

    // 切替直後は暫定の組み方: 5 は [4,5] の中なので先頭 4 へ
    rerender({ contentId: 2, groups: COVER1, ready: false, initialPage: 5, pageNumber: 5 });
    expect(goto).toHaveBeenLastCalledWith(4);

    // 確定: 意図 5 の先頭は 5（現在ページ 4 基準なら [3,4] の 3 に流されていた）
    rerender({ contentId: 2, groups: COVER2, ready: true, initialPage: 5, pageNumber: 4 });
    expect(goto).toHaveBeenLastCalledWith(5);
  });

  it('意図のページが範囲外でも例外を投げない', () => {
    expect(() =>
      setup({ groups: COVER2, ready: true, initialPage: 99, pageNumber: 1 })
    ).not.toThrow();
  });
});
