import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlaylistDto } from '../../types/playlist';

// Radix のサブメニューは開くまで中身を描画しないので、プリミティブを素の要素へ差し替える
// （ContentListSubMenu.test.tsx と同じ手）
vi.mock('../ui/context-menu', () => ({
  ContextMenuSub: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', {}, children),
  ContextMenuSubTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { role: 'menuitem' }, children),
  ContextMenuSubContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { role: 'menu' }, children),
  ContextMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) =>
    React.createElement('div', { role: 'menuitem', onClick }, children),
  ContextMenuSeparator: () => React.createElement('hr', {})
}));

vi.mock('../../services/api', () => ({
  api: {
    getPlaylists: vi.fn().mockResolvedValue([]),
    addPlaylistItems: vi.fn().mockResolvedValue({ itemCount: 3 })
  }
}));

import { api } from '../../services/api';
import { PlaylistSubMenu } from './PlaylistSubMenu';
import { resetPlaylistsStoreForTest, seedPlaylistsForTest } from '../../utils/playlistsStore';
import {
  getPlaylistDialogState,
  resetPlaylistDialogForTest
} from '../../utils/playlistDialogStore';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function pl(id: number, over: Partial<PlaylistDto> = {}): PlaylistDto {
  return {
    id,
    name: `リスト${id}`,
    icon: 'headphones',
    isShared: false,
    sortOrder: id,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    createdAt: `2026-08-0${id}T00:00:00.000Z`,
    updatedAt: '2026-08-30T00:00:00.000Z',
    ...over
  };
}

const ITEMS = [
  { contentId: 7, fileIndex: 0, fileName: '01.mp3' },
  { contentId: 7, fileIndex: 1, fileName: '02.mp3' }
];

beforeEach(() => {
  vi.clearAllMocks();
  resetPlaylistsStoreForTest();
  resetPlaylistDialogForTest();
  mocked.getPlaylists.mockResolvedValue([]);
});

describe('PlaylistSubMenu', () => {
  /**
   * マイリストは「入っている / いない」のトグルだが、プレイリストは**選曲の列**で
   * 同じ曲を何度でも入れ直すもの。在／不在のトグルとは意味が違うので出さない。
   */
  it('チェック状態は出さず「追加」だけを並べる', async () => {
    seedPlaylistsForTest([pl(1, { name: '通勤用' })]);
    render(<PlaylistSubMenu items={ITEMS} />);
    await waitFor(() => expect(screen.getByText('通勤用')).toBeInTheDocument());
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull();
  });

  it('選ぶと項目を追加する', async () => {
    seedPlaylistsForTest([pl(1, { name: '通勤用' })]);
    render(<PlaylistSubMenu items={ITEMS} />);
    await waitFor(() => screen.getByText('通勤用'));

    await userEvent.click(screen.getByText('通勤用'));
    await waitFor(() => expect(mocked.addPlaylistItems).toHaveBeenCalledWith(1, ITEMS));
  });

  // 他人の共有プレイリストは閲覧専用（サーバも所有者以外の items 書き込みを弾く）
  it('他人のプレイリストは出さない', async () => {
    seedPlaylistsForTest([
      pl(1, { name: '自分の' }),
      pl(2, { name: '他人の', isOwner: false, ownerName: 'ほか' })
    ]);
    render(<PlaylistSubMenu items={ITEMS} />);
    await waitFor(() => expect(screen.getByText('自分の')).toBeInTheDocument());
    expect(screen.queryByText('他人の')).toBeNull();
  });

  it('新規作成では項目を持って作成ダイアログを開く', async () => {
    render(<PlaylistSubMenu items={ITEMS} />);
    await userEvent.click(screen.getByText('新しいプレイリストを作成…'));

    const state = getPlaylistDialogState();
    expect(state.mode).toBe('create');
    if (state.mode === 'create') expect(state.items).toEqual(ITEMS);
  });

  /**
   * メニュー項目からモーダルを開く前に shield を解放しないと、閉じた時に body の
   * pointer-events が 'none' へ「復元」され全クリック不能になる。
   */
  it('作成ダイアログを開く前に shield を解放する', async () => {
    const onBeforeOpenDialog = vi.fn();
    render(<PlaylistSubMenu items={ITEMS} onBeforeOpenDialog={onBeforeOpenDialog} />);
    await userEvent.click(screen.getByText('新しいプレイリストを作成…'));
    expect(onBeforeOpenDialog).toHaveBeenCalled();
  });

  it('1つも無くても新規作成は出す', async () => {
    render(<PlaylistSubMenu items={ITEMS} />);
    expect(screen.getByText('新しいプレイリストを作成…')).toBeInTheDocument();
  });
});
