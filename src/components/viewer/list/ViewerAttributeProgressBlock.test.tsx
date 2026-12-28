import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeProgressBlock } from './ViewerAttributeProgressBlock';
import type { BulkApplyProgress } from '../../../hooks/viewer/usePageAttributeBulkApply';

function setup(progress: BulkApplyProgress) {
  const onRetry = vi.fn();
  const { container } = render(
    <ViewerAttributeProgressBlock progress={progress} onRetry={onRetry} />
  );
  return { onRetry, container, user: userEvent.setup() };
}

describe('ViewerAttributeProgressBlock', () => {
  it('idle のとき何も描かない', () => {
    const { container } = setup({ status: 'idle', done: 0, total: 0, failedPages: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it('running のとき「適用中」と done/total を表示する', () => {
    setup({ status: 'running', done: 3, total: 12, failedPages: [] });
    expect(screen.getByText('適用中')).toBeInTheDocument();
    expect(screen.getByText('3 / 12')).toBeInTheDocument();
  });

  it('running の幅は PC 220px 固定 / SP は全幅', () => {
    setup({ status: 'running', done: 3, total: 12, failedPages: [] });
    const box = screen.getByTestId('attribute-progress');
    expect(box.className).toContain('w-[220px]');
    expect(box.className).toContain('@max-3xl:w-full');
  });

  it('running のときバー幅は done/total の割合になる（3/12 → 25%）', () => {
    const { container } = setup({ status: 'running', done: 3, total: 12, failedPages: [] });
    const fill = container.querySelector('.bg-primary') as HTMLElement;
    expect(fill.style.width).toBe('25%');
  });

  it('done で失敗なしのとき「N ページに適用しました」を表示する', () => {
    setup({ status: 'done', done: 12, total: 12, failedPages: [] });
    expect(screen.getByText('12 ページに適用しました')).toBeInTheDocument();
  });

  it('done で失敗ありのとき失敗件数と再試行ボタン・補足を表示する', () => {
    setup({ status: 'done', done: 12, total: 12, failedPages: [2, 4] });
    expect(screen.getByText('2 ページが失敗しました')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument();
    expect(screen.getByText('再読み込みで元に戻ります')).toBeInTheDocument();
  });

  it('再試行ボタンで onRetry が呼ばれる', async () => {
    const { onRetry, user } = setup({ status: 'done', done: 12, total: 12, failedPages: [2] });
    await user.click(screen.getByRole('button', { name: '再試行' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
