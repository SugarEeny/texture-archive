import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentsFilterDrawer } from './PaymentsFilterDrawer';

const PLATFORMS = [
  { id: 1, name: 'pixivFANBOX' },
  { id: 2, name: 'Fantia' }
];

function setup(over: { platformId?: number | null; toggleLabel?: string; showAll?: boolean } = {}) {
  const fns = {
    onOpenChange: vi.fn(),
    onPlatformChange: vi.fn(),
    onShowAllChange: vi.fn(),
    onReset: vi.fn()
  };
  render(
    <PaymentsFilterDrawer
      open
      platforms={PLATFORMS}
      platformId={over.platformId ?? null}
      showAll={over.showAll ?? false}
      toggleLabel={over.toggleLabel ?? '取り込み済みも表示'}
      showLabel='51 支払先を表示'
      {...fns}
    />
  );
  return { ...fns, user: userEvent.setup() };
}

async function pickPlatform(name: string) {
  fireEvent.pointerDown(screen.getByRole('combobox', { name: 'プラットフォーム' }), {
    button: 0,
    ctrlKey: false,
    pointerType: 'mouse'
  });
  fireEvent.click(await screen.findByRole('option', { name }));
}

describe('PaymentsFilterDrawer', () => {
  it('本物の Select でプラットフォームを選ぶと即反映し、ドロワーは閉じない', async () => {
    const { onPlatformChange, onOpenChange } = setup();
    await pickPlatform('Fantia');
    expect(onPlatformChange).toHaveBeenCalledWith(2);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('「すべて」を選ぶと null', async () => {
    const { onPlatformChange } = setup({ platformId: 1 });
    await pickPlatform('すべて');
    expect(onPlatformChange).toHaveBeenCalledWith(null);
  });

  it('スイッチで onShowAllChange（行の文言を押しても切り替わる）', async () => {
    const { onShowAllChange, user } = setup();
    await user.click(screen.getByRole('switch', { name: '取り込み済みも表示' }));
    expect(onShowAllChange).toHaveBeenLastCalledWith(true);
  });

  it('スイッチ行の文言は差し替えられる', () => {
    setup({ toggleLabel: '登録済みも表示' });
    expect(screen.getByRole('switch', { name: '登録済みも表示' })).toBeInTheDocument();
  });

  it('リセットは onReset、showLabel の主ボタンで閉じる', async () => {
    const { onReset, onOpenChange, user } = setup();
    await user.click(screen.getByRole('button', { name: 'リセット' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: '51 支払先を表示' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('開いた直後はプラットフォームの Select にフォーカスがある', () => {
    setup();
    expect(screen.getByRole('combobox', { name: 'プラットフォーム' })).toHaveFocus();
  });
});
