import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedFilterDrawer } from './CollectedFilterDrawer';
import type { CollectedListFilters } from '../../hooks/inbox/useCollectedList';

const FILTERS: CollectedListFilters = {
  platform: '',
  status: 'unlinked',
  q: '魔女',
  sort: 'collected_desc'
};
const COUNTS = { all: 26, unlinked: 21, linked: 5, broken: 0 };
const PLATFORMS = [
  { id: '3', name: 'サイトA' },
  { id: '4', name: 'サイトB' }
];

function setup(over: Partial<{ filters: CollectedListFilters; loading: boolean }> = {}) {
  const onChange = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <CollectedFilterDrawer
      open
      onOpenChange={onOpenChange}
      filters={over.filters ?? FILTERS}
      onChange={onChange}
      counts={COUNTS}
      platforms={PLATFORMS}
      total={21}
      loading={over.loading ?? false}
    />
  );
  return { onChange, onOpenChange, user: userEvent.setup() };
}

describe('CollectedFilterDrawer', () => {
  it('状態を押すと即 onChange し、件数バッジが出る', async () => {
    const { onChange, user } = setup();
    expect(screen.getByText('26')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /紐付け済み/ }));
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, status: 'linked' });
  });

  it('開いたとき選択中の状態 radio にフォーカスが当たる', () => {
    setup();
    expect(screen.getByRole('radio', { name: /未紐付け/ })).toHaveFocus();
  });

  it('本物の Select でプラットフォームを選んでもドロワーは閉じない', async () => {
    const { onChange, onOpenChange } = setup();
    fireEvent.pointerDown(screen.getByRole('combobox', { name: 'プラットフォーム' }), {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse'
    });
    fireEvent.click(await screen.findByRole('option', { name: 'サイトB' }));
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, platform: 'サイトB' });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('プラットフォームの絞り込みを解除できる', async () => {
    const { onChange, user } = setup({ filters: { ...FILTERS, platform: 'サイトA' } });
    await user.click(screen.getByLabelText('プラットフォームの絞り込みを解除'));
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, platform: '' });
  });

  it('並び順を押すと sort が写る', async () => {
    const { onChange, user } = setup();
    await user.click(screen.getByRole('radio', { name: '題名順' }));
    expect(onChange).toHaveBeenCalledWith({ ...FILTERS, sort: 'title_asc' });
  });

  it('リセットは status / platform / sort を既定へ戻し q は残す', async () => {
    const { onChange, user } = setup({
      filters: { ...FILTERS, status: 'broken', platform: 'サイトA', sort: 'title_asc' }
    });
    await user.click(screen.getByRole('button', { name: 'リセット' }));
    expect(onChange).toHaveBeenCalledWith({
      platform: '',
      status: 'unlinked',
      q: '魔女',
      sort: 'collected_desc'
    });
  });

  it('「N 件を表示」で閉じる', async () => {
    const { onOpenChange, user } = setup();
    await user.click(screen.getByRole('button', { name: '21 件を表示' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('loading 中のラベルは「結果を表示」', () => {
    setup({ loading: true });
    expect(screen.getByRole('button', { name: '結果を表示' })).toBeInTheDocument();
  });

  it('Esc で onOpenChange(false)', async () => {
    const { onOpenChange, user } = setup();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
