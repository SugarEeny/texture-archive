import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  subscribePlaylists,
  getPlaylistsState,
  ensurePlaylistsLoaded,
  createPlaylist,
  updatePlaylist,
  deletePlaylist,
  reorderPlaylists
} from '../utils/playlistsStore';
import type { PlaylistDto, PlaylistPatch } from '../types/playlist';

const EMPTY: PlaylistDto[] = [];

/**
 * プレイリストの一覧と CRUD。
 *
 * **取得（ensurePlaylistsLoaded）を発火するのはこのフックだけ**。サイドバーの
 * プレイリスト節が常時マウントされているので、カードメニューや保存ダイアログは
 * 取得済みの値を読むだけでよい。カード1枚ずつが取得を叩く形にすると、仮想リストの
 * マウント／アンマウントのたびに dedup 判定が走り、既存のカードのテスト全部に
 * api モックが必要になる（useContentLists と同じ理由）。
 */
export function usePlaylists() {
  const state = useSyncExternalStore(subscribePlaylists, getPlaylistsState);

  useEffect(() => {
    void ensurePlaylistsLoaded();
  }, []);

  const playlists = state ?? EMPTY;

  /**
   * 自分のものだけ。他人の共有プレイリストは編集できないので、
   * 追加先・上書き先の候補には出さない。参照が毎回変わると渡した先の memo が効かない
   */
  const ownPlaylists = useMemo(() => playlists.filter((p) => p.isOwner), [playlists]);

  const create = useCallback((name: string, icon?: string) => createPlaylist(name, icon), []);
  const update = useCallback((id: number, patch: PlaylistPatch) => updatePlaylist(id, patch), []);
  const remove = useCallback((id: number) => deletePlaylist(id), []);
  const reorder = useCallback((ids: number[]) => reorderPlaylists(ids), []);

  return {
    playlists,
    ownPlaylists,
    /** null = 未取得（スケルトン）。空配列 = 0件（空状態） */
    isLoading: state === null,
    create,
    update,
    remove,
    reorder
  };
}
