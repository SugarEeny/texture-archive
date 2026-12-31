import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildTagMatchIndex } from '../../../utils/tagInbox/similarTags';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => data.map((item, i) => <div key={i}>{itemContent(i, item)}</div>)
}));

import { TagInboxList } from './TagInboxList';

const item = (name: string, platformIds = [1]) => ({
  name,
  collectedCount: 1204,
  workCount: 312,
  platformIds,
  hidden: false
});
const ITEMS = [item('ねこみみ', [1, 2, 3, 4]), item('制服')];

function setup(active = false) {
  const onOpen = vi.fn();
  const toggle = vi.fn();
  render(
    <TagInboxList
      items={ITEMS}
      matchIndex={buildTagMatchIndex([{ id: 1, name: 'ネコミミ', aliases: [], usageCount: 0 }])}
      platformNames={
        new Map([
          [1, 'サイト A'],
          [2, 'サイト B']
        ])
      }
      currentName={active ? null : 'ねこみみ'}
      onOpen={onOpen}
      selection={{ active, selected: new Set(['制服']), toggle }}
      showChevron={false}
    />
  );
  return { onOpen, toggle };
}

describe('TagInboxList', () => {
  it('件数・サイト・似たタグを出し、↑↓ で移る', async () => {
    const { onOpen } = setup();
    const row = screen.getByRole('option', { name: /ねこみみ/ });
    expect(row).toHaveTextContent('似たタグ：ネコミミ');
    expect(row).toHaveTextContent('採録 1,204 件・登録済みの作品 312 件');
    expect(row).toHaveTextContent('サイト Aサイト Bほか 2');
    expect(row).toHaveAttribute('aria-selected', 'true');
    screen.getByRole('listbox').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onOpen).toHaveBeenCalledWith(ITEMS[1]);
  });

  it('選択モードでは、行を押すと 1 回だけ切り替わり、詳細は開かない', async () => {
    const { onOpen, toggle } = setup(true);
    expect(screen.getByRole('option', { name: /制服/ })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('option', { name: /ねこみみ/ }));
    expect(toggle).toHaveBeenCalledExactlyOnceWith('ねこみみ');
    expect(onOpen).not.toHaveBeenCalled();
  });
});
