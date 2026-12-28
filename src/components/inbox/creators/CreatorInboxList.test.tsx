import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorInboxList } from './CreatorInboxList';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import { creatorInboxKeyOf } from '../../../utils/creators/creatorInboxFilter';

const ITEMS = [
  mk({ externalId: 'a', name: 'アリス' }),
  mk({ externalId: 'b', name: 'ボブ' }),
  mk({ externalId: 'c', name: 'キャロル' })
];

function renderList(selectedKey: string | null = null) {
  const onSelect = vi.fn();
  render(<CreatorInboxList items={ITEMS} selectedKey={selectedKey} onSelect={onSelect} />);
  return onSelect;
}

describe('CreatorInboxList', () => {
  it('渡された順に行を並べ、選択中の行だけ aria-selected', () => {
    renderList(creatorInboxKeyOf(ITEMS[1]));
    const rows = screen.getAllByRole('option');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('アリス'),
      expect.stringContaining('ボブ'),
      expect.stringContaining('キャロル')
    ]);
    expect(rows.map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  });

  it('行を押すと onSelect（項目）', async () => {
    const onSelect = renderList();
    await userEvent.click(screen.getByRole('option', { name: /ボブ/ }));
    expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);
  });

  it('↑↓ キーで選択を動かす', async () => {
    const onSelect = renderList(creatorInboxKeyOf(ITEMS[1]));
    screen.getByRole('listbox').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onSelect).toHaveBeenLastCalledWith(ITEMS[2]);
    await userEvent.keyboard('{ArrowUp}');
    expect(onSelect).toHaveBeenLastCalledWith(ITEMS[0]);
  });

  it('先頭で ↑ は動かない', async () => {
    const onSelect = renderList(creatorInboxKeyOf(ITEMS[0]));
    screen.getByRole('listbox').focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('未選択で ↓ を押すと先頭を選ぶ', async () => {
    const onSelect = renderList(null);
    screen.getByRole('listbox').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onSelect).toHaveBeenLastCalledWith(ITEMS[0]);
  });

  it('showChevron を各行へ流す', () => {
    const { container } = render(
      <CreatorInboxList items={ITEMS} selectedKey={null} onSelect={vi.fn()} showChevron />
    );
    expect(container.querySelectorAll('svg.lucide-chevron-right')).toHaveLength(3);
  });
});
