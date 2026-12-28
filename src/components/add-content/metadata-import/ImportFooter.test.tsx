import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportFooter } from './ImportFooter';

function renderFooter(overrides: Partial<Parameters<typeof ImportFooter>[0]> = {}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <ImportFooter
      readyCount={3}
      reviewCount={0}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />
  );
  return { onCancel, onConfirm, user: userEvent.setup() };
}

describe('ImportFooter', () => {
  it('要確認が無ければ件数だけ、あれば未決の件数も添える', () => {
    const { rerender } = render(
      <ImportFooter readyCount={3} reviewCount={0} onCancel={() => {}} onConfirm={() => {}} />
    );
    expect(screen.getByText('3 項目を取り込む')).toBeInTheDocument();

    rerender(
      <ImportFooter readyCount={3} reviewCount={2} onCancel={() => {}} onConfirm={() => {}} />
    );
    expect(screen.getByText('3 項目を取り込む · 要確認 2 件は未決')).toBeInTheDocument();
  });

  it('キャンセルボタンで onCancel を呼ぶ', async () => {
    const { onCancel, user } = renderFooter();
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('進めるボタンで onConfirm を呼ぶ', async () => {
    const { onConfirm, user } = renderFooter();
    await user.click(screen.getByRole('button', { name: 'この内容で進める' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
