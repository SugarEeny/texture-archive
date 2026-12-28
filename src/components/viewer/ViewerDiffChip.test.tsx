import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerDiffChip } from './ViewerDiffChip';

describe('ViewerDiffChip', () => {
  it('「差分 N / M」を表示する', () => {
    render(<ViewerDiffChip count={12} index={3} active={false} onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: '差分 3 / 12' })).toHaveTextContent('差分 3 / 12');
  });

  // 開くと「差分」だけに縮んで幅が動いていた。文言は開閉で変えず、帯の見出しはこのチップが兼ねる
  it('active でも同じ「差分 N / M」を出す（幅が動かない）', () => {
    render(<ViewerDiffChip count={12} index={3} active onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: '差分 3 / 12' })).toHaveTextContent('差分 3 / 12');
  });

  // SP の浮遊パネルでチップが 2 行に折れて全体が崩れた。狭い幅では「差分」の文字だけ畳み、数字は残す
  it('狭いパネルでは「差分」の文字だけを畳む（数字と名前は残る）', () => {
    render(<ViewerDiffChip count={12} index={3} active={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: '差分 3 / 12' });
    expect(button.className).toContain('whitespace-nowrap');
    expect(screen.getByText('差分', { exact: false }).className).toContain('@max-md:hidden');
  });

  // 右隣の FloatingMenuButton（ghost Button 36px 角・アイコン 20px）と寸法を揃える
  it('ギャラリーチップと同じく右隣のボタンと同じ 36px 高の ghost Button を使う', () => {
    render(<ViewerDiffChip count={12} index={3} active={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button');
    expect(button).toHaveClass('h-9', 'w-auto', 'px-3', '@max-md:px-2');
    expect(button.querySelector('svg')).toHaveClass('size-5');
  });

  // 面は右隣のブックマークボタン（shadcn ghost）のホバーと同じ bg-accent。選択色 bg-primary-soft は使わない
  it('active では aria-pressed=true と右隣のボタンのホバーと同じ面 bg-accent が付く', () => {
    render(<ViewerDiffChip count={12} index={3} active onClick={vi.fn()} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveClass('bg-accent');
    expect(btn).not.toHaveClass('bg-primary-soft');
  });

  it('非 active では aria-pressed=false で面が無い', () => {
    render(<ViewerDiffChip count={12} index={3} active={false} onClick={vi.fn()} />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).not.toHaveClass('bg-accent');
  });

  it('クリックで onClick が呼ばれる', () => {
    const onClick = vi.fn();
    render(<ViewerDiffChip count={12} index={3} active={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
