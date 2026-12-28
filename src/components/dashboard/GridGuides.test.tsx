import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GridGuides } from './GridGuides';

/** 基本形。4列 × 3行。行数は呼び出し側が解決済みの値を渡す */
const BASE = { width: 480, cols: 4, rowHeight: 40, rows: 3, margin: 8, containerPadding: 0 };

function lineXs(container: HTMLElement): number[] {
  return [...container.querySelectorAll('line[data-orientation="vertical"]')].map((el) =>
    Number(el.getAttribute('x1'))
  );
}

function lineYs(container: HTMLElement): number[] {
  return [...container.querySelectorAll('line[data-orientation="horizontal"]')].map((el) =>
    Number(el.getAttribute('y1'))
  );
}

describe('GridGuides 線の本数', () => {
  it('縦線は列数+1 本・横線は行数+1 本（方眼の罫線であって、セルの塗りではない）', () => {
    const { container } = render(<GridGuides {...BASE} />);
    expect(lineXs(container)).toHaveLength(5); // 4列 → 5本
    expect(lineYs(container)).toHaveLength(4); // 3行 → 4本
  });

  it('セルを塗りつぶす矩形は一切出さない（タイルに見える原因だったもの）', () => {
    const { container } = render(<GridGuides {...BASE} />);
    expect(container.querySelectorAll('rect')).toHaveLength(0);
  });
});

describe('GridGuides 線の位置', () => {
  it('RGL の列位置（calcGridColWidth）と一致する', () => {
    // colWidth = (480 - 0*2 - 8*3) / 4 = 114、列ピッチ = 114 + 8 = 122
    // RGL のアイテム左端: 0 / 122 / 244 / 366。罫線は余白の中央なので内側は -4
    const { container } = render(<GridGuides {...BASE} />);
    expect(lineXs(container)).toEqual([0, 118, 240, 362, 480]);
  });

  it('行ピッチも RGL と一致する', () => {
    // 行ピッチ = 40 + 8 = 48。アイテム上端: 0 / 48 / 96、内側の罫線は -4
    // 最下段は「行数から逆算した箱の下端」= 3*40 + 2*8 = 136
    const { container } = render(<GridGuides {...BASE} />);
    expect(lineYs(container)).toEqual([0, 44, 92, 136]);
  });

  it('コンテナ余白があるとき RGL と同じ丸めをする（列幅が半端でもずれない）', () => {
    // colWidth = (480 - 8*2 - 6*3) / 4 = 111.5、列ピッチ = 117.5
    // RGL のアイテム左端 = round(117.5*i + 8) → 8 / 126 / 243 / 361。内側の罫線は -3
    // 端は罫線を余白側にはみ出させず、置ける領域の縁（8 と 480-8）に合わせる
    const { container } = render(
      <GridGuides {...BASE} margin={6} containerPadding={8} rowHeight={30} rows={2} />
    );
    expect(lineXs(container)).toEqual([8, 123, 240, 358, 472]);
  });
});

describe('GridGuides 行数', () => {
  it('渡された行数ぶん横線を敷く（行数の解決は呼び出し側の責務）', () => {
    const { container } = render(<GridGuides {...BASE} rows={8} />);
    expect(lineYs(container)).toHaveLength(9); // 8行 + 1
  });

  it('行数 0 なら何も描かない', () => {
    const { container } = render(<GridGuides {...BASE} rows={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('幅が未測定なら何も描かない（0 幅の格子は崩れて見えるだけ）', () => {
    const { container } = render(<GridGuides {...BASE} width={0} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('GridGuides 外周', () => {
  it('行数から逆算した高さでアウトラインを描く（fit の「ここまでが1画面」）', () => {
    render(<GridGuides {...BASE} />);
    const outline = screen.getByTestId('grid-guides-outline');
    // 3行 = 3*40 + 2*8 = 136
    expect(outline.style.height).toBe('136px');
    expect(outline.style.width).toBe('480px');
    expect(outline).toHaveClass('border-dashed');
  });

  it('クリックを一切奪わない（背景なのでキャンバス操作を邪魔しない）', () => {
    render(<GridGuides {...BASE} />);
    expect(screen.getByTestId('grid-guides')).toHaveClass('pointer-events-none');
  });
});
