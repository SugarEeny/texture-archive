import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerFileChip } from './ViewerFileChip';

describe('ViewerFileChip', () => {
  it('「ギャラリー」テキストを表示する', () => {
    render(<ViewerFileChip onClick={vi.fn()} />);
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('クリックで onClick を呼ぶ', () => {
    const onClick = vi.fn();
    render(<ViewerFileChip onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // ギャラリーだけ「>」が付いていて差分チップと形が揃わなかった。アイコン 1 つ + 文字の同じ形にする
  it('アイコン 1 つと文字だけで矢印を持たない', () => {
    render(<ViewerFileChip onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'ギャラリー' });
    expect(button.querySelectorAll('svg')).toHaveLength(1);
    expect(button.querySelector('svg')).toHaveClass('size-5');
  });

  // 右隣の FloatingMenuButton（ghost Button 36px 角）と寸法を揃える。狭い幅では文字を畳んで正方形に戻す
  it('右隣のボタンと同じ 36px 高の ghost Button に文字ぶんの幅と余白を足す', () => {
    render(<ViewerFileChip onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'ギャラリー' });
    expect(button).toHaveClass('h-9', 'w-auto', 'px-3', '@max-md:px-2', 'whitespace-nowrap');
    expect(button.className).toContain('hover:bg-accent');
    expect(screen.getByText('ギャラリー')).toHaveClass('@max-md:hidden');
  });

  it('title prop がボタンに設定される', () => {
    render(<ViewerFileChip onClick={vi.fn()} title='ギャラリーを開く' />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
  });
});
