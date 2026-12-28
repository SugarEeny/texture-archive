import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DuplicateEmptyState } from './DuplicateEmptyState';

describe('DuplicateEmptyState', () => {
  it('candidates の文言とボタンが出る', () => {
    render(<DuplicateEmptyState kind='candidates' onRescan={vi.fn()} />);
    expect(screen.getByText('重複の候補なし')).toBeInTheDocument();
    expect(screen.getByText('ハッシュ未計算の作品は候補に出ません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再スキャン' })).toBeInTheDocument();
  });

  it('candidates の再スキャンが onRescan を呼ぶ', async () => {
    const onRescan = vi.fn();
    render(<DuplicateEmptyState kind='candidates' onRescan={onRescan} />);
    await userEvent.click(screen.getByRole('button', { name: '再スキャン' }));
    expect(onRescan).toHaveBeenCalled();
  });

  it('dismissed の文言が出てボタンが無い', () => {
    render(<DuplicateEmptyState kind='dismissed' />);
    expect(screen.getByText('却下したペアなし')).toBeInTheDocument();
    expect(screen.getByText('候補で「却下」した組がここに残ります')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('loading の文言が出てボタンが無い', () => {
    render(<DuplicateEmptyState kind='loading' />);
    expect(screen.getByText('スキャン中…')).toBeInTheDocument();
    expect(screen.getByText('索引から候補を作成中')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
