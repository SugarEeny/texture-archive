import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkListBody } from './ViewerBookmarkListBody';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { PageAnnotationMap } from '../../../hooks/viewer/usePageAnnotations';
import type { ViewerDirection } from '../../../types/viewer';

function bm(id: number, page: number, comment: string | null = null): ContentDetailBookmark {
  return { id, fileIndex: 0, positionStart: page, positionEnd: null, comment, createdAt: '' };
}

function setup(
  over: {
    bookmarks?: ContentDetailBookmark[];
    currentPages?: number[];
    direction?: ViewerDirection;
    annotations?: PageAnnotationMap;
  } = {}
) {
  const fns = {
    onGoto: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAdd: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn()
  };
  render(
    <ViewerBookmarkListBody
      contentId={1}
      bookmarks={over.bookmarks ?? []}
      annotations={over.annotations ?? new Map()}
      currentPages={over.currentPages ?? [42]}
      direction={over.direction ?? 'ltr'}
      {...fns}
    />
  );
  return fns;
}

// サーバーは createdAt desc で返すので、ページ順とは逆に届く
const desc = [bm(3, 42, 'さん'), bm(2, 18, 'に'), bm(1, 3, 'いち')];

describe('ViewerBookmarkListBody（一覧）', () => {
  it('届いた順に関わらずページ昇順に並べ、「3 件 · ページ順」を出す', () => {
    setup({ bookmarks: desc });
    const ids = [...document.querySelectorAll('[data-bookmark-id]')].map((e) =>
      e.getAttribute('data-bookmark-id')
    );
    expect(ids).toEqual(['1', '2', '3']);
    expect(screen.getByText('3 件 · ページ順')).toBeInTheDocument();
  });

  it('サムネを押すとそのページへ移動してモーダルを閉じる', async () => {
    const { onGoto, onClose } = setup({ bookmarks: desc });
    await userEvent.click(screen.getByRole('button', { name: 'p.18 へ移動' }));
    expect(onGoto).toHaveBeenCalledWith(18);
    expect(onClose).toHaveBeenCalled();
  });

  it('行を選ぶと詳細に出て、編集で onEdit(bm)・削除で onDelete(id)', async () => {
    const { onEdit, onDelete } = setup({ bookmarks: desc });
    await userEvent.click(screen.getByRole('button', { name: 'p.18 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: '編集' }));
    expect(onEdit).toHaveBeenCalledWith(desc[1]);
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(2);
  });

  it('表示中のページの行に「表示中」を出す（見開きの片方でも）', () => {
    setup({ bookmarks: desc, currentPages: [42, 43] });
    expect(screen.getByText('表示中')).toBeInTheDocument();
  });

  it('現在のページにしおりが無ければ「表示中」を出さない', () => {
    setup({ bookmarks: desc, currentPages: [10] });
    expect(screen.queryByText('表示中')).toBeNull();
  });

  it('注釈の評価・タグを行に出す', () => {
    const annotations: PageAnnotationMap = new Map([
      [18, { page: 18, score: 4, tags: [{ id: 1, title: '構図' }] }]
    ]);
    setup({ bookmarks: desc, annotations });
    expect(screen.getByText('構図')).toBeInTheDocument();
  });
});

describe('ViewerBookmarkListBody（空状態）', () => {
  it('単ページは 1 つのボタンで、押すと onAdd(page)', async () => {
    const { onAdd } = setup({ currentPages: [42] });
    expect(screen.getByText('ブックマークはまだありません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '今のページ（p.42）をブックマーク' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith(42);
  });

  it('見開き ltr は左から p.42 → p.43 と「両方」', () => {
    setup({ currentPages: [42, 43], direction: 'ltr' });
    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual(['p.42 をブックマーク', 'p.43 をブックマーク', '両方をブックマーク']);
  });

  it('見開き rtl は左から p.43 → p.42', () => {
    setup({ currentPages: [42, 43], direction: 'rtl' });
    const labels = screen.getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual(['p.43 をブックマーク', 'p.42 をブックマーク', '両方をブックマーク']);
  });

  it('見開きの片方を押すとそのページだけ onAdd', async () => {
    const { onAdd } = setup({ currentPages: [42, 43] });
    await userEvent.click(screen.getByRole('button', { name: 'p.43 をブックマーク' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith(43);
  });

  it('「両方」は両ページを 2 回 onAdd する', async () => {
    const { onAdd } = setup({ currentPages: [42, 43] });
    await userEvent.click(screen.getByRole('button', { name: '両方をブックマーク' }));
    expect(onAdd).toHaveBeenCalledTimes(2);
    expect(onAdd).toHaveBeenCalledWith(42);
    expect(onAdd).toHaveBeenCalledWith(43);
  });
});
