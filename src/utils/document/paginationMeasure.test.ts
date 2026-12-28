import { describe, expect, it } from 'vitest';
import {
  firstOffsetOfPage,
  isPageGridAligned,
  pageCountFromScrollExtent,
  pageIndexFromPosition,
  resolveReservedPage
} from './paginationMeasure';

describe('isPageGridAligned', () => {
  it('scroll 全長がページ格子に整合していれば true', () => {
    const geo = { extent: 100, gap: 20 };
    expect(isPageGridAligned(340, geo)).toBe(true);
    expect(isPageGridAligned(341.5, geo)).toBe(true); // 2px 未満の誤差は許容
  });

  it('格子から外れていれば false（ブラウザの multicol 破綻検出）', () => {
    expect(isPageGridAligned(370, { extent: 100, gap: 20 })).toBe(false);
  });
});

describe('pageCountFromScrollExtent', () => {
  it('scroll 全長からページ数を求める（gap 込みの格子）', () => {
    // extent=100, gap=20 → 3ページ分の全長 = 100*3 + 20*2 = 340
    expect(pageCountFromScrollExtent(340, { extent: 100, gap: 20 })).toBe(3);
    expect(pageCountFromScrollExtent(100, { extent: 100, gap: 20 })).toBe(1);
  });

  it('サブピクセル誤差があっても丸めで安定する', () => {
    expect(pageCountFromScrollExtent(340.4, { extent: 100, gap: 20 })).toBe(3);
    expect(pageCountFromScrollExtent(339.6, { extent: 100, gap: 20 })).toBe(3);
  });

  it('最低 1 ページ', () => {
    expect(pageCountFromScrollExtent(0, { extent: 100, gap: 20 })).toBe(1);
  });
});

describe('pageIndexFromPosition', () => {
  it('コンテナ内座標をページ index に変換する', () => {
    const geo = { extent: 100, gap: 20 };
    expect(pageIndexFromPosition(0, geo)).toBe(0);
    expect(pageIndexFromPosition(99, geo)).toBe(0);
    expect(pageIndexFromPosition(120, geo)).toBe(1);
    expect(pageIndexFromPosition(250, geo)).toBe(2);
  });

  it('負の座標（誤差）は 0 ページ', () => {
    expect(pageIndexFromPosition(-0.3, { extent: 100, gap: 20 })).toBe(0);
  });
});

describe('firstOffsetOfPage', () => {
  // probe: オフセット→ローカルページ（単調非減少）
  const range = { startOffset: 100, endOffset: 200 };
  const uniformProbe = (offset: number) => Math.floor((offset - 100) / 25);

  it('各ページの先頭オフセットを二分探索で求める', () => {
    expect(firstOffsetOfPage(0, range, uniformProbe)).toBe(100);
    expect(firstOffsetOfPage(1, range, uniformProbe)).toBe(125);
    expect(firstOffsetOfPage(3, range, uniformProbe)).toBe(175);
  });

  it('不均一なページ幅（詰まったページ）でも正しい', () => {
    // 100..109 → page0, 110..189 → page1, 190..199 → page2
    const probe = (offset: number) => (offset < 110 ? 0 : offset < 190 ? 1 : 2);
    expect(firstOffsetOfPage(1, range, probe)).toBe(110);
    expect(firstOffsetOfPage(2, range, probe)).toBe(190);
  });

  it('範囲を超えるページは null', () => {
    expect(firstOffsetOfPage(4, range, uniformProbe)).toBeNull();
  });
});

describe('resolveReservedPage', () => {
  it('通常のページ番号は最終ページでクランプする', () => {
    expect(resolveReservedPage(0, 5)).toBe(0);
    expect(resolveReservedPage(3, 5)).toBe(3);
    expect(resolveReservedPage(9, 5)).toBe(4);
  });

  it('負の予約値は末尾から数えたページを指す', () => {
    expect(resolveReservedPage(-1, 5)).toBe(4); // 単ページの prev（localPage 0 - step 1）
    expect(resolveReservedPage(-2, 5)).toBe(3); // 見開きの prev（localPage 0 - step 2）
  });

  it('予約値がページ数を超えても 0 未満にならない', () => {
    expect(resolveReservedPage(-2, 1)).toBe(0);
  });
});
