import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ScoreStarsInput } from './ScoreStarsInput';

describe('ScoreStarsInput', () => {
  it('score=null のとき「未評価」ボタンがアクティブ状態になる', () => {
    render(<ScoreStarsInput score={null} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: '未評価' })).toHaveClass('bg-primary-soft');
  });

  it('score 値があるとき「未評価」ボタンが非アクティブになる', () => {
    render(<ScoreStarsInput score={3} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: '未評価' })).not.toHaveClass('bg-primary-soft');
  });

  it('「未評価」ボタンクリックで onChange(null) が呼ばれる', () => {
    const onChange = vi.fn();
    render(<ScoreStarsInput score={3} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '未評価' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('score=null のとき星コンテナに取り消し線オーバーレイが表示される', () => {
    const { container } = render(<ScoreStarsInput score={null} onChange={vi.fn()} />);
    // 取り消し線は絶対配置の div（bg-muted-foreground クラス）
    const line = container.querySelector('.bg-muted-foreground');
    expect(line).toBeInTheDocument();
  });

  it('score 値があるとき取り消し線オーバーレイが表示されない', () => {
    const { container } = render(<ScoreStarsInput score={3} onChange={vi.fn()} />);
    const line = container.querySelector('.bg-muted-foreground');
    expect(line).not.toBeInTheDocument();
  });
});
