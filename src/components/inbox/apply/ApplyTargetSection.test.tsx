import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyTargetSection } from './ApplyTargetSection';

function setup(overrides: { platform?: string; target?: 'all' | 'unimportedPurchase' } = {}) {
  const onPlatformChange = vi.fn();
  const onTargetChange = vi.fn();
  render(
    <ApplyTargetSection
      platform={overrides.platform ?? ''}
      platforms={[{ id: '1', name: 'サイトA' }]}
      onPlatformChange={onPlatformChange}
      target={overrides.target ?? 'all'}
      onTargetChange={onTargetChange}
    />
  );
  return { onPlatformChange, onTargetChange };
}

describe('ApplyTargetSection', () => {
  it('対象の2枚の Choice Card とプラットフォーム選択を出す', () => {
    setup();
    expect(screen.getByText('鍵の一致する採録すべて')).toBeInTheDocument();
    expect(screen.getByText('買った事実がまだ作品に入っていないものだけ')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'プラットフォーム' })).toBeInTheDocument();
  });

  it('対象を選ぶと onTargetChange を呼ぶ', async () => {
    const { onTargetChange } = setup();
    await userEvent.click(screen.getByText('買った事実がまだ作品に入っていないものだけ'));
    expect(onTargetChange).toHaveBeenCalledWith('unimportedPurchase');
  });

  it('プラットフォームを選ぶと onPlatformChange を呼ぶ', async () => {
    const { onPlatformChange } = setup();
    await userEvent.click(screen.getByRole('combobox', { name: 'プラットフォーム' }));
    await userEvent.click(screen.getByRole('option', { name: 'サイトA' }));
    expect(onPlatformChange).toHaveBeenCalledWith('サイトA');
  });
});
