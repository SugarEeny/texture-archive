import { useCallback } from 'react';
import { useTagData } from '../contexts/useTagData';
import { invalidateFilterTagData } from './useFilterTagData';
import { invalidateCache } from './useContentsCache';

/**
 * タグを書き換えた後に、クライアント側に散らばったタグのキャッシュをまとめて捨てるフック。
 *
 * タグの統合・分割のような「タグ本体を書き換える」操作は、タグマスタと作品に付いたタグ表示の
 * 両方を一斉に古くする。無効化が片方だけだと「絞り込みドロワーに消したタグが残る」
 * 「作品カードが統合前のタグ名を出し続ける」というリロードでしか直らない壊れ方をするため、
 * 1 回呼べば全経路が新しくなる窓口をここに一本化する。
 *
 * 担当する経路:
 * 1. `TagDataContext`（アプリ全体 Provider）… `refresh()` で再取得
 * 2. `useFilterTagData`（モジュールレベル in-flight キャッシュ）… `invalidateFilterTagData()`
 * 3. `useContentsCache`（作品一覧。カードがタグ名を描画）… `invalidateCache()` で全キー stale 化
 *
 * 含めない経路: `useMasterTags`（マスタ画面のページローカル state）。Context 経由で触れず、
 * `refresh` は呼び出し側のページが持っているため、そちらの責務として残す。
 *
 * 呼ぶ位置: 呼び出し元の `onSuccess()`（= ページ側の refetch）の **後**。先に呼ぶと
 * `invalidateCache()` の通知で `revalidateWindow` が走り、refetch と二重フェッチになる
 * （`docs/lessons.md`「一覧キャッシュは『書き込みの両方向』で無効化する」）。
 */
export function useTagCacheInvalidation(): () => Promise<void> {
  const { refresh } = useTagData();

  return useCallback(async () => {
    // 一覧の再取得（invalidateCache の通知で走る）が新しいタグマスタを見られるよう、
    // Provider の再取得を先に終わらせてから通知する。
    await refresh();
    invalidateFilterTagData();
    invalidateCache();
  }, [refresh]);
}
