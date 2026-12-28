import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { api } from '../../services/api';
import { ApiError } from '../../services/apiFetch';
import type { CollectedFileSetGroup } from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedItem } from '../../services/api/inboxApi';
import type { CollectedFilesDetail } from '../../services/api/inboxFilesApi';
import {
  buildFileSetGroupViews,
  collectedFileSetFetchKey,
  isStillReceivingByKind,
  type FileSetGroupView
} from '../../utils/collected/collectedFileSetGroupView';
// server/helpers 配下は Prisma 非依存の型ファイルなので写さず import する
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { logger } from '../../utils/logger';

const MOD = 'inbox/collectedFileSets';
/** 通信中（`pending.active`）の間だけ進捗バーのために詳細を取り寄せる間隔 */
export const PENDING_POLL_MS = 2_000;
const EMPTY_GROUPS: CollectedFileSetGroup[] = [];

/** 種類ごとのブロックに渡す値。削除が対象にする完了済み束の id を添える（view には含まれない） */
export interface FileSetGroupBlock extends FileSetGroupView {
  completeSetId: number | null;
}

interface UseCollectedFileSetsResult {
  detail: CollectedFilesDetail | null;
  isLoading: boolean;
  /** 取得の失敗（fetch 自体が reject）。`view` はこの間 summary だけの暫定表示のまま */
  error: string | null;
  /** 種類ごとのブロック（一覧の群の順 = 表示の順）。束が無ければ空 */
  groups: FileSetGroupBlock[];
  /** 削除・破棄のどちらかが進行中 */
  busy: boolean;
  /** 直前の削除・破棄の失敗 */
  opError: string | null;
  /** 完了済み束を1つ捨てる */
  deleteComplete: (setId: number) => Promise<void>;
  /** 受信途中の束を破棄する（kind 無しは全種類） */
  discardPending: (kind?: CollectedFileKind) => Promise<void>;
}

/**
 * 右パネル「作品ファイル」節の詳細取得と、削除・破棄。
 *
 * `item.fileSetGroups`（一覧と同じ要約）に束が 1 つも無ければ `GET /files` を
 * 叩かない（`detail` は null のまま。`groups` の view は summary だけで
 * 暫定表示を組む）。
 *
 * **`isLoading` は state ではなく「要求した鍵」と「結果の鍵」の不一致から導出する**
 * （`docs/lessons.md`「子の effect は親の『読み込み中』より先に走る」の節）。鍵が変わった
 * レンダーで即 true になり、古い鍵の応答は cancelled で捨てる（`useContentDetail` と同じ形）。
 *
 * 削除・破棄は成功後に `onChanged(id)` を呼ぶだけで、一覧の更新は呼び出し側（InboxPage）が持つ
 * （このフックは一覧を触らない）。完了済み束の削除が 409（束が既に入れ替わっている）で
 * 失敗したときも、呼び出し側に最新を取り直させるため `onChanged(id)` を呼ぶ
 *
 * **どれかの種類が通信中（`pending.active`）の間は、進捗バーのため `PENDING_POLL_MS`（2秒）
 * おきに詳細を取り寄せる。** 取り寄せた結果、束が消えた・通信が止まった・入れ替わったと
 * 分かった時点でも `onChanged(id)` を呼ぶ（左の一覧の行と食い違わせない）
 */
export function useCollectedFileSets(
  item: CollectedItem | null,
  onChanged: (id: number) => void
): UseCollectedFileSetsResult {
  const id = item?.id ?? null;
  const summaryGroups = item?.fileSetGroups ?? EMPTY_GROUPS;
  const key = id === null ? null : collectedFileSetFetchKey(id, summaryGroups);

  const [loaded, setLoaded] = useState<{ key: string; detail: CollectedFilesDetail } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [opFailure, setOpFailure] = useState<{ id: number; message: string } | null>(null);

  useEffect(() => {
    if (key === null || id === null) return;
    let cancelled = false;
    api
      .getCollectedFiles(id)
      .then((detail) => {
        if (cancelled) return;
        setLoaded({ key, detail });
        setFailure(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '作品ファイルの取得に失敗', err, { id });
        setFailure({
          key,
          message:
            err instanceof Error && err.message ? err.message : '作品ファイルの取得に失敗しました'
        });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key に id / setId / imported.at を畳み込み済み
  }, [key]);

  // 通信中（`pending.active`）の間だけ、進捗バーのために詳細を `PENDING_POLL_MS` おきに
  // 取り寄せる。visibilitychange のガードは `useCollectedList.ts`（U-A）と同じ形（背面タブでは
  // 止め、復帰で1回即時実行してから再開する）。`pollPendingDetail` は `useEffectEvent` で
  // 最新の id / key / item / onChanged を読む — これらを依存配列に入れると（特に onChanged は
  // 呼び出し側で毎レンダー新しい関数になる）2秒ごとの interval がレンダーのたびに再構築されてしまう
  const isPollingActive = id !== null && summaryGroups.some((g) => g.pending?.active === true);

  const pollPendingDetail = useEffectEvent((isCurrent: () => boolean, stop: () => void) => {
    if (id === null || key === null) return;
    const pollKey = key;
    const startingGroups = item?.fileSetGroups ?? EMPTY_GROUPS;
    api
      .getCollectedFiles(id)
      .then((freshDetail) => {
        if (!isCurrent()) return;
        setLoaded({ key: pollKey, detail: freshDetail });
        setFailure(null);

        // 束の状態が変わった（消えた＝完了 / 通信が止まった / 入れ替わった）と分かったら、
        // 左の一覧との食い違いを出さないよう呼び出し側に取り直させる。このポーリング自体も止める
        // （プロパティの更新を待たず、分かった時点で即止める）
        // 通信中だった種類が全部、同じ束のまま通信中なら続ける（判定は純関数側）
        const stillReceiving = isStillReceivingByKind(startingGroups, freshDetail);
        if (!stillReceiving) {
          stop();
          onChanged(id);
        }
      })
      .catch((err: unknown) => {
        if (isCurrent()) logger.warn(MOD, '受信中の作品ファイルの再取得に失敗', { id, err });
      });
  });

  useEffect(() => {
    if (!isPollingActive) return;
    let cancelled = false;
    const isCurrent = () => !cancelled;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (timer !== null) return;
      timer = setInterval(() => pollPendingDetail(isCurrent, stop), PENDING_POLL_MS);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stop();
        return;
      }
      pollPendingDetail(isCurrent, stop);
      start();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [id, isPollingActive]);

  const matchesCurrent = key !== null && loaded !== null && loaded.key === key;
  const detail = matchesCurrent ? loaded.detail : null;
  const failureMatches = key !== null && failure !== null && failure.key === key;
  const error = failureMatches ? failure.message : null;
  const isLoading = key !== null && !matchesCurrent && !failureMatches;

  const groups = buildFileSetGroupViews(detail, summaryGroups, new Date()).map((g, i) => ({
    ...g,
    completeSetId: summaryGroups[i].complete?.setId ?? null
  }));
  const opError = id !== null && opFailure?.id === id ? opFailure.message : null;

  const deleteComplete = useCallback(
    async (setId: number) => {
      if (id === null) return;
      setBusy(true);
      try {
        await api.deleteCollectedFiles(id, setId);
        setOpFailure(null);
        onChanged(id);
      } catch (err) {
        logger.error(MOD, '作品ファイルの削除に失敗', err, { id, setId });
        setOpFailure({
          id,
          message:
            err instanceof Error && err.message ? err.message : '作品ファイルの削除に失敗しました'
        });
        // 409 = 消そうとした束が既に入れ替わっている。呼び出し側に最新を取り直させる
        if (err instanceof ApiError && err.status === 409) onChanged(id);
      } finally {
        setBusy(false);
      }
    },
    [id, onChanged]
  );

  const discardPending = useCallback(
    async (kind?: CollectedFileKind) => {
      if (id === null) return;
      setBusy(true);
      try {
        await api.discardCollectedPendingFiles(id, kind);
        setOpFailure(null);
        onChanged(id);
      } catch (err) {
        logger.error(MOD, '受信途中の作品ファイルの破棄に失敗', err, { id, kind });
        setOpFailure({
          id,
          message:
            err instanceof Error && err.message
              ? err.message
              : '受信途中の作品ファイルの破棄に失敗しました'
        });
      } finally {
        setBusy(false);
      }
    },
    [id, onChanged]
  );

  return { detail, isLoading, error, groups, busy, opError, deleteComplete, discardPending };
}
