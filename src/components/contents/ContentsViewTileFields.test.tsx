import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ContentsViewTileFields } from './ContentsViewTileFields';
import type { ContentsViewTileSettings } from '../../types/contentsView';

const baseTile: ContentsViewTileSettings = {
  mode: 'columns',
  columns: { sp: 3, tb: 4, pc: 6 },
  width: { basis: 'min', px: 160 },
  gapPx: 8,
  radius: 'md',
  showTitle: true,
  showBadge: true
};

describe('ContentsViewTileFields: 角丸', () => {
  it('なし/小/中/大 の4択を表示し、既定値（中）が選択されている', () => {
    render(<ContentsViewTileFields tile={baseTile} onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'なし' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '小' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '中' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '大' })).toBeInTheDocument();
  });

  it('「大」を選ぶと onChange に radius: "lg" が渡る', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentsViewTileFields tile={baseTile} onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: '大' }));
    expect(onChange).toHaveBeenCalledWith({ radius: 'lg' });
  });
});

describe('ContentsViewTileFields: タイル間の余白', () => {
  it('現在値（8px）を表示する', () => {
    render(<ContentsViewTileFields tile={baseTile} onChange={vi.fn()} />);
    expect(screen.getByText('8px')).toBeInTheDocument();
  });

  it('増やすボタンで onChange に gapPx: 10 が渡る（2px 刻み）', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentsViewTileFields tile={baseTile} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /タイル間の余白を増やす/ }));
    expect(onChange).toHaveBeenCalledWith({ gapPx: 10 });
  });

  it('0px では減らすボタンが disabled、32px では増やすボタンが disabled', () => {
    const { rerender } = render(
      <ContentsViewTileFields tile={{ ...baseTile, gapPx: 0 }} onChange={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: /タイル間の余白を減らす/ })).toBeDisabled();

    rerender(<ContentsViewTileFields tile={{ ...baseTile, gapPx: 32 }} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /タイル間の余白を増やす/ })).toBeDisabled();
  });
});

describe('ContentsViewTileFields: タイトル表示', () => {
  it('showTitle=true でスイッチが ON', () => {
    render(<ContentsViewTileFields tile={baseTile} onChange={vi.fn()} />);
    expect(screen.getByRole('switch', { name: /タイトルを表示/ })).toBeChecked();
  });

  it('スイッチを切り替えると onChange に showTitle: false が渡る', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentsViewTileFields tile={baseTile} onChange={onChange} />);
    await user.click(screen.getByRole('switch', { name: /タイトルを表示/ }));
    expect(onChange).toHaveBeenCalledWith({ showTitle: false });
  });
});

describe('ContentsViewTileFields: バッジ表示', () => {
  it('showBadge=false でスイッチが OFF', () => {
    render(<ContentsViewTileFields tile={{ ...baseTile, showBadge: false }} onChange={vi.fn()} />);
    expect(screen.getByRole('switch', { name: /バッジを表示/ })).not.toBeChecked();
  });

  it('スイッチを切り替えると onChange に showBadge: true が渡る', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ContentsViewTileFields tile={{ ...baseTile, showBadge: false }} onChange={onChange} />);
    await user.click(screen.getByRole('switch', { name: /バッジを表示/ }));
    expect(onChange).toHaveBeenCalledWith({ showBadge: true });
  });
});
