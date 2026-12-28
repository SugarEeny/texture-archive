import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlaylistDto } from '../../types/playlist';

vi.mock('../../services/api', () => ({
  api: {
    getPlaylists: vi.fn().mockResolvedValue([]),
    replacePlaylistItems: vi.fn().mockResolvedValue({ itemCount: 2 })
  }
}));

import { api } from '../../services/api';
import { SaveQueueButton } from './SaveQueueButton';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../test-utils/mockAudioQueue';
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

function renderButton(queue = [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)]) {
  return render(
    <MockAudioProviders queue={createMockAudioQueueValue({ queue })}>
      <SaveQueueButton />
    </MockAudioProviders>
  );
}

const user = () => userEvent.setup({ pointerEventsCheck: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  resetPlaylistsStoreForTest();
  resetPlaylistDialogForTest();
  mocked.getPlaylists.mockResolvedValue([]);
});

describe('SaveQueueButton', () => {
  it('キューが空なら出さない', () => {
    renderButton([]);
    expect(screen.queryByLabelText('プレイリストとして保存')).toBeNull();
  });

  it('新しいプレイリストとして保存すると作成ダイアログへ項目を渡す', async () => {
    renderButton();
    await user().click(screen.getByLabelText('プレイリストとして保存'));
    await user().click(screen.getByText('新しいプレイリストとして保存'));

    const state = getPlaylistDialogState();
    expect(state.mode).toBe('create');
    if (state.mode === 'create') {
      expect(state.items).toEqual([
        { contentId: 7, fileIndex: 0, fileName: '7-0.mp3' },
        { contentId: 7, fileIndex: 1, fileName: '7-1.mp3' }
      ]);
    }
  });

  it('既存に上書きすると全置換 API を呼ぶ', async () => {
    seedPlaylistsForTest([pl(1, { name: '通勤用' })]);
    renderButton();
    await user().click(screen.getByLabelText('プレイリストとして保存'));
    await user().click(screen.getByText('通勤用'));

    await waitFor(() =>
      expect(mocked.replacePlaylistItems).toHaveBeenCalledWith(1, [
        { contentId: 7, fileIndex: 0, fileName: '7-0.mp3' },
        { contentId: 7, fileIndex: 1, fileName: '7-1.mp3' }
      ])
    );
  });

  // 他人の共有プレイリストは編集できない（サーバも 403/404 で弾く）
  it('上書き候補に他人のプレイリストを出さない', async () => {
    seedPlaylistsForTest([
      pl(1, { name: '自分の' }),
      pl(2, { name: '他人の', isOwner: false, ownerName: 'ほか' })
    ]);
    renderButton();
    await user().click(screen.getByLabelText('プレイリストとして保存'));
    expect(screen.getByText('自分の')).toBeInTheDocument();
    expect(screen.queryByText('他人の')).toBeNull();
  });

  it('1つも自分のプレイリストが無ければ上書きの節を出さない', async () => {
    renderButton();
    await user().click(screen.getByLabelText('プレイリストとして保存'));
    expect(screen.queryByText('既存に上書き')).toBeNull();
  });

  /**
   * 保存はスナップショット（一方向コピー）。**欠番も落とさない** —
   * 欠番は保存時の contentId + fileIndex + fileName を持っており、作品側が戻れば
   * また引き直せる。ここで捨てると二度と戻らない。
   */
  it('欠番も保存対象に含める', async () => {
    seedPlaylistsForTest([pl(1)]);
    renderButton([createMockAudioQueueItem(9, 3, { missing: true, fileName: '消えた.mp3' })]);
    await user().click(screen.getByLabelText('プレイリストとして保存'));
    await user().click(screen.getByText('リスト1'));

    await waitFor(() =>
      expect(mocked.replacePlaylistItems).toHaveBeenCalledWith(1, [
        { contentId: 9, fileIndex: 3, fileName: '消えた.mp3' }
      ])
    );
  });
});
