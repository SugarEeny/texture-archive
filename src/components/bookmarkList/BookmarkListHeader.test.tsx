import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../../services/api', () => ({ api: { updateBookmarkList: vi.fn() } }));

import { api } from '../../services/api';
import {
  resetBookmarkListsStoreForTest,
  seedBookmarkListsForTest
} from '../../utils/bookmarkListsStore';
import { createMockBookmarkList } from '../../test-utils/mockBookmarkListDetail';
import { BookmarkListHeader } from './BookmarkListHeader';
import {
  getBookmarkListDialogState,
  resetBookmarkListDialogForTest
} from '../../utils/bookmarkListDialogStore';

const counts = { all: 18, video: 6, audio: 5, image: 0, document: 3 };
type Props = React.ComponentProps<typeof BookmarkListHeader>;
const base: Props = {
  listId: 7,
  name: '好きなシーン集',
  icon: 'bookmark',
  counts,
  totalMs: 1_471_200,
  filter: 'all'
};
const setup = (over: Partial<Props> = {}) => render(<BookmarkListHeader {...base} {...over} />);

describe('BookmarkListHeader', () => {
  beforeEach(() => {
    resetBookmarkListDialogForTest();
    resetBookmarkListsStoreForTest();
    seedBookmarkListsForTest([createMockBookmarkList({ id: 7 })]);
  });

  it('名前・件数・区間の合計を出す', () => {
    setup();
    expect(screen.getByRole('heading', { name: '好きなシーン集' })).toBeInTheDocument();
    expect(screen.getByText(/18 件/)).toHaveTextContent('18 件 · 区間の合計 24:31.20');
  });

  it('合計が 0 なら合計を出さない', () => {
    setup({ totalMs: 0 });
    expect(screen.getByText(/18 件/).textContent).toBe('18 件');
  });

  it('「すべて」では「先頭から再生」と ▾ が有効', () => {
    setup({ onPlay: vi.fn() });
    expect(screen.getByRole('button', { name: '先頭から再生' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '再生する種類' })).toBeEnabled();
  });

  it('絞り込み中は「表示中の N 件を再生」で ▾ は無効、表示中の注記が出る', () => {
    setup({ filter: 'audio', onPlay: vi.fn() });
    expect(screen.getByRole('button', { name: '表示中の 5 件を再生' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '再生する種類' })).toBeDisabled();
    expect(screen.getByText(/音声を表示中（5 件）/)).toBeInTheDocument();
  });

  it('再生ボタンは onPlay に現在の絞り込みを渡す', async () => {
    const onPlay = vi.fn();
    setup({ filter: 'video', onPlay });
    await userEvent.click(screen.getByRole('button', { name: '表示中の 6 件を再生' }));
    expect(onPlay).toHaveBeenCalledWith('video');
  });

  // 連続再生を配線するまで、押しても動かないボタンを見せない
  it('onPlay 未指定なら再生ボタンと ▾ を出さない', () => {
    setup();
    expect(screen.queryByRole('button', { name: '先頭から再生' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '再生する種類' })).not.toBeInTheDocument();
  });

  it('▾ の種類: 0 件は選べず、選ぶとその種類で onPlay', async () => {
    const onPlay = vi.fn();
    setup({ onPlay });
    await userEvent.click(screen.getByRole('button', { name: '再生する種類' }));
    expect(screen.getByRole('menuitem', { name: /画像だけ/ })).toHaveAttribute('data-disabled');
    await userEvent.click(screen.getByRole('menuitem', { name: /音声だけ/ }));
    expect(onPlay).toHaveBeenCalledWith('audio');
  });

  it('⋯ メニューから編集 / 削除のダイアログを開く', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'その他' }));
    await userEvent.click(screen.getByRole('menuitem', { name: '名前とアイコンを編集' }));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'edit', listId: 7 });
    await userEvent.click(screen.getByRole('button', { name: 'その他' }));
    await userEvent.click(screen.getByRole('menuitem', { name: '削除' }));
    expect(getBookmarkListDialogState()).toEqual({ mode: 'delete', listId: 7 });
  });

  it('他人のリスト: 閲覧のみタグ・所有者のサブタイトル・⋯ なし。再生は残る', () => {
    setup({ isOwner: false, ownerName: 'mika', onPlay: vi.fn() });
    expect(screen.getByText('閲覧のみ')).toBeInTheDocument();
    expect(screen.getByText(/18 件/)).toHaveTextContent(/^mika が共有 · 18 件/);
    expect(screen.queryByRole('button', { name: 'その他' })).toBeNull();
    expect(screen.getByRole('button', { name: '先頭から再生' })).toBeEnabled();
  });

  it('自分の共有中: 共有中タグと「共有をやめる」で isShared: false', async () => {
    (api.updateBookmarkList as ReturnType<typeof vi.fn>).mockResolvedValue({});
    setup({ isShared: true });
    expect(screen.getByText('共有中')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'その他' }));
    const items = screen.getAllByRole('menuitem').map((e) => e.textContent);
    expect(items).toEqual(['名前とアイコンを編集', '共有をやめる', '削除']);
    await userEvent.click(screen.getByRole('menuitem', { name: '共有をやめる' }));
    expect(api.updateBookmarkList).toHaveBeenCalledWith(7, { isShared: false });
  });

  it('共有していない自分のリストはタグ無しで「共有する」', async () => {
    (api.updateBookmarkList as ReturnType<typeof vi.fn>).mockResolvedValue({});
    setup();
    expect(screen.queryByText('共有中')).toBeNull();
    expect(screen.queryByText('閲覧のみ')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'その他' }));
    await userEvent.click(screen.getByRole('menuitem', { name: '共有する' }));
    expect(api.updateBookmarkList).toHaveBeenCalledWith(7, { isShared: true });
  });

  it('hiddenCount があれば注記を出し、0 なら出さない', () => {
    setup({ hiddenCount: 3 });
    expect(screen.getByText(/年齢制限で 3 件を表示していません/)).toBeInTheDocument();
  });

  it('hiddenCount が 0 なら注記なし', () => {
    setup({ hiddenCount: 0 });
    expect(screen.queryByText(/年齢制限/)).toBeNull();
  });
});
