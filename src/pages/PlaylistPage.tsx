import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ListPlus, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { getViewIcon } from '@/utils/viewIcons';
import { PlaylistTrackList } from '@/components/playlist/PlaylistTrackList';
import { api } from '@/services/api';
import { logger } from '@/utils/logger';
import { buildQueueFromPlaylist } from '@/utils/playQueueBuild';
import { withItemMoved, withItemRemoved } from '@/utils/playlistsState';
import { syncPlaylistItemCount } from '@/utils/playlistsStore';
import { usePlayQueueActions } from '@/hooks/usePlayQueueActions';
import { queueRowId } from '@/utils/audioQueue';
import type { PlaylistDetail, PlaylistItemDto } from '@/types/playlist';

/**
 * プレイリスト（保存された再生キュー）の中身。
 *
 * 詳細は items（並び）と contents（作品情報）を分けて受け取り、
 * `buildQueueFromPlaylist` が突き合わせてキュー項目へ変換する。作品側のファイルが
 * 増減して fileIndex の指し先が動いていたら fileName で引き直し、それでも見つからない
 * 項目は「欠番」として残す（黙って消すと何が入っていたか分からなくなる）。
 *
 * 再生・項目編集の配線は次のコミットで足す。ここは表示までを担う。
 */
export default function PlaylistPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const playlistId = Number(id);

  /** 取得結果。**どの id のものか**を持たせて、遷移直後に前のプレイリストを出さない */
  const [loaded, setLoaded] = useState<{
    id: number;
    detail: PlaylistDetail | null;
    error: string | null;
  } | null>(null);
  const [items, setItems] = useState<PlaylistItemDto[]>([]);

  const invalidId = !Number.isInteger(playlistId) || playlistId <= 0;

  useEffect(() => {
    if (invalidId) return;
    let cancelled = false;
    api
      .getPlaylist(playlistId)
      .then((d) => {
        if (cancelled) return;
        setLoaded({ id: playlistId, detail: d, error: null });
        setItems(d.items);
      })
      .catch((e) => {
        if (cancelled) return;
        logger.error('PlaylistPage', 'プレイリストの取得に失敗しました', e);
        setLoaded({ id: playlistId, detail: null, error: 'プレイリストが見つかりません' });
      });
    return () => {
      cancelled = true;
    };
  }, [playlistId, invalidId]);

  // ローディングは state を持たず導出する（effect 内の同期 setState は
  // react-hooks/set-state-in-effect が error にする）
  const current = loaded?.id === playlistId ? loaded : null;
  const isLoading = !invalidId && current === null;
  const detail = current?.detail ?? null;
  const error = invalidId ? 'プレイリストが見つかりません' : (current?.error ?? null);

  const built = useMemo(
    () => buildQueueFromPlaylist(items, detail?.contents ?? []),
    [items, detail?.contents]
  );

  const canEdit = detail?.isOwner === true;
  const { play, enqueue, canPlay, currentKey } = usePlayQueueActions();

  // 鳴っている項目がこのプレイリストの何行目か。別のキューを鳴らしていれば -1
  const currentIndex = useMemo(
    () => (currentKey == null ? -1 : built.queue.findIndex((i) => queueRowId(i) === currentKey)),
    [currentKey, built.queue]
  );

  /**
   * 並べ替え。**先に画面へ反映してからサーバへ送る**（楽観更新）。
   * 失敗したら取得し直さず元へ戻す — 巻き戻しの途中で別の並べ替えが成功していると
   * それも消してしまうため、逆適用ではなく「送る直前の並び」へ戻す。
   */
  const handleReorder = useCallback(
    (from: number, to: number) => {
      setItems((prev) => {
        const next = withItemMoved(prev, from, to);
        if (next === prev) return prev;
        void api
          .reorderPlaylistItems(
            playlistId,
            next.map((i) => i.id)
          )
          .catch((e) => {
            logger.error('PlaylistPage', '並び順の保存に失敗しました', e);
            setItems(prev);
          });
        return next;
      });
    },
    [playlistId]
  );

  const handleRemove = useCallback(
    (index: number) => {
      setItems((prev) => {
        const target = prev[index];
        if (!target) return prev;
        void api.removePlaylistItem(playlistId, target.id).catch((e) => {
          logger.error('PlaylistPage', 'プレイリストからの削除に失敗しました', e);
          setItems(prev);
        });
        return withItemRemoved(prev, target.id);
      });
    },
    [playlistId]
  );

  /** 行クリック。**その位置から**再生する（playContent と違い先頭作品で照合しない） */
  const handlePlayAt = useCallback(
    (index: number) => play(built.queue, index),
    [play, built.queue]
  );

  // 詳細で足し引きした件数をサイドバーの表示へ合わせる
  useEffect(() => {
    if (detail) syncPlaylistItemCount(detail.id, items.length);
  }, [detail, items.length]);

  if (isLoading) {
    return <div className='p-8 text-sm text-muted-foreground'>読み込み中...</div>;
  }
  if (error || !detail) {
    return (
      <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
        <p className='py-16 text-center text-sm text-muted-foreground'>
          {error ?? 'プレイリストが見つかりません'}
        </p>
      </div>
    );
  }

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-6xl flex-col'>
        <header className='flex items-center gap-3 pb-4'>
          <span className='shrink-0 text-muted-foreground'>
            {createElement(getViewIcon(detail.icon), { size: 20 })}
          </span>
          <h1 className='min-w-0 flex-1 truncate text-xl font-semibold'>{detail.name}</h1>
          <span className='shrink-0 text-xs text-muted-foreground'>
            {items.length} トラック
            {built.missingCount > 0 && ` / 欠番 ${built.missingCount}`}
          </span>
          {!detail.isOwner && (
            <span className='shrink-0 text-xs text-muted-foreground/70'>{detail.ownerName}</span>
          )}
          {canPlay && built.queue.length > 0 && (
            <>
              <Button
                variant='secondary'
                size='sm'
                className='shrink-0 gap-1.5'
                onClick={() => play(built.queue, 0)}
              >
                <Play size={14} />
                再生
              </Button>
              <Button
                variant='outline'
                size='sm'
                className='shrink-0 gap-1.5'
                onClick={() => enqueue(built.queue)}
              >
                <ListPlus size={14} />
                キューに追加
              </Button>
            </>
          )}
        </header>

        <div className='min-h-0 flex-1 overflow-y-auto'>
          <PlaylistTrackList
            queue={built.queue}
            currentIndex={currentIndex}
            canEdit={canEdit}
            onPlayAt={handlePlayAt}
            onRemove={handleRemove}
            onReorder={handleReorder}
            onAddFromContents={() => navigate('/contents')}
          />
        </div>
      </div>
    </div>
  );
}
