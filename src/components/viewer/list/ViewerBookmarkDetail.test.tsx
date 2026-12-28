import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkDetail } from './ViewerBookmarkDetail';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';
import type { BookmarkEntry } from './bookmarkEntry';

function setup(
  entry: BookmarkEntry,
  opts: { layout?: 'pane' | 'sheet'; loop?: boolean; close?: boolean } = {}
) {
  const fns = {
    onGoto: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onLoop: vi.fn(),
    onClose: vi.fn()
  };
  render(
    <ViewerBookmarkDetail
      entry={entry}
      layout={opts.layout ?? 'pane'}
      onGoto={fns.onGoto}
      onEdit={fns.onEdit}
      onDelete={fns.onDelete}
      onLoop={opts.loop ? fns.onLoop : undefined}
      onClose={fns.onClose}
    />
  );
  return fns;
}

const range = makeBookmarkEntry({
  id: 3,
  kind: 'video',
  label: '3:15 – 4:02',
  detailLabel: '3:15.25 – 4:02.81',
  gotoLabel: '3:15 へ移動',
  isRange: true,
  position: 195000,
  positionEnd: 242000
});

describe('ViewerBookmarkDetail', () => {
  it('ラベル・評価・タグ・コメント全文を出す', () => {
    setup(
      makeBookmarkEntry({
        score: 4,
        tags: [{ id: 1, title: '構図' }],
        comment: '長いコメント\n二行目'
      })
    );
    expect(screen.getByText('p.27')).toBeInTheDocument();
    expect(screen.getByText('構図')).toBeInTheDocument();
    expect(screen.getByText(/長いコメント/)).toBeInTheDocument();
  });

  it('主ボタンは gotoLabel の 1 つだけで、押すと onGoto', async () => {
    const { onGoto } = setup(makeBookmarkEntry({ id: 8 }));
    await userEvent.click(screen.getByRole('button', { name: 'このページへ移動' }));
    expect(onGoto.mock.calls[0][0].id).toBe(8);
  });

  it('動画の主ボタンは「3:15 へ移動」', () => {
    setup(range);
    expect(screen.getByRole('button', { name: '3:15 へ移動' })).toBeInTheDocument();
  });

  it('見出しは 1/100 秒の detailLabel', () => {
    setup(range);
    expect(screen.getByText('3:15.25 – 4:02.81')).toBeInTheDocument();
  });

  it('範囲なら長さを出し、点なら出さない', () => {
    setup(range);
    expect(screen.getByText('47.00 秒の範囲')).toBeInTheDocument();
  });

  it('点には範囲の長さを出さない', () => {
    setup(makeBookmarkEntry());
    expect(screen.queryByText(/の範囲/)).toBeNull();
  });

  it('ループ再生は範囲かつ onLoop があるときだけ', async () => {
    const { onLoop } = setup(range, { loop: true });
    await userEvent.click(screen.getByRole('button', { name: 'ループ再生' }));
    expect(onLoop.mock.calls[0][0].id).toBe(3);
  });

  it('onLoop が無ければ範囲でもループ再生を出さない', () => {
    setup(range);
    expect(screen.queryByRole('button', { name: 'ループ再生' })).toBeNull();
  });

  it('点ならループ再生を出さない', () => {
    setup(makeBookmarkEntry(), { loop: true });
    expect(screen.queryByRole('button', { name: 'ループ再生' })).toBeNull();
  });

  it('編集は元のしおりを渡し、削除は確認なしで id を渡す', async () => {
    const entry = makeBookmarkEntry({ id: 5 });
    const { onEdit, onDelete } = setup(entry);
    await userEvent.click(screen.getByRole('button', { name: '編集' }));
    expect(onEdit).toHaveBeenCalledWith(entry.bookmark);
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(5);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('pane には閉じるボタンが無い', () => {
    setup(makeBookmarkEntry());
    expect(screen.queryByRole('button', { name: '閉じる' })).toBeNull();
  });

  it('sheet: 閉じる・44px の主ボタン・編集 / 削除を半分ずつ', async () => {
    const { onClose } = setup(makeBookmarkEntry(), { layout: 'sheet' });
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'このページへ移動' })).toHaveClass('h-11', 'w-full');
    expect(screen.getByRole('button', { name: '編集' })).toHaveClass('flex-1', 'h-11');
    expect(screen.getByRole('button', { name: '削除' })).toHaveClass('flex-1', 'h-11');
  });
});
