import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoBookmarkListBody } from './VideoBookmarkListBody';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { MomentAnnotationMap } from '../../../hooks/viewer/useVideoMomentAnnotations';

function bm(
  id: number,
  start: number,
  end: number | null = null,
  comment: string | null = null
): ContentDetailBookmark {
  return { id, fileIndex: 0, positionStart: start, positionEnd: end, comment, createdAt: '' };
}

// createdAt desc で届くのを想定し、時刻の逆順で渡す
const list = [bm(3, 195000, 242000, 'サビ'), bm(2, 65000), bm(1, 5000)];

function setup(
  over: {
    bookmarks?: ContentDetailBookmark[];
    currentMs?: number;
    withLoop?: boolean;
    annotations?: MomentAnnotationMap;
  } = {}
) {
  const fns = {
    onGoto: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAdd: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    onLoop: vi.fn()
  };
  render(
    <VideoBookmarkListBody
      contentId={1}
      bookmarks={over.bookmarks ?? list}
      annotations={over.annotations ?? new Map()}
      currentMs={over.currentMs ?? 0}
      {...fns}
      onLoop={over.withLoop ? fns.onLoop : undefined}
    />
  );
  return fns;
}

describe('VideoBookmarkListBody', () => {
  it('時刻昇順に並べ、「3 件 · 時刻順」を出す', () => {
    setup();
    const ids = [...document.querySelectorAll('[data-bookmark-id]')].map((e) =>
      e.getAttribute('data-bookmark-id')
    );
    expect(ids).toEqual(['1', '2', '3']);
    expect(screen.getByText('3 件 · 時刻順')).toBeInTheDocument();
    expect(screen.getByText('3:15 – 4:02')).toBeInTheDocument();
  });

  it('サムネでその時刻へシークしてモーダルを閉じる', async () => {
    const { onGoto, onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: '1:05 へ移動' }));
    expect(onGoto).toHaveBeenCalledWith(65000);
    expect(onClose).toHaveBeenCalled();
  });

  it('詳細の主ボタン（サムネと同名・詳細側は後ろ）も移動してモーダルを閉じる', async () => {
    const { onGoto, onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: '1:05 を選ぶ' }));
    const buttons = screen.getAllByRole('button', { name: '1:05 へ移動' });
    expect(buttons).toHaveLength(2);
    await userEvent.click(buttons[1]);
    expect(onGoto).toHaveBeenCalledWith(65000);
    expect(onClose).toHaveBeenCalled();
  });

  it('編集で onEdit(bookmark)・削除で onDelete(id)', async () => {
    const { onEdit, onDelete } = setup();
    await userEvent.click(screen.getByRole('button', { name: '1:05 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: '編集' }));
    expect(onEdit).toHaveBeenCalledWith(list[1]);
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(2);
  });

  it('「表示中」は今の時刻を含む範囲、無ければ直前の 1 行だけ', () => {
    setup({ currentMs: 200000 });
    expect(screen.getAllByText('表示中')).toHaveLength(1);
    expect(screen.getByText('表示中').closest('[data-bookmark-id]')).toHaveAttribute(
      'data-bookmark-id',
      '3'
    );
  });

  it('最初のしおりより手前では「表示中」を出さない', () => {
    setup({ currentMs: 0 });
    expect(screen.queryByText('表示中')).toBeNull();
  });

  it('onLoop を渡すと範囲の詳細にループ再生が出て、onLoop(start, end) + onClose（onGoto は呼ばない）', async () => {
    const { onLoop, onClose, onGoto } = setup({ withLoop: true });
    await userEvent.click(screen.getByRole('button', { name: '3:15 – 4:02 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: 'ループ再生' }));
    expect(onLoop).toHaveBeenCalledWith(195000, 242000);
    expect(onClose).toHaveBeenCalled();
    expect(onGoto).not.toHaveBeenCalled();
  });

  it('onLoop が無ければループ再生を出さない', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: '3:15 – 4:02 を選ぶ' }));
    expect(screen.queryByRole('button', { name: 'ループ再生' })).toBeNull();
  });

  it('0 件は「今の時刻（0:42）をブックマーク」で onAdd(42000)', async () => {
    const { onAdd } = setup({ bookmarks: [], currentMs: 42000 });
    await userEvent.click(screen.getByRole('button', { name: '今の時刻（0:42）をブックマーク' }));
    expect(onAdd).toHaveBeenCalledWith(42000);
  });
});
