import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PlaylistDto } from '../types/playlist';

vi.mock('../services/api', () => ({
  api: {
    getPlaylists: vi.fn(),
    createPlaylist: vi.fn(),
    updatePlaylist: vi.fn(),
    deletePlaylist: vi.fn(),
    reorderPlaylists: vi.fn()
  }
}));

vi.mock('./logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { api } from '../services/api';
import {
  subscribePlaylists,
  getPlaylistsState,
  ensurePlaylistsLoaded,
  createPlaylist,
  updatePlaylist,
  deletePlaylist,
  reorderPlaylists,
  syncPlaylistItemCount,
  invalidatePlaylists,
  resetPlaylistsStoreForTest,
  seedPlaylistsForTest
} from './playlistsStore';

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

beforeEach(() => {
  vi.clearAllMocks();
  resetPlaylistsStoreForTest();
});

describe('取得', () => {
  // null（未取得）と空配列（0件）を区別しないとスケルトンと空状態が出し分けられない
  it('取得前は null、取得後は配列', async () => {
    expect(getPlaylistsState()).toBeNull();
    mocked.getPlaylists.mockResolvedValue([]);
    await ensurePlaylistsLoaded();
    expect(getPlaylistsState()).toEqual([]);
  });

  it('同時に呼んでも通信は1回だけ（in-flight で dedup）', async () => {
    mocked.getPlaylists.mockResolvedValue([pl(1)]);
    await Promise.all([ensurePlaylistsLoaded(), ensurePlaylistsLoaded()]);
    expect(mocked.getPlaylists).toHaveBeenCalledTimes(1);
  });

  it('取得済みなら通信しない', async () => {
    mocked.getPlaylists.mockResolvedValue([pl(1)]);
    await ensurePlaylistsLoaded();
    await ensurePlaylistsLoaded();
    expect(mocked.getPlaylists).toHaveBeenCalledTimes(1);
  });

  // reject した Promise を残すと二度と再試行できなくなる
  it('失敗したら null のまま、次の呼び出しで再試行する', async () => {
    mocked.getPlaylists.mockRejectedValueOnce(new Error('boom'));
    await ensurePlaylistsLoaded();
    expect(getPlaylistsState()).toBeNull();

    mocked.getPlaylists.mockResolvedValue([pl(1)]);
    await ensurePlaylistsLoaded();
    expect(getPlaylistsState()).toHaveLength(1);
  });

  it('購読者へ通知する', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribePlaylists(listener);
    mocked.getPlaylists.mockResolvedValue([]);
    await ensurePlaylistsLoaded();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
});

describe('作成', () => {
  /**
   * id はサーバー採番。仮 id で楽観挿入すると、直後の項目追加が存在しない
   * プレイリストを指してしまう。
   */
  it('楽観挿入せず、成功後に返ってきた行を足す', async () => {
    seedPlaylistsForTest([]);
    let resolve!: (v: PlaylistDto) => void;
    mocked.createPlaylist.mockReturnValue(
      new Promise<PlaylistDto>((r) => {
        resolve = r;
      })
    );

    const promise = createPlaylist('新規');
    expect(getPlaylistsState()).toEqual([]); // まだ増えていない
    resolve(pl(7, { name: '新規' }));
    await promise;
    expect(getPlaylistsState()).toHaveLength(1);
  });

  it('失敗したら null を返し一覧は変わらない', async () => {
    seedPlaylistsForTest([]);
    mocked.createPlaylist.mockRejectedValue(new Error('boom'));
    expect(await createPlaylist('新規')).toBeNull();
    expect(getPlaylistsState()).toEqual([]);
  });
});

describe('更新・削除の楽観更新', () => {
  it('更新はすぐ反映される', async () => {
    seedPlaylistsForTest([pl(1)]);
    mocked.updatePlaylist.mockResolvedValue(pl(1, { name: '改名' }));
    const promise = updatePlaylist(1, { name: '改名' });
    expect(getPlaylistsState()![0].name).toBe('改名'); // 通信を待たずに反映
    await promise;
  });

  // 巻き戻しは「その操作の逆適用」。連打・複数タブ前提なので、失敗した操作の
  // 待ち時間中に成功した別の操作まで巻き戻してはいけない
  it('更新に失敗したら元の値へ戻す', async () => {
    seedPlaylistsForTest([pl(1, { name: '元' })]);
    mocked.updatePlaylist.mockRejectedValue(new Error('boom'));
    expect(await updatePlaylist(1, { name: '改名' })).toBe(false);
    expect(getPlaylistsState()![0].name).toBe('元');
  });

  it('削除はすぐ消え、失敗したら戻る', async () => {
    seedPlaylistsForTest([pl(1), pl(2)]);
    mocked.deletePlaylist.mockRejectedValue(new Error('boom'));
    const promise = deletePlaylist(1);
    expect(getPlaylistsState()).toHaveLength(1);
    expect(await promise).toBe(false);
    expect(getPlaylistsState()!.map((p) => p.id)).toEqual([1, 2]);
  });

  it('未取得なら何もしない', async () => {
    expect(await updatePlaylist(1, { name: 'x' })).toBe(false);
    expect(mocked.updatePlaylist).not.toHaveBeenCalled();
  });
});

describe('並べ替え', () => {
  it('すぐ並び替わり、失敗したら元の並びへ戻る', async () => {
    seedPlaylistsForTest([pl(1), pl(2), pl(3)]);
    mocked.reorderPlaylists.mockRejectedValue(new Error('boom'));
    const promise = reorderPlaylists([3, 1, 2]);
    expect(getPlaylistsState()!.map((p) => p.id)).toEqual([3, 1, 2]);
    await promise;
    expect(getPlaylistsState()!.map((p) => p.id)).toEqual([1, 2, 3]);
  });
});

describe('件数の同期', () => {
  it('詳細で足し引きした件数をサイドバーへ反映する', () => {
    seedPlaylistsForTest([pl(1, { itemCount: 0 })]);
    syncPlaylistItemCount(1, 5);
    expect(getPlaylistsState()![0].itemCount).toBe(5);
  });

  it('未取得なら何もしない（通知もしない）', () => {
    const listener = vi.fn();
    subscribePlaylists(listener);
    syncPlaylistItemCount(1, 5);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('invalidatePlaylists', () => {
  /**
   * ログアウトはページリロードを伴わない。無効化しないと、同じタブで別ユーザーが
   * ログインした時に前ユーザーのプレイリストがサイドバーに残る。
   */
  it('未取得へ戻して再取得できるようにする', async () => {
    seedPlaylistsForTest([pl(1)]);
    invalidatePlaylists();
    expect(getPlaylistsState()).toBeNull();

    mocked.getPlaylists.mockResolvedValue([pl(2)]);
    await ensurePlaylistsLoaded();
    expect(getPlaylistsState()!.map((p) => p.id)).toEqual([2]);
  });
});
