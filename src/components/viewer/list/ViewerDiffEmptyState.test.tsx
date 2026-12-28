import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDiffEmptyState } from './ViewerDiffEmptyState';

describe('ViewerDiffEmptyState', () => {
  it('kind=none は「未計算です」と「今すぐ計算」を出す', () => {
    const onCompute = vi.fn();
    render(<ViewerDiffEmptyState kind='none' canEdit onCompute={onCompute} busy={false} />);

    expect(screen.getByText('未計算です')).toBeInTheDocument();
    expect(
      screen.getByText('この作品とバリアントの差分はまだ調べていません。')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '今すぐ計算' })).toBeInTheDocument();
  });

  it('kind=empty は「差分グループはありません」と「再計算」を出す', () => {
    render(<ViewerDiffEmptyState kind='empty' canEdit onCompute={vi.fn()} busy={false} />);

    expect(screen.getByText('差分グループはありません')).toBeInTheDocument();
    expect(screen.getByText('自動判定でも見つかりませんでした。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再計算' })).toBeInTheDocument();
  });

  it('ボタンを押すと onCompute を呼ぶ', async () => {
    const onCompute = vi.fn();
    render(<ViewerDiffEmptyState kind='none' canEdit onCompute={onCompute} busy={false} />);
    await userEvent.click(screen.getByRole('button', { name: '今すぐ計算' }));
    expect(onCompute).toHaveBeenCalledTimes(1);
  });

  it('canEdit が false ならボタンを出さない（none は説明も言い換える）', () => {
    render(<ViewerDiffEmptyState kind='none' canEdit={false} onCompute={vi.fn()} busy={false} />);

    expect(screen.getByText('未計算です')).toBeInTheDocument();
    expect(screen.getByText('まだ計算されていません。')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('canEdit が false なら empty もボタンを出さない（説明は変えない）', () => {
    render(<ViewerDiffEmptyState kind='empty' canEdit={false} onCompute={vi.fn()} busy={false} />);

    expect(screen.getByText('自動判定でも見つかりませんでした。')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('busy 中はボタンが disabled', () => {
    render(<ViewerDiffEmptyState kind='none' canEdit onCompute={vi.fn()} busy />);
    expect(screen.getByRole('button', { name: '今すぐ計算' })).toBeDisabled();
  });
});
