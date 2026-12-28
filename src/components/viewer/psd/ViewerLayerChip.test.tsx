import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLayerChip } from './ViewerLayerChip';

describe('ViewerLayerChip', () => {
  it('「レイヤー」を表示する', () => {
    render(<ViewerLayerChip active={false} onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'レイヤー' })).toBeInTheDocument();
  });

  it('右隣のボタンと同じ 36px 高の ghost Button を使う', () => {
    render(<ViewerLayerChip active={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button');
    expect(button).toHaveClass('h-9', 'w-auto', 'px-3', '@max-md:px-2');
    expect(button.querySelector('svg')).toHaveClass('size-5');
  });

  it('狭いパネルでは「レイヤー」の文字だけを畳む', () => {
    render(<ViewerLayerChip active={false} onClick={vi.fn()} />);
    expect(screen.getByText('レイヤー').className).toContain('@max-md:hidden');
  });

  it('active では aria-pressed=true と bg-accent が付く（bg-primary-soft は使わない）', () => {
    render(<ViewerLayerChip active onClick={vi.fn()} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveClass('bg-accent');
    expect(btn).not.toHaveClass('bg-primary-soft');
  });

  it('非 active では aria-pressed=false で面が無い', () => {
    render(<ViewerLayerChip active={false} onClick={vi.fn()} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).not.toHaveClass('bg-accent');
  });

  it('クリックで onClick が呼ばれる', () => {
    const onClick = vi.fn();
    render(<ViewerLayerChip active={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
