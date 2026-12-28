import { useCallback, useRef, useState } from 'react';
import { api } from '../../../services/api';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import type {
  ConfirmAllTarget,
  PublisherSelection
} from '../../../utils/publishers/publisherInboxView';
import { logger } from '../../../utils/logger';

interface Params {
  selectionOf: (item: PublisherInboxItem) => PublisherSelection | null;
  /** 一覧の取り直し（確定した後） */
  reload: () => void;
  /** 確定した件数を呼び出し側へ（サイドバーの件数などを更新する） */
  onConfirmed: (count: number) => void;
}

/** 隠した時点の「覚えた対応の id」（未確定は null）。取り直しで変わったら再び見せる */
const rememberedIdOf = (item: PublisherInboxItem) => item.remembered?.id ?? null;

/**
 * パブリッシャーの対応の確定（1 行 / まとめて）。
 * - 成功した行は隠し（`isHidden`）、一覧を取り直す。隠しは「隠した時点の覚えた対応」と組で持つので、
 *   取り直しで覚えた対応が変われば effect なしで見えるようになる。
 * - まとめて確定は直列で、`progress` を k / n で出す。失敗は行のエラーにして続け、
 *   取り直しと件数の通知は最後に 1 回だけ。
 * - 実行中（行単位・まとめて）は二重に押せない。確定済みの行は選択が覚えた対応と違うときだけ確定できる。
 */
export function usePublisherConfirm({ selectionOf, reload, onConfirmed }: Params) {
  const [hidden, setHidden] = useState<Readonly<Record<number, number | null>>>({});
  const [errors, setErrors] = useState<Readonly<Record<number, string>>>({});
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const runningRef = useRef(false);

  const setError = useCallback((profileId: number, message: string | null) => {
    setErrors((prev) => {
      if (message === null) {
        if (!(profileId in prev)) return prev;
        const { [profileId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [profileId]: message };
    });
  }, []);

  /** 1 件を送る。成功は true、失敗は行のエラーにして false */
  const send = useCallback(
    async (item: PublisherInboxItem, publisherId: number): Promise<boolean> => {
      try {
        await api.rememberSitePublisher({
          platformId: item.platformId,
          publisherExternalId: item.externalId,
          publisherId
        });
        setHidden((prev) => ({ ...prev, [item.profileId]: rememberedIdOf(item) }));
        setError(item.profileId, null);
        return true;
      } catch (e) {
        logger.warn('inbox/publishers', 'パブリッシャーの対応を確定できませんでした', { e });
        setError(
          item.profileId,
          e instanceof Error ? e.message : 'パブリッシャーの対応を確定できませんでした'
        );
        return false;
      }
    },
    [setError]
  );

  const isPending = useCallback(
    (item: PublisherInboxItem) => pendingIds.has(item.profileId),
    [pendingIds]
  );
  const isHidden = useCallback(
    (item: PublisherInboxItem) =>
      item.profileId in hidden && hidden[item.profileId] === rememberedIdOf(item),
    [hidden]
  );
  const errorOf = useCallback(
    (item: PublisherInboxItem) => errors[item.profileId] ?? null,
    [errors]
  );

  const canConfirm = useCallback(
    (item: PublisherInboxItem) => {
      if (isRunningAll || pendingIds.has(item.profileId)) return false;
      const s = selectionOf(item);
      return s !== null && item.remembered?.id !== s.id;
    },
    [isRunningAll, pendingIds, selectionOf]
  );

  const confirm = useCallback(
    async (item: PublisherInboxItem) => {
      const s = selectionOf(item);
      if (s === null || !canConfirm(item) || runningRef.current) return;
      setPendingIds((prev) => new Set(prev).add(item.profileId));
      try {
        if (await send(item, s.id)) {
          reload();
          onConfirmed(1);
        }
      } finally {
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.profileId);
          return next;
        });
      }
    },
    [selectionOf, canConfirm, send, reload, onConfirmed]
  );

  const confirmAll = useCallback(
    async (targets: ConfirmAllTarget[]) => {
      if (runningRef.current || targets.length === 0) return;
      runningRef.current = true;
      setIsRunningAll(true);
      setProgress({ done: 0, total: targets.length });
      let succeeded = 0;
      try {
        for (const [i, t] of targets.entries()) {
          if (await send(t.item, t.publisherId)) succeeded += 1;
          setProgress({ done: i + 1, total: targets.length });
        }
      } finally {
        // 取り直しと件数の通知は最後に 1 回だけ
        if (succeeded > 0) {
          reload();
          onConfirmed(succeeded);
        }
        runningRef.current = false;
        setIsRunningAll(false);
        setProgress(null);
      }
    },
    [send, reload, onConfirmed]
  );

  return {
    isHidden,
    canConfirm,
    isPending,
    errorOf,
    isRunningAll,
    progress,
    confirm,
    confirmAll
  };
}
