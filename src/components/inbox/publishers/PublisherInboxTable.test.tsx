import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockPublisherInboxItem as mk } from '../../../test-utils/mockPublisherInboxItem';
import { PublisherInboxTable } from './PublisherInboxTable';

const cand = (id: number) => ({ id, name: `P${id}`, via: 'name' as const });

function setup(over: Partial<React.ComponentProps<typeof PublisherInboxTable>> = {}) {
  const onConfirm = vi.fn();
  const items = [
    mk({
      profileId: 1,
      name: 'ひとつめ',
      candidate: cand(5),
      fill: { icon: true, nameReading: false }
    }),
    mk({ profileId: 2, name: 'ふたつめ' })
  ];
  const view = render(
    <PublisherInboxTable
      items={items}
      options={[{ id: 5, name: 'P5', nameReading: null, iconPath: null, aliases: [] }]}
      optionsLoaded
      state={{
        selectionOf: (i) =>
          i.candidate ? { id: i.candidate.id, name: i.candidate.name, created: false } : null,
        errorOf: (i) => (i.profileId === 2 ? '作れませんでした' : null),
        canConfirm: (i) => i.candidate !== null,
        isBusy: () => false
      }}
      handlers={{
        onSelect: vi.fn(),
        onCreate: vi.fn(),
        onConfirm,
        onDelete: vi.fn(),
        onToggle: vi.fn()
      }}
      {...over}
    />
  );
  return { view, items, onConfirm, user: userEvent.setup() };
}

describe('PublisherInboxTable', () => {
  it('見出し行に 4 つの見出しを出す', () => {
    setup();
    for (const t of ['パブリッシャー', 'サイト', '対応先', '反映内容']) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
  });

  it('コンテナクエリの基準になり、狭いときは見出し行を隠す', () => {
    const { view } = setup();
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toContain('@container');
    expect(screen.getByText('サイト').parentElement?.className).toContain('@max-4xl:hidden');
  });

  it('項目の数だけ行を出し、行ごとの状態を渡す', () => {
    setup();
    expect(screen.getByText('ひとつめ')).toBeInTheDocument();
    expect(screen.getByText('ふたつめ')).toBeInTheDocument();
    expect(screen.getByText('作れませんでした')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '確定' })[1]).toBeDisabled();
  });

  it('確定を押すとその行の item で onConfirm', async () => {
    const { user, onConfirm, items } = setup();
    await user.click(screen.getAllByRole('button', { name: '確定' })[0]);
    expect(onConfirm).toHaveBeenCalledWith(items[0]);
  });

  it('反映内容は選んだ Publisher の値で出す（既定のままならサーバーの fill）', () => {
    setup();
    expect(screen.getByText('アイコン')).toBeInTheDocument();
  });
});
