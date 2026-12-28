import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkSplitLayout, type BookmarkDetailSlot } from './ViewerBookmarkSplitLayout';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';
import type { BookmarkEntry } from './bookmarkEntry';

const entries = [
  makeBookmarkEntry({ id: 1, label: '0:42' }),
  makeBookmarkEntry({ id: 2, label: '1:15' })
];

// SP では詳細ペインが CSS で隠れる。jsdom は @container を解かないので computed style を差し替える
function hidePane() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = real(el, pseudo);
    return el instanceof HTMLElement && el.dataset.testid === 'bookmark-detail-pane'
      ? ({ ...style, display: 'none' } as CSSStyleDeclaration)
      : style;
  });
}

function setup(currentId: number | null = null) {
  const renderDetail = vi.fn((entry: BookmarkEntry, slot: BookmarkDetailSlot) => (
    <div data-testid={`detail-${slot.layout}`}>
      {entry.label}
      <button type='button' onClick={slot.closeSheet}>
        すぐ閉じる
      </button>
    </div>
  ));
  render(
    <ViewerBookmarkSplitLayout
      entries={entries}
      currentId={currentId}
      orderLabel='トラック順 → 時刻順'
      listWidthClass='w-100'
      sheetTitle='しおりの詳細'
      renderRow={(entry, slot) => (
        <li key={entry.id} data-bookmark-id={entry.id} data-current={slot.current || undefined}>
          <button
            type='button'
            aria-pressed={slot.selected}
            onClick={() => slot.onSelect(entry.id)}
          >
            {entry.label} を選ぶ
          </button>
        </li>
      )}
      renderDetail={renderDetail}
    />
  );
  return { renderDetail };
}

describe('ViewerBookmarkSplitLayout', () => {
  afterEach(() => vi.restoreAllMocks());

  it('一覧の幅と帯の並び順の文言は呼び出し側が決める', () => {
    setup();
    expect(screen.getByRole('list').parentElement).toHaveClass('w-100');
    expect(screen.getByText(/2 件 · トラック順 → 時刻順/)).toBeInTheDocument();
  });

  it('行は renderRow が描き、現在地の印は slot.current で届く', () => {
    setup(2);
    expect(document.querySelector('[data-bookmark-id="2"]')).toHaveAttribute('data-current');
    expect(document.querySelector('[data-bookmark-id="1"]')).not.toHaveAttribute('data-current');
  });

  it('PC で行を選ぶとペインに renderDetail(layout=pane) が出て、シートは開かない', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: '1:15 を選ぶ' }));
    expect(screen.getByTestId('detail-pane')).toHaveTextContent('1:15');
    expect(screen.getByRole('button', { name: '1:15 を選ぶ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByTestId('detail-sheet')).toBeNull();
  });

  it('SP ではシートに layout=sheet で出て、閉じるの口と掴み場所が渡る', async () => {
    hidePane();
    const { renderDetail } = setup();
    await userEvent.click(screen.getByRole('button', { name: '0:42 を選ぶ' }));
    expect(screen.getByTestId('detail-sheet')).toHaveTextContent('0:42');
    const sheetCall = renderDetail.mock.calls.find(([, s]) => s.layout === 'sheet');
    expect(sheetCall?.[1].onClose).toEqual(expect.any(Function));
    expect(sheetCall?.[1].grabHandlers).toBeDefined();
  });

  it('closeSheet はシートをすぐ閉じ、選択は残す', async () => {
    hidePane();
    setup();
    await userEvent.click(screen.getByRole('button', { name: '0:42 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: 'すぐ閉じる' }));
    expect(screen.queryByTestId('detail-sheet')).toBeNull();
    expect(screen.getByRole('button', { name: '0:42 を選ぶ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('listBarLeading があれば帯の左側を差し替え、無ければ「N 件 · 並び」のまま', () => {
    const props = {
      entries,
      currentId: null,
      orderLabel: '曲順',
      listWidthClass: 'w-100',
      sheetTitle: '詳細',
      renderRow: (e: BookmarkEntry) => <li key={e.id} />,
      renderDetail: () => null
    };
    const { rerender } = render(<ViewerBookmarkSplitLayout {...props} />);
    expect(screen.getByText('2 件 · 曲順')).toBeInTheDocument();
    rerender(<ViewerBookmarkSplitLayout {...props} listBarLeading={<span>絞り込み</span>} />);
    expect(screen.getByText('絞り込み')).toBeInTheDocument();
    expect(screen.queryByText('2 件 · 曲順')).toBeNull();
  });
});
