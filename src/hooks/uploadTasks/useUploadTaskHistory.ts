import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadTasksApi } from '../../services/api/uploadTasksApi';
import { logger } from '../../utils/logger';
import type {
  UploadTaskCounts,
  UploadTaskDto,
  UploadTaskResult
} from '../../../server/helpers/uploadTasks/uploadTaskTypes';

export const UPLOAD_TASK_HISTORY_PAGE_SIZE = 50;

const EMPTY_COUNTS: UploadTaskCounts = { all: 0, completed: 0, failed: 0, cancelled: 0 };

interface Loaded {
  /** どの絞り込みで取った結果か。今の絞り込みと違えば「読み込み中」として空を返す */
  key: string;
  tasks: UploadTaskDto[];
  nextCursor: string | null;
  counts: UploadTaskCounts;
  total: number;
  error: string | null;
}

export interface UseUploadTaskHistoryResult {
  tasks: UploadTaskDto[];
  counts: UploadTaskCounts;
  total: number;
  /** 1 ページ目を読み込み中（絞り込みを変えた直後を含む） */
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  loadMore: () => void;
  /** 1 ページ目から取り直す（一覧は置き換わるまで残す） */
  reload: () => void;
}

/**
 * アップロードの履歴（終わったタスク）。結果フィルタ・ユーザーを変えると 1 ページ目からやり直し、
 * loadMore で続きを継ぎ足す。絞り込みを変えた後に古い絞り込みの応答が届いても捨てる。
 */
export function useUploadTaskHistory(
  result: UploadTaskResult,
  userId: string | undefined
): UseUploadTaskHistoryResult {
  const key = `${result}|${userId ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  // 応答を受け入れてよい世代。絞り込み・取り直しのたびに進め、古い応答を捨てる
  const generationRef = useRef(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const generation = ++generationRef.current;
    loadingMoreRef.current = false;
    const run = async () => {
      try {
        const res = await uploadTasksApi.listUploadTasks({
          scope: 'history',
          result,
          userId,
          limit: UPLOAD_TASK_HISTORY_PAGE_SIZE
        });
        if (generation !== generationRef.current) return;
        setIsLoadingMore(false);
        setLoaded({
          key,
          tasks: res.tasks,
          nextCursor: res.nextCursor,
          counts: res.counts,
          total: res.total,
          error: null
        });
      } catch (err) {
        if (generation !== generationRef.current) return;
        logger.warn('uploadTasks', '履歴の取得に失敗しました', { error: String(err) });
        setIsLoadingMore(false);
        setLoaded({
          key,
          tasks: [],
          nextCursor: null,
          counts: EMPTY_COUNTS,
          total: 0,
          error: err instanceof Error ? err.message : '履歴の取得に失敗しました'
        });
      }
    };
    void run();
  }, [key, result, userId, reloadToken]);

  const current = loaded?.key === key ? loaded : null;
  const nextCursor = current?.nextCursor ?? null;

  const loadMore = useCallback(() => {
    if (!nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    const generation = generationRef.current;
    const run = async () => {
      try {
        const res = await uploadTasksApi.listUploadTasks({
          scope: 'history',
          result,
          userId,
          cursor: nextCursor,
          limit: UPLOAD_TASK_HISTORY_PAGE_SIZE
        });
        if (generation !== generationRef.current) return;
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
        setLoaded((prev) =>
          prev && prev.key === key
            ? {
                ...prev,
                tasks: [...prev.tasks, ...res.tasks],
                nextCursor: res.nextCursor,
                counts: res.counts,
                total: res.total
              }
            : prev
        );
      } catch (err) {
        if (generation !== generationRef.current) return;
        logger.warn('uploadTasks', '履歴の続きの取得に失敗しました', { error: String(err) });
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
        // 続きだけの失敗は一覧を消さず、カーソルを残して次のスクロールで再試行させる
      }
    };
    void run();
  }, [nextCursor, result, userId, key]);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  return {
    tasks: current?.tasks ?? [],
    counts: current?.counts ?? loaded?.counts ?? EMPTY_COUNTS,
    total: current?.total ?? 0,
    isLoading: current === null,
    isLoadingMore,
    hasMore: nextCursor !== null,
    error: current?.error ?? null,
    loadMore,
    reload
  };
}
