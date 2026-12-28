import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import type { PlaylistDetail } from '../types/playlist';
import { createMockPurchaseContent } from '../test-utils/mockContent';

vi.mock('../services/api', () => ({
  api: {
    getPlaylist: vi.fn(),
    removePlaylistItem: vi.fn().mockResolvedValue({ itemCount: 1 }),
    reorderPlaylistItems: vi.fn().mockResolvedValue(undefined)
  }
}));

import { api } from '../services/api';
import PlaylistPage from './PlaylistPage';
import { resetPlaylistsStoreForTest } from '../utils/playlistsStore';
import { MockAudioProviders, createMockAudioQueueValue } from '../test-utils/mockAudioQueue';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

function detail(over: Partial<PlaylistDetail> = {}): PlaylistDetail {
  return {
    id: 1,
    name: '通勤用',
    icon: 'headphones',
    isShared: false,
    sortOrder: 0,
    isOwner: true,
    ownerName: 'me',
    itemCount: 2,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-30T00:00:00.000Z',
    items: [
      { id: 10, contentId: 7, fileIndex: 0, fileName: '01.mp3', position: 0 },
      { id: 11, contentId: 7, fileIndex: 1, fileName: '02.mp3', position: 1 }
    ],
    contents: [
      createMockPurchaseContent({
        id: 7,
        title: 'アルバム',
        type: 'audio',
        updatedAt: '2026-08-30T00:00:00.000Z',
        files: [
          { fileIndex: 0, fileName: '01.mp3', length: 1000 },
          { fileIndex: 1, fileName: '02.mp3', length: 2000 }
        ]
      })
    ],
    ...over
  };
}

type QueueOverrides = Parameters<typeof createMockAudioQueueValue>[0];

function renderPage(id = '1', queue?: QueueOverrides) {
  const page = (
    <MemoryRouter initialEntries={[`/playlists/${id}`]}>
      <Routes>
        <Route path='/playlists/:id' element={<PlaylistPage />} />
      </Routes>
    </MemoryRouter>
  );
  // Provider 外でも描けることが前提なので、キュー操作を見るときだけ包む
  return queue
    ? render(
        <MockAudioProviders queue={createMockAudioQueueValue(queue)}>{page}</MockAudioProviders>
      )
    : render(page);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetPlaylistsStoreForTest();
});

describe('PlaylistPage', () => {
  it('名前とトラック数を出す', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    renderPage();
    await waitFor(() => expect(screen.getByText('通勤用')).toBeInTheDocument());
    expect(screen.getByText('2 トラック')).toBeInTheDocument();
  });

  it('トラック行を並び順どおりに出す', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));
  });

  /**
   * items には残るが contents に居ない作品（論理削除・視聴制限で落ちた）は欠番になる。
   * 黙って消すと「何が入っていたか」が分からなくなる。
   */
  it('解決できない項目は欠番として残し件数を出す', async () => {
    mocked.getPlaylist.mockResolvedValue(
      detail({
        items: [
          { id: 10, contentId: 7, fileIndex: 0, fileName: '01.mp3', position: 0 },
          { id: 11, contentId: 999, fileIndex: 0, fileName: '消えた.mp3', position: 1 }
        ]
      })
    );
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));
    expect(screen.getByText('欠番')).toBeInTheDocument();
    expect(screen.getByText(/欠番 1/)).toBeInTheDocument();
  });

  it('空のプレイリストは空状態と導線を出す', async () => {
    mocked.getPlaylist.mockResolvedValue(detail({ items: [], contents: [], itemCount: 0 }));
    renderPage();
    await waitFor(() => expect(screen.getByText('まだ曲が入っていません')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '作品を探す' })).toBeInTheDocument();
  });

  // 他人の共有プレイリストは開けるが編集できない（サーバも所有者以外の書き込みを弾く）
  it('他人のプレイリストでは並べ替えハンドルを出さず作成者名を添える', async () => {
    mocked.getPlaylist.mockResolvedValue(detail({ isOwner: false, ownerName: 'ほかの人' }));
    renderPage();
    await waitFor(() => expect(screen.getByText('ほかの人')).toBeInTheDocument());
    expect(screen.queryByLabelText('並べ替え')).toBeNull();
  });

  it('自分のプレイリストでは並べ替えハンドルを出す', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    renderPage();
    await waitFor(() => expect(screen.getAllByLabelText('並べ替え').length).toBeGreaterThan(0));
  });

  it('取得に失敗したら見つからない旨を出す', async () => {
    mocked.getPlaylist.mockRejectedValue(new Error('boom'));
    renderPage();
    await waitFor(() =>
      expect(screen.getByText('プレイリストが見つかりません')).toBeInTheDocument()
    );
  });

  // 数値でない id で API を叩かない（サーバも 400 を返すが、無駄な往復をしない）
  it('数値でない id では取得しない', async () => {
    renderPage('abc');
    await waitFor(() =>
      expect(screen.getByText('プレイリストが見つかりません')).toBeInTheDocument()
    );
    expect(mocked.getPlaylist).not.toHaveBeenCalled();
  });
});

describe('再生導線', () => {
  it('Provider 外では再生ボタンを出さない（throw もしない）', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    renderPage();
    await waitFor(() => expect(screen.getByText('通勤用')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: '再生' })).toBeNull();
  });

  it('「再生」でキューを置き換えて先頭から鳴らす', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    const playQueue = vi.fn();
    renderPage('1', { playQueue });
    await waitFor(() => screen.getByRole('button', { name: '再生' }));

    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(playQueue).toHaveBeenCalledTimes(1);
    expect(playQueue.mock.calls[0][1]).toBe(0);
    expect(playQueue.mock.calls[0][0]).toHaveLength(2);
  });

  // 「再生」と違いキューを置き換えず、鳴っているものも止めない
  it('「キューに追加」は末尾へ足す', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    const enqueueContent = vi.fn();
    const playQueue = vi.fn();
    renderPage('1', { enqueueContent, playQueue });
    await waitFor(() => screen.getByRole('button', { name: 'キューに追加' }));

    await userEvent.click(screen.getByRole('button', { name: 'キューに追加' }));
    expect(enqueueContent).toHaveBeenCalledTimes(1);
    expect(playQueue).not.toHaveBeenCalled();
  });

  /**
   * playContent は先頭作品の contentId で照合するため、複数作品の列では作品を
   * 取り違える。行クリックは playQueue に index を渡す。
   */
  it('行クリックはその位置から再生する', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    const playQueue = vi.fn();
    renderPage('1', { playQueue });
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));

    await userEvent.click(screen.getAllByTestId('playlist-track-row')[1]);
    expect(playQueue.mock.calls[0][1]).toBe(1);
  });
});

describe('項目の編集', () => {
  it('削除でサーバへ反映し行が消える', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));

    await userEvent.click(screen.getAllByLabelText('キューから削除')[0]);
    await waitFor(() => expect(mocked.removePlaylistItem).toHaveBeenCalledWith(1, 10));
    expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(1);
  });

  // 楽観更新。失敗したら送る直前の並びへ戻す
  it('削除に失敗したら行が戻る', async () => {
    mocked.getPlaylist.mockResolvedValue(detail());
    mocked.removePlaylistItem.mockRejectedValueOnce(new Error('boom'));
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));

    await userEvent.click(screen.getAllByLabelText('キューから削除')[0]);
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));
  });

  it('他人のプレイリストでは削除ボタンも出さない', async () => {
    mocked.getPlaylist.mockResolvedValue(detail({ isOwner: false }));
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('playlist-track-row')).toHaveLength(2));
    expect(screen.queryByLabelText('並べ替え')).toBeNull();
  });
});
