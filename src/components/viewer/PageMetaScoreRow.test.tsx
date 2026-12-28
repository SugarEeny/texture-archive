import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PageMetaScoreRow } from './PageMetaScoreRow';

describe('PageMetaScoreRow', () => {
  it('「評価」見出しが表示される', () => {
    render(<PageMetaScoreRow score={null} onChange={vi.fn()} />);
    expect(screen.getByText('評価')).toBeInTheDocument();
  });

  it('isModified=false のとき見出しはオレンジ色でない', () => {
    render(<PageMetaScoreRow score={null} onChange={vi.fn()} isModified={false} />);
    expect(screen.getByText('評価')).not.toHaveClass('text-warning');
  });

  it('isModified=true のとき見出しがオレンジ色になる', () => {
    render(<PageMetaScoreRow score={null} onChange={vi.fn()} isModified={true} />);
    expect(screen.getByText('評価')).toHaveClass('text-warning');
  });

  it('isModified=true かつ onReset あり でリセットボタンが表示される', () => {
    render(
      <PageMetaScoreRow score={null} onChange={vi.fn()} isModified={true} onReset={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: '評価をリセット' })).toBeInTheDocument();
  });

  it('リセットボタンクリックで onReset が呼ばれる', () => {
    const onReset = vi.fn();
    render(
      <PageMetaScoreRow score={null} onChange={vi.fn()} isModified={true} onReset={onReset} />
    );
    fireEvent.click(screen.getByRole('button', { name: '評価をリセット' }));
    expect(onReset).toHaveBeenCalled();
  });

  it('「未評価」ボタンが表示される（ScoreField と同じコントロール）', () => {
    render(<PageMetaScoreRow score={null} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: '未評価' })).toBeInTheDocument();
  });

  it('「未評価」クリックで onChange(null) が呼ばれる', () => {
    const onChange = vi.fn();
    render(<PageMetaScoreRow score={3} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '未評価' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('旧「N / 5」テキストが表示されない（廃止）', () => {
    render(<PageMetaScoreRow score={3} onChange={vi.fn()} />);
    expect(screen.queryByText(/\/ 5/)).not.toBeInTheDocument();
  });
});
