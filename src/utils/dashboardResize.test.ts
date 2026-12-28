import { describe, it, expect } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../types/dashboard';
import type { DashboardBody, DashboardGroup, DashboardWidget, GridRect } from '../types/dashboard';
import {
  rescaleBodyForCols,
  rescaleGroupForInnerCols,
  clampBodyToRows,
  clampGroupToInnerRows
} from './dashboardResize';

const widget = (id: string, layout: GridRect): DashboardWidget => ({
  id,
  type: 'text',
  layout,
  style: DEFAULT_BOX_STYLE,
  text: '',
  size: 'md',
  align: 'left',
  weight: 'normal'
});

const group = (id: string, layout: GridRect, widgets: DashboardWidget[] = []): DashboardGroup => ({
  id,
  layout,
  innerCols: 12,
  innerRows: 6,
  style: DEFAULT_BOX_STYLE,
  widgets
});

const body = (groups: DashboardGroup[]): DashboardBody => ({ groups });

describe('rescaleBodyForCols', () => {
  // 何もしないと「列数を上げただけで全部が小さくなる」
  it('列数を倍にすると x と w も倍になり見た目の大きさが保たれる', () => {
    const next = rescaleBodyForCols(body([group('g1', { x: 6, y: 0, w: 12, h: 4 })]), 24, 48);
    expect(next.groups[0].layout).toEqual({ x: 12, y: 0, w: 24, h: 4 });
  });

  it('列数を半分にすると x と w も半分になる', () => {
    const next = rescaleBodyForCols(body([group('g1', { x: 12, y: 2, w: 12, h: 4 })]), 24, 12);
    expect(next.groups[0].layout).toEqual({ x: 6, y: 2, w: 6, h: 4 });
  });

  it('高さ（y / h）は行の意味が変わらないので触らない', () => {
    const next = rescaleBodyForCols(body([group('g1', { x: 0, y: 7, w: 4, h: 9 })]), 12, 48);
    expect(next.groups[0].layout.y).toBe(7);
    expect(next.groups[0].layout.h).toBe(9);
  });

  it('丸めで幅が 0 になっても 1 は残す（掴めなくなるため）', () => {
    const next = rescaleBodyForCols(body([group('g1', { x: 0, y: 0, w: 1, h: 2 })]), 48, 12);
    expect(next.groups[0].layout.w).toBe(1);
  });

  it('丸めで右端をはみ出したら x を戻して収める', () => {
    const next = rescaleBodyForCols(body([group('g1', { x: 22, y: 0, w: 2, h: 2 })]), 24, 12);
    const { x, w } = next.groups[0].layout;
    expect(x + w).toBeLessThanOrEqual(12);
  });

  it('列数が同じなら同じ参照を返す（無駄な保存を起こさない）', () => {
    const input = body([group('g1', { x: 0, y: 0, w: 4, h: 2 })]);
    expect(rescaleBodyForCols(input, 24, 24)).toBe(input);
  });

  it('入力を破壊しない', () => {
    const input = body([group('g1', { x: 6, y: 0, w: 12, h: 4 })]);
    rescaleBodyForCols(input, 24, 48);
    expect(input.groups[0].layout).toEqual({ x: 6, y: 0, w: 12, h: 4 });
  });
});

describe('rescaleGroupForInnerCols', () => {
  it('グループ内のウィジェットの横位置と幅を掛け直す', () => {
    const g = group('g1', { x: 0, y: 0, w: 24, h: 6 }, [widget('w1', { x: 3, y: 1, w: 6, h: 3 })]);
    const next = rescaleGroupForInnerCols(g, 12, 24);
    expect(next.widgets[0].layout).toEqual({ x: 6, y: 1, w: 12, h: 3 });
  });

  it('入力を破壊しない', () => {
    const g = group('g1', { x: 0, y: 0, w: 24, h: 6 }, [widget('w1', { x: 3, y: 1, w: 6, h: 3 })]);
    rescaleGroupForInnerCols(g, 12, 24);
    expect(g.widgets[0].layout).toEqual({ x: 3, y: 1, w: 6, h: 3 });
  });
});

describe('clampBodyToRows', () => {
  // 1画面フィットで行数を減らすと、下にあったものが画面外へ出て触れなくなる
  it('行数からはみ出したものを中へ移す', () => {
    const next = clampBodyToRows(
      body([group('g1', { x: 0, y: 0, w: 12, h: 2 }), group('g2', { x: 0, y: 8, w: 12, h: 2 })]),
      24,
      6
    );
    for (const g of next.groups) {
      expect(g.layout.y + g.layout.h).toBeLessThanOrEqual(6);
    }
  });

  it('高さが上限を超えるものは上限まで縮める', () => {
    const next = clampBodyToRows(body([group('g1', { x: 0, y: 0, w: 12, h: 20 })]), 24, 6);
    expect(next.groups[0].layout).toMatchObject({ y: 0, h: 6 });
  });

  it('収まっているものは動かさない（不要な移動は驚きになる）', () => {
    const input = body([group('g1', { x: 4, y: 1, w: 8, h: 3 })]);
    const next = clampBodyToRows(input, 24, 10);
    expect(next.groups[0].layout).toEqual({ x: 4, y: 1, w: 8, h: 3 });
  });

  it('移した先で既存と重ならない', () => {
    const next = clampBodyToRows(
      body([group('g1', { x: 0, y: 0, w: 24, h: 3 }), group('g2', { x: 0, y: 10, w: 24, h: 3 })]),
      24,
      6
    );
    const [a, b] = next.groups.map((g) => g.layout);
    expect(a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });

  it('入力を破壊しない', () => {
    const input = body([group('g1', { x: 0, y: 9, w: 12, h: 2 })]);
    clampBodyToRows(input, 24, 6);
    expect(input.groups[0].layout.y).toBe(9);
  });
});

describe('clampGroupToInnerRows', () => {
  it('innerRows を超えるウィジェットを中へ収める', () => {
    const g = {
      ...group('g1', { x: 0, y: 0, w: 24, h: 6 }, [widget('w1', { x: 0, y: 9, w: 6, h: 2 })]),
      innerRows: 4
    };
    const next = clampGroupToInnerRows(g);
    expect(next.widgets[0].layout.y + next.widgets[0].layout.h).toBeLessThanOrEqual(4);
  });

  it('収まっていれば動かさない', () => {
    const g = group('g1', { x: 0, y: 0, w: 24, h: 6 }, [widget('w1', { x: 2, y: 1, w: 6, h: 2 })]);
    expect(clampGroupToInnerRows(g).widgets[0].layout).toEqual({ x: 2, y: 1, w: 6, h: 2 });
  });
});
