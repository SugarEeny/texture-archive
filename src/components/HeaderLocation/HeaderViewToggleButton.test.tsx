import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HeaderViewToggleButton } from './HeaderViewToggleButton';

describe('HeaderViewToggleButton', () => {
  it('次に出す表示が無ければ何も描画しない', () => {
    const { container } = render(<HeaderViewToggleButton next={null} onToggle={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  // アイコンと名前は「押すと出るもの」。今出ているものを示すと、押した結果が読めない
  it.each([
    ['search', '検索を表示'],
    ['location', '現在地を表示'],
    ['mini', 'ミニプレイヤーを表示']
  ] as const)('next=%s なら「%s」のボタンを 1 つ出す', (next, label) => {
    render(<HeaderViewToggleButton next={next} onToggle={vi.fn()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('押すと onToggle を呼ぶ', async () => {
    const onToggle = vi.fn();
    render(<HeaderViewToggleButton next='mini' onToggle={onToggle} />);
    await userEvent.click(screen.getByRole('button', { name: 'ミニプレイヤーを表示' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('dotted のときだけ点と「（検索語あり）」が付く', () => {
    const { rerender } = render(<HeaderViewToggleButton next='mini' onToggle={vi.fn()} dotted />);
    const btn = screen.getByRole('button', { name: 'ミニプレイヤーを表示（検索語あり）' });
    expect(btn.querySelector('[data-testid="entry-dot"]')).not.toBeNull();

    rerender(<HeaderViewToggleButton next='mini' onToggle={vi.fn()} />);
    const plain = screen.getByRole('button', { name: 'ミニプレイヤーを表示' });
    expect(plain.querySelector('[data-testid="entry-dot"]')).toBeNull();
  });
});
