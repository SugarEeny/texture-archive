import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ScoreField } from './ScoreField';

describe('ScoreField', () => {
  it('評価ラベルが表示される', () => {
    render(<ScoreField score={null} onChange={vi.fn()} />);
    expect(screen.getByText('評価')).toBeInTheDocument();
  });

  it('score=null のとき「未評価」ボタンがアクティブ状態になる', () => {
    render(<ScoreField score={null} onChange={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '未評価' });
    expect(btn).toHaveClass('bg-primary-soft');
  });

  it('score に値があるとき「未評価」ボタンが非アクティブになる', () => {
    render(<ScoreField score={3} onChange={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '未評価' });
    expect(btn).not.toHaveClass('bg-primary-soft');
  });

  it('「未評価」ボタンクリックで onChange(null) が呼ばれる', () => {
    const onChange = vi.fn();
    render(<ScoreField score={3} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '未評価' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('isModified=true でラベルがオレンジ色になる', () => {
    render(<ScoreField score={3} onChange={vi.fn()} isModified={true} />);
    const label = screen.getByText('評価');
    expect(label).toHaveClass('text-warning');
  });

  it('onReset が提供されているとき isModified=true でリセットボタンが表示される', () => {
    render(<ScoreField score={3} onChange={vi.fn()} isModified={true} onReset={vi.fn()} />);
    expect(screen.getByRole('button', { name: '評価をリセット' })).toBeInTheDocument();
  });

  it('onReset が未提供のときリセットボタンは表示されない', () => {
    render(<ScoreField score={3} onChange={vi.fn()} isModified={true} />);
    expect(screen.queryByRole('button', { name: '評価をリセット' })).not.toBeInTheDocument();
  });

  it('リセットボタンクリックで onReset が呼ばれる', () => {
    const onReset = vi.fn();
    render(<ScoreField score={3} onChange={vi.fn()} isModified={true} onReset={onReset} />);
    fireEvent.click(screen.getByRole('button', { name: '評価をリセット' }));
    expect(onReset).toHaveBeenCalled();
  });
});
