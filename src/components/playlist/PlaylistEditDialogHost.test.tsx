import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlaylistDto } from '../../types/playlist';

vi.mock('../../services/api', () => ({
  api: {
    getPlaylists: vi.fn().mockResolvedValue([]),
    createPlaylist: vi.fn(),
    updatePlaylist: vi.fn(),
    deletePlaylist: vi.fn(),
    reorderPlaylists: vi.fn(),
    addPlaylistItems: vi.fn().mockResolvedValue({ itemCount: 2 })
  }
}));

import { api } from '../../services/api';
import { PlaylistEditDialogHost } from './PlaylistEditDialogHost';
import {
  openCreatePlaylistDialog,
  openEditPlaylistDialog,
  openDeletePlaylistDialog,
  getPlaylistDialogState,
  resetPlaylistDialogForTest
} from '../../utils/playlistDialogStore';
import { resetPlaylistsStoreForTest, seedPlaylistsForTest } from '../../utils/playlistsStore';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function pl(over: Partial<PlaylistDto> = {}): PlaylistDto {
  return {
    id: 1,
    name: '通勤用',
    icon: 'headphones',
    isShared: false,
    sortOrder: 0,
    isOwner: true,
    ownerName: 'me',
    itemCount: 3,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-30T00:00:00.000Z',
    ...over
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetPlaylistDialogForTest();
  resetPlaylistsStoreForTest();
  mocked.getPlaylists.mockResolvedValue([]);
});

describe('PlaylistEditDialogHost', () => {
  it('閉じているときは何も出さない', () => {
    render(<PlaylistEditDialogHost />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('作成ダイアログを開くと空の入力が出る', async () => {
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog();
    await waitFor(() => expect(screen.getByText('新しいプレイリスト')).toBeInTheDocument());
    expect(screen.getByLabelText('プレイリスト名')).toHaveValue('');
  });

  // キュー保存から開くときに「作品名 - 通勤用」のような初期値を渡せる
  it('名前の候補を渡せる', async () => {
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog([], '候補名');
    await waitFor(() => expect(screen.getByLabelText('プレイリスト名')).toHaveValue('候補名'));
  });

  it('作成すると API を呼んでダイアログを閉じる', async () => {
    mocked.createPlaylist.mockResolvedValue(pl({ id: 9, name: '新規' }));
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog();
    await waitFor(() => screen.getByLabelText('プレイリスト名'));

    await userEvent.type(screen.getByLabelText('プレイリスト名'), '新規');
    await userEvent.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() => expect(mocked.createPlaylist).toHaveBeenCalledWith('新規', 'headphones'));
    await waitFor(() => expect(getPlaylistDialogState().mode).toBe('closed'));
  });

  /**
   * カードメニューやキューパネルから「新しいプレイリストへ追加」した場合、
   * 作成できたときだけ中身を入れる（作成に失敗した id へ投げない）。
   */
  it('items を渡すと作成後にその項目を入れる', async () => {
    mocked.createPlaylist.mockResolvedValue(pl({ id: 9 }));
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog([{ contentId: 3, fileIndex: 0, fileName: 'a.mp3' }]);
    await waitFor(() => screen.getByLabelText('プレイリスト名'));

    await userEvent.type(screen.getByLabelText('プレイリスト名'), 'x');
    await userEvent.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() =>
      expect(mocked.addPlaylistItems).toHaveBeenCalledWith(9, [
        { contentId: 3, fileIndex: 0, fileName: 'a.mp3' }
      ])
    );
  });

  it('作成に失敗したら項目を入れにいかない', async () => {
    mocked.createPlaylist.mockRejectedValue(new Error('boom'));
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog([{ contentId: 3, fileIndex: 0, fileName: 'a.mp3' }]);
    await waitFor(() => screen.getByLabelText('プレイリスト名'));

    await userEvent.type(screen.getByLabelText('プレイリスト名'), 'x');
    await userEvent.click(screen.getByRole('button', { name: '作成' }));

    await waitFor(() => expect(getPlaylistDialogState().mode).toBe('closed'));
    expect(mocked.addPlaylistItems).not.toHaveBeenCalled();
  });

  it('名前が空のままでは作成できない', async () => {
    render(<PlaylistEditDialogHost />);
    openCreatePlaylistDialog();
    await waitFor(() => screen.getByLabelText('プレイリスト名'));
    expect(screen.getByRole('button', { name: '作成' })).toBeDisabled();
  });

  it('編集ダイアログは既存の値で開く', async () => {
    seedPlaylistsForTest([pl({ name: '通勤用', isShared: true })]);
    render(<PlaylistEditDialogHost />);
    openEditPlaylistDialog(1);
    await waitFor(() => expect(screen.getByText('プレイリストを編集')).toBeInTheDocument());
    expect(screen.getByLabelText('プレイリスト名')).toHaveValue('通勤用');
  });

  it('編集の保存で updatePlaylist を呼ぶ', async () => {
    seedPlaylistsForTest([pl()]);
    mocked.updatePlaylist.mockResolvedValue(pl({ name: '改名' }));
    render(<PlaylistEditDialogHost />);
    openEditPlaylistDialog(1);
    await waitFor(() => screen.getByLabelText('プレイリスト名'));

    await userEvent.clear(screen.getByLabelText('プレイリスト名'));
    await userEvent.type(screen.getByLabelText('プレイリスト名'), '改名');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(mocked.updatePlaylist).toHaveBeenCalledWith(1, {
        name: '改名',
        icon: 'headphones',
        isShared: false
      })
    );
  });

  describe('削除確認', () => {
    it('名前を出して確認を求める', async () => {
      seedPlaylistsForTest([pl({ name: '消す対象' })]);
      render(<PlaylistEditDialogHost />);
      openDeletePlaylistDialog(1);
      await waitFor(() => expect(screen.getByRole('alertdialog')).toBeInTheDocument());
      expect(screen.getByText(/消す対象/)).toBeInTheDocument();
    });

    it('削除を押すと deletePlaylist を呼ぶ', async () => {
      seedPlaylistsForTest([pl()]);
      mocked.deletePlaylist.mockResolvedValue(undefined);
      render(<PlaylistEditDialogHost />);
      openDeletePlaylistDialog(1);
      await waitFor(() => screen.getByRole('alertdialog'));

      await userEvent.click(screen.getByRole('button', { name: '削除' }));
      await waitFor(() => expect(mocked.deletePlaylist).toHaveBeenCalledWith(1));
    });

    it('キャンセルでは削除しない', async () => {
      seedPlaylistsForTest([pl()]);
      render(<PlaylistEditDialogHost />);
      openDeletePlaylistDialog(1);
      await waitFor(() => screen.getByRole('alertdialog'));

      await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(mocked.deletePlaylist).not.toHaveBeenCalled();
      await waitFor(() => expect(getPlaylistDialogState().mode).toBe('closed'));
    });
  });
});
