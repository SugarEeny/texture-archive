import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedList } from './CollectedList';
import type { CollectedItem } from '../../services/api/inboxApi';

type SelectionProp = NonNullable<React.ComponentProps<typeof CollectedList>['selection']>;

function makeSelection(over: Partial<SelectionProp> = {}): SelectionProp {
  return {
    active: true,
    isSelected: vi.fn(() => false),
    handleRowClick: vi.fn(() => false),
    toggle: vi.fn(),
    clear: vi.fn(),
    ...over
  };
}

// list 版 Virtuoso は jsdom で高さを測れず 0 件しか描かないため、素のリストにモックする
// （DetailFileList.test.tsx と同じ作法。ref 経由の scrollIntoView は呼び出し側が
// optional chaining で守っているので、mock 側で ref を実装する必要は無い）
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => (
    <div data-testid='virtuoso'>
      {data.map((item, i) => (
        <div key={i}>{itemContent(i, item)}</div>
      ))}
    </div>
  )
}));

function item(id: number, title: string): CollectedItem {
  return {
    id,
    platformId: 3,
    platform: 'サイトA',
    platformProvisional: false,
    externalId: `RJ0${id}`,
    url: 'https://example.test',
    payload: { title, creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: false,
    thumbnailUrl: null,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:00.000Z',
    purchased: false,
    fileSetGroups: []
  };
}

const ITEMS = [item(1, '魔女の旅'), item(2, '海の家'), item(3, '街の灯')];

function renderList(over: Partial<React.ComponentProps<typeof CollectedList>> = {}) {
  const onSelect = vi.fn();
  const onActivate = vi.fn();
  const loadMore = vi.fn();
  const onClearFilters = vi.fn();
  const { unmount } = render(
    <MemoryRouter>
      <CollectedList
        items={ITEMS}
        selectedId={1}
        onSelect={onSelect}
        onActivate={onActivate}
        hasMore={false}
        isLoadingMore={false}
        loadMore={loadMore}
        total={3}
        emptyReason={null}
        onClearFilters={onClearFilters}
        {...over}
      />
    </MemoryRouter>
  );
  return { onSelect, onActivate, loadMore, onClearFilters, unmount, user: userEvent.setup() };
}

describe('CollectedList', () => {
  it('行を描く', () => {
    renderList();
    expect(screen.getByText('魔女の旅')).toBeInTheDocument();
    expect(screen.getByText('海の家')).toBeInTheDocument();
    expect(screen.getByText('街の灯')).toBeInTheDocument();
  });

  it('↓ で選択が次へ動き、↑ で戻る', async () => {
    // 呼び出し側（親）は onSelect を受けて selectedId を更新する前提なので、
    // ここでは選択を状態として持つ小さなラッパーで検証する
    const onSelect = vi.fn();
    function Wrapper() {
      const [selectedId, setSelectedId] = useState(1);
      return (
        <CollectedList
          items={ITEMS}
          selectedId={selectedId}
          onSelect={(next) => {
            onSelect(next);
            setSelectedId(next.id);
          }}
          onActivate={vi.fn()}
          hasMore={false}
          isLoadingMore={false}
          loadMore={vi.fn()}
          total={3}
          emptyReason={null}
        />
      );
    }
    render(
      <MemoryRouter>
        <Wrapper />
      </MemoryRouter>
    );
    const user = userEvent.setup();
    screen.getByRole('listbox').focus();

    await user.keyboard('{ArrowDown}');
    expect(onSelect).toHaveBeenLastCalledWith(ITEMS[1]);

    await user.keyboard('{ArrowUp}');
    expect(onSelect).toHaveBeenLastCalledWith(ITEMS[0]);
  });

  it('末尾で ↓ しても止まる', async () => {
    const { onSelect, user } = renderList({ selectedId: 3 });
    screen.getByRole('listbox').focus();

    await user.keyboard('{ArrowDown}');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('Enter で onActivate(選択中の item) を呼ぶ', async () => {
    const { onActivate, user } = renderList({ selectedId: 2 });
    screen.getByRole('listbox').focus();

    await user.keyboard('{Enter}');
    expect(onActivate).toHaveBeenCalledWith(ITEMS[1]);
  });

  it('フッターに ↑↓・Enter の案内と件数を出す', () => {
    renderList({ total: 120 });
    expect(screen.getByText(/↑↓ で移動/)).toHaveTextContent('120 件中 3 件を表示');
  });

  it('絞り込みありで空なら「絞り込みを外す」ボタンを出す', async () => {
    const { onClearFilters, user } = renderList({ items: [], emptyReason: 'filtered' });
    expect(screen.getByText('条件に合う採録がありません')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '絞り込みを外す' }));
    expect(onClearFilters).toHaveBeenCalled();
  });

  it('絞り込みなしで空ならボタンを出さない', () => {
    renderList({ items: [], emptyReason: 'none' });
    expect(screen.getByText('採録はまだありません')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('selection 省略時はチェックボックスを出さない', () => {
    renderList();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('selection.active=true でチェックボックスを出す', () => {
    renderList({ selection: makeSelection({ active: true }) });
    expect(screen.getAllByRole('checkbox')).toHaveLength(ITEMS.length);
  });

  it('チェックのクリックで selection.toggle が呼ばれ onSelect は呼ばれない', async () => {
    const selection = makeSelection({ active: true });
    const { onSelect, user } = renderList({ selection });
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(selection.toggle).toHaveBeenCalledWith(ITEMS[0], 0);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('Cmd+クリックで selection.handleRowClick が呼ばれ true なら onSelect は呼ばれない', () => {
    const selection = makeSelection({ handleRowClick: vi.fn(() => true) });
    const { onSelect } = renderList({ selection });
    const row = screen.getByText('魔女の旅').closest('[role="option"]') as HTMLElement;
    fireEvent.click(row, { metaKey: true });
    expect(selection.handleRowClick).toHaveBeenCalledWith(
      ITEMS[0],
      0,
      ITEMS,
      expect.objectContaining({ metaKey: true })
    );
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('修飾キー無しクリックで selection.handleRowClick が false なら onSelect を呼ぶ', () => {
    const selection = makeSelection({ handleRowClick: vi.fn(() => false) });
    const { onSelect } = renderList({ selection });
    const row = screen.getByText('海の家').closest('[role="option"]') as HTMLElement;
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);
  });

  it('Space でカレント行を selection.toggle する（listbox のスクロールを止める）', async () => {
    const selection = makeSelection();
    const { user } = renderList({ selectedId: 2, selection });
    screen.getByRole('listbox').focus();
    await user.keyboard(' ');
    expect(selection.toggle).toHaveBeenCalledWith(ITEMS[1], 1);
  });

  it('Esc で selection.clear を呼ぶ（選択モード中のみ）', async () => {
    const selection = makeSelection({ active: true });
    const { user } = renderList({ selection });
    screen.getByRole('listbox').focus();
    await user.keyboard('{Escape}');
    expect(selection.clear).toHaveBeenCalled();
  });

  it('選択モードでない時は Esc を握らない', async () => {
    const selection = makeSelection({ active: false });
    const { user } = renderList({ selection });
    screen.getByRole('listbox').focus();
    await user.keyboard('{Escape}');
    expect(selection.clear).not.toHaveBeenCalled();
  });

  it('選択モード中の Enter は onActivate を呼ばない', async () => {
    const selection = makeSelection({ active: true });
    const { onActivate, user } = renderList({ selectedId: 2, selection });
    screen.getByRole('listbox').focus();
    await user.keyboard('{Enter}');
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('選択モード中はフッターの案内文が変わる', () => {
    renderList({ selection: makeSelection({ active: true }) });
    expect(screen.getByText(/space で選択/)).toHaveTextContent('Esc で解除');
  });

  it('onOpen があるとき、非選択モードの行クリックで onSelect → onOpen の順に呼ばれる', () => {
    const onOpen = vi.fn();
    const { onSelect } = renderList({ onOpen });
    const calls: string[] = [];
    onSelect.mockImplementation(() => calls.push('select'));
    onOpen.mockImplementation(() => calls.push('open'));

    const row = screen.getByText('海の家').closest('[role="option"]') as HTMLElement;
    fireEvent.click(row);

    expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);
    expect(onOpen).toHaveBeenCalledWith(ITEMS[1]);
    expect(calls).toEqual(['select', 'open']);
  });

  it('onOpen があるとき、行クリックしてもリスト本体へフォーカスを移さない', () => {
    const onOpen = vi.fn();
    renderList({ onOpen });
    const row = screen.getByText('海の家').closest('[role="option"]') as HTMLElement;
    fireEvent.click(row);
    expect(screen.getByRole('listbox')).not.toHaveFocus();
  });

  it('onOpen があっても ↑↓ では onOpen を呼ばない（onSelect のみ）', async () => {
    const onOpen = vi.fn();
    const { onSelect, user } = renderList({ onOpen, selectedId: 1 });
    screen.getByRole('listbox').focus();
    await user.keyboard('{ArrowDown}');
    expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('onOpen があるとき Enter は onActivate ではなく onOpen を呼ぶ', async () => {
    const onOpen = vi.fn();
    const { onActivate, user } = renderList({ onOpen, selectedId: 2 });
    screen.getByRole('listbox').focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledWith(ITEMS[1]);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('onOpen があり選択モード中は › を出さず、行クリックしても onOpen を呼ばない', () => {
    const onOpen = vi.fn();
    const selection = makeSelection({ active: true, handleRowClick: vi.fn(() => true) });
    renderList({ onOpen, selection });
    expect(document.querySelector('svg.lucide-chevron-right')).not.toBeInTheDocument();

    const row = screen.getByText('海の家').closest('[role="option"]') as HTMLElement;
    fireEvent.click(row);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('onOpen があり選択モードでないときフッターは「タップして詳細を開く」', () => {
    renderList({ onOpen: vi.fn() });
    expect(screen.getByText(/タップして詳細を開く/)).toHaveTextContent('3 件中 3 件を表示');
  });

  it('onOpen があり選択モード中はフッターが「タップで選択」に変わる', () => {
    renderList({ onOpen: vi.fn(), selection: makeSelection({ active: true }) });
    expect(screen.getByText(/タップで選択/)).toBeInTheDocument();
    expect(screen.queryByText(/タップして詳細を開く/)).not.toBeInTheDocument();
  });

  it('カレント行のクラスは選択の有無で変わらない', () => {
    const { unmount } = renderList({ selectedId: 1 });
    const baseline = document.getElementById('collected-row-1')?.className;
    unmount();

    renderList({
      selectedId: 1,
      selection: makeSelection({ active: true, isSelected: (id) => id === 1 })
    });
    expect(document.getElementById('collected-row-1')?.className).toBe(baseline);
  });
});
