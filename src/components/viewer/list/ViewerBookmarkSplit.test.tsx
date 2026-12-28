import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkSplit } from './ViewerBookmarkSplit';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';
import type { BookmarkEntry } from './bookmarkEntry';

const entries = [
  makeBookmarkEntry({ id: 1, label: 'p.3', position: 3, comment: 'いち' }),
  makeBookmarkEntry({ id: 2, label: 'p.18', position: 18, comment: 'に' }),
  makeBookmarkEntry({ id: 3, label: 'p.42', position: 42, comment: 'さん' })
];

function setup(over: { list?: BookmarkEntry[]; currentId?: number | null } = {}) {
  const fns = { onGoto: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };
  const view = (list: BookmarkEntry[]) => (
    <ViewerBookmarkSplit
      entries={list}
      currentId={over.currentId === undefined ? null : over.currentId}
      orderLabel='ページ順'
      {...fns}
    />
  );
  const r = render(view(over.list ?? entries));
  return { ...fns, rerender: (list: BookmarkEntry[]) => r.rerender(view(list)) };
}

const scrollIntoView = vi.fn();
beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => vi.restoreAllMocks());

/** jsdom は CSS を適用しないので、ペインが @max-3xl:hidden で隠れた状態（SP）を display で再現する */
function hidePane() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = real(el, pseudo);
    return el instanceof HTMLElement && el.dataset.testid === 'bookmark-detail-pane'
      ? ({ ...style, display: 'none' } as CSSStyleDeclaration)
      : style;
  });
}

describe('ViewerBookmarkSplit', () => {
  it('開いた直後は未選択で、プレースホルダを出す', () => {
    setup();
    expect(screen.getByText('行を選ぶと詳細を表示します')).toBeInTheDocument();
    expect(document.querySelector('[data-selected]')).toBeNull();
  });

  it('帯に「N 件 · ページ順」を出す', () => {
    setup();
    expect(screen.getByText('3 件 · ページ順')).toBeInTheDocument();
  });

  it('行を選ぶと詳細ペインに出て、行が選択色になる（PC はシートを開かない）', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    const pane = screen.getByTestId('bookmark-detail-pane');
    expect(within(pane).getByText('p.18')).toBeInTheDocument();
    expect(document.querySelector('[data-bookmark-id="2"]')).toHaveClass('bg-primary-soft');
    expect(screen.queryByTestId('unified-modal-content')).toBeNull();
  });

  it('ペインが隠れている（SP）ときは行を押すとシートが開く', async () => {
    hidePane();
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    const sheet = screen.getByTestId('unified-modal-content');
    expect(within(sheet).getByText('p.18')).toBeInTheDocument();
  });

  it('シートを閉じても選択は残る', async () => {
    hidePane();
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    await userEvent.click(
      within(screen.getByTestId('unified-modal-content')).getByRole('button', { name: '閉じる' })
    );
    // シートは下へ滑り終わってから閉じる
    await waitFor(() => expect(screen.queryByTestId('unified-modal-content')).toBeNull());
    expect(document.querySelector('[data-bookmark-id="2"]')).toHaveClass('bg-primary-soft');
  });

  it('サムネは選ばずに onGoto を呼ぶ', async () => {
    const { onGoto } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.42 へ移動' }));
    expect(onGoto.mock.calls[0][0].id).toBe(3);
    expect(document.querySelector('[data-selected]')).toBeNull();
  });

  it('削除で選択中の行が消えたら未選択に戻る', async () => {
    const { rerender } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    rerender(entries.filter((e) => e.id !== 2));
    expect(screen.getByText('行を選ぶと詳細を表示します')).toBeInTheDocument();
  });

  it('詳細の削除は onDelete(id)', async () => {
    const { onDelete } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(2);
  });

  it('currentId があれば「現在地へ」が出て、押すとその行へスクロールして選択する（シートは開かない）', async () => {
    hidePane();
    setup({ currentId: 3 });
    expect(screen.getByText('表示中')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /現在地へ/ }));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.querySelector('[data-bookmark-id="3"]'));
    expect(document.querySelector('[data-bookmark-id="3"]')).toHaveClass('bg-primary-soft');
    expect(screen.queryByTestId('unified-modal-content')).toBeNull();
  });

  it('currentId が null なら「現在地へ」を出さない', () => {
    setup({ currentId: null });
    expect(screen.queryByRole('button', { name: /現在地へ/ })).toBeNull();
  });

  it('レイアウトは @container ルート・一覧 w-93・ペインは @max-3xl:hidden', () => {
    const { container } = render(
      <ViewerBookmarkSplit
        entries={entries}
        currentId={null}
        orderLabel='時刻順'
        onGoto={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(container.firstElementChild).toHaveClass('@container', 'h-full');
    expect(container.querySelector('.w-93')).not.toBeNull();
    expect(screen.getAllByTestId('bookmark-detail-pane')[0]).toHaveClass('@max-3xl:hidden');
  });
});
