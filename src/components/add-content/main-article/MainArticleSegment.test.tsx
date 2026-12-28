import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MainArticleSegment } from './MainArticleSegment';

describe('MainArticleSegment', () => {
  it('「情報」「本文」を出し、選択中だけ aria-selected', () => {
    render(<MainArticleSegment view='info' onChange={vi.fn()} bodyUnsaved={false} />);
    expect(screen.getByRole('tab', { name: '情報' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '本文' })).toHaveAttribute('aria-selected', 'false');
  });

  it('押すと切り替えを通知する', async () => {
    const onChange = vi.fn();
    render(<MainArticleSegment view='info' onChange={onChange} bodyUnsaved={false} />);
    await userEvent.click(screen.getByRole('tab', { name: '本文' }));
    expect(onChange).toHaveBeenCalledWith('body');
  });

  it('本文に未保存の変更があり「情報」を見ているときだけ「本文」に点を出す', () => {
    const { rerender } = render(
      <MainArticleSegment view='info' onChange={vi.fn()} bodyUnsaved={true} />
    );
    expect(screen.getByRole('img', { name: '未保存の変更あり' })).toBeInTheDocument();
    rerender(<MainArticleSegment view='body' onChange={vi.fn()} bodyUnsaved={true} />);
    expect(screen.queryByRole('img', { name: '未保存の変更あり' })).toBeNull();
    rerender(<MainArticleSegment view='info' onChange={vi.fn()} bodyUnsaved={false} />);
    expect(screen.queryByRole('img', { name: '未保存の変更あり' })).toBeNull();
  });
});
