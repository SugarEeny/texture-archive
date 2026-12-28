import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookmarkListDetail } from './BookmarkListDetail';
import { buildBookmarkListEntries } from './bookmarkListEntry';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListItem,
  createMockListContent
} from '../../test-utils/mockBookmarkListDetail';

const rangeEntry = () =>
  buildBookmarkListEntries(
    createMockBookmarkListDetail({
      contents: [createMockListContent(2, 'video', '映画')],
      items: [
        createMockBookmarkListItem({
          contentId: 2,
          positionStart: 1000,
          positionEnd: 4500,
          comment: '長いコメント\n二行目'
        })
      ]
    })
  )[0];

function setup(
  entry = rangeEntry(),
  layout: 'pane' | 'sheet' = 'pane',
  extra: Partial<React.ComponentProps<typeof BookmarkListDetail>> = {}
) {
  const onGoto = vi.fn();
  const onRemove = vi.fn();
  render(
    <BookmarkListDetail
      entry={entry}
      index={3}
      total={18}
      layout={layout}
      onGoto={onGoto}
      onRemove={onRemove}
      {...extra}
    />
  );
  return { onGoto, onRemove, entry };
}

describe('BookmarkListDetail', () => {
  it('順番・作品名・位置・長さ・コメント全文を出す', () => {
    setup();
    expect(screen.getByText('3 / 18')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '映画' })).toBeInTheDocument();
    expect(screen.getByText('0:01.00–0:04.50')).toBeInTheDocument();
    expect(screen.getByText('長さ 0:03.50')).toBeInTheDocument();
    expect(screen.getByText(/長いコメント/)).toBeInTheDocument();
    expect(screen.getByText('区間')).toBeInTheDocument();
    expect(screen.getByText('動画')).toBeInTheDocument();
  });

  it('移動 = entry を渡す / リストから外す = entry を渡す', async () => {
    const { onGoto, onRemove, entry } = setup();
    await userEvent.click(screen.getByRole('button', { name: '移動' }));
    expect(onGoto).toHaveBeenCalledWith(entry);
    await userEvent.click(screen.getByRole('button', { name: 'リストから外す' }));
    expect(onRemove).toHaveBeenCalledWith(entry);
  });

  it('欠番は移動できず、外すことはできる', () => {
    const entry = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        items: [createMockBookmarkListItem({ unavailable: 'deleted' })]
      })
    )[0];
    setup(entry);
    expect(screen.getByRole('button', { name: '移動' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'リストから外す' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: '作品が削除されました' })).toBeInTheDocument();
  });

  it('小説は本文の抜粋を出す', () => {
    const entry = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        contents: [createMockListContent(1, 'novel', '小説')],
        items: [
          createMockBookmarkListItem({
            chapterTitle: '第3章',
            excerpt: '雨の匂い',
            positionStart: 100,
            positionEnd: 1340
          })
        ]
      })
    )[0];
    setup(entry);
    // 位置は章名と抜粋の先頭、範囲は文字数を長さに出す
    expect(screen.getByText('第3章 ‘雨の匂い’')).toBeInTheDocument();
    expect(screen.getByText('長さ 1,240 字')).toBeInTheDocument();
    expect(screen.getByText('雨の匂い')).toBeInTheDocument();
  });

  it('シートでは閉じるボタンを出す', () => {
    setup(rangeEntry(), 'sheet');
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('onRemove が無ければ「リストから外す」を出さない', () => {
    setup(rangeEntry(), 'pane', { onRemove: undefined });
    expect(screen.queryByRole('button', { name: 'リストから外す' })).toBeNull();
  });

  it('他人のリスト: コメントのラベルに所有者名・移動は outline・コメントは見える', () => {
    setup(rangeEntry(), 'pane', { onRemove: undefined, commentOwner: 'mika' });
    expect(screen.getByText('コメント · mika')).toBeInTheDocument();
    expect(screen.getByText(/長いコメント/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '移動' })).toHaveAttribute('data-variant', 'outline');
  });
});
