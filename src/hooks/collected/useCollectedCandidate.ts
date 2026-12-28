import { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { CollectedItem, CollectedResolved } from '../../services/api/inboxApi';
import type { PlatformType } from '../../services/api/types';
import { isCollectedPickableFor } from '../../utils/collected/collectedRoutes';
import { logger } from '../../utils/logger';

const MOD = 'collected/candidate';
/** ピッカーに出す未紐付け採録の上限。これを超える分は題名の絞り込みでも届かない（注記を出す） */
export const COLLECTED_PICKER_PAGE_SIZE = 100;

export interface CollectedCandidateParams {
  /** `?collected=` で指定された採録。あればこれが最優先 */
  collectedId: number | null;
  /** 編集ページ: 作品の鍵。collectedId が無いときに同じ鍵の採録を自動で当てる */
  contentKey?: { platformId: number; externalId: string } | null;
  /** 編集ページだけ渡す（resolved に引き取り可否と記事の有無を付けてもらう） */
  contentId?: number;
  /** ページの種別。ピッカーの一覧をこれで濾す（null なら濾さない） */
  platformType: PlatformType | null;
  /** `/master-data` の platforms（id は文字列）。採録の platformId → 種別の解決に使う */
  platforms: readonly { id: string; type: PlatformType }[];
  /** false のあいだは何も取得しない（編集ページは「採録から取り込む」を押すまで false） */
  enabled: boolean;
}

interface Loaded {
  key: string;
  candidate: CollectedResolved | null;
  /** 鍵指定で 0 件だった。自動では当てられないので人に選ばせる */
  noKeyMatch: boolean;
}

/** 何を取りに行くか。変わったときだけ取得し直す（読み込み中は「この鍵の結果がまだ無い」で表す） */
function requestKeyOf(p: CollectedCandidateParams): string | null {
  if (!p.enabled) return null;
  if (p.collectedId !== null) return `id:${p.collectedId}`;
  if (p.contentKey) return `key:${p.contentKey.platformId}\0${p.contentKey.externalId}`;
  return null;
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * 取り込みの候補になる採録（resolved）を用意する。
 *
 * ① collectedId があれば resolved を取得 ② 無くて鍵があれば一覧で 1 件当てて resolved
 * ③ 当たらなければピッカーを開き、未紐付け一覧（最新 100 件、種別で濾す）から人に選ばせる。
 * 読み込み中フラグは effect で立てず「要求した鍵の結果がまだ無い」から導く（set-state-in-effect を避ける）
 */
export function useCollectedCandidate(params: CollectedCandidateParams) {
  const { collectedId, contentKey, contentId, platformType, platforms } = params;
  const requestKey = requestKeyOf(params);
  const keyPlatformId = contentKey?.platformId;
  const keyExternalId = contentKey?.externalId;

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [picked, setPicked] = useState<CollectedResolved | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [unlinked, setUnlinked] = useState<CollectedItem[] | null>(null);
  const [unlinkedError, setUnlinkedError] = useState<string | null>(null);

  useEffect(() => {
    if (requestKey === null) return;
    let cancelled = false;
    const load = async (): Promise<Loaded> => {
      if (collectedId !== null) {
        const candidate = await api.getCollectedResolved(collectedId, contentId);
        return { key: requestKey, candidate, noKeyMatch: false };
      }
      if (keyPlatformId === undefined || keyExternalId === undefined) {
        return { key: requestKey, candidate: null, noKeyMatch: false };
      }
      const list = await api.getCollectedList({
        platformId: keyPlatformId,
        externalId: keyExternalId,
        pageSize: 1
      });
      const hit = list.items[0];
      if (!hit) return { key: requestKey, candidate: null, noKeyMatch: true };
      const candidate = await api.getCollectedResolved(hit.id, contentId);
      return { key: requestKey, candidate, noKeyMatch: false };
    };
    load()
      .then((result) => {
        if (cancelled) return;
        setLoaded(result);
        if (result.noKeyMatch) setPickerOpen(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '採録の候補の取得に失敗', err, { requestKey });
        setFailure({ key: requestKey, message: messageOf(err, '採録の取得に失敗しました') });
      });
    return () => {
      cancelled = true;
    };
  }, [requestKey, collectedId, keyPlatformId, keyExternalId, contentId]);

  // ピッカーを開いたときだけ一覧を取る。閉じて開き直しても取り直さない（reload で捨てる）
  useEffect(() => {
    if (!pickerOpen || unlinked !== null) return;
    let cancelled = false;
    api
      .getCollectedList({ linked: false, pageSize: COLLECTED_PICKER_PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        setUnlinked(
          res.items.filter(
            (item) => platformType === null || isCollectedPickableFor(platformType, item, platforms)
          )
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error(MOD, '未紐付けの採録一覧の取得に失敗', err);
        setUnlinkedError(messageOf(err, '採録一覧の取得に失敗しました'));
      });
    return () => {
      cancelled = true;
    };
  }, [pickerOpen, unlinked, platformType, platforms]);

  const openPicker = useCallback(() => setPickerOpen(true), []);
  const closePicker = useCallback(() => setPickerOpen(false), []);

  const pick = useCallback(
    async (id: number) => {
      setPicking(true);
      setPickError(null);
      try {
        setPicked(await api.getCollectedResolved(id, contentId));
        setPickerOpen(false);
      } catch (err) {
        logger.error(MOD, '選んだ採録の取得に失敗', err, { id });
        setPickError(messageOf(err, '採録の取得に失敗しました'));
      } finally {
        setPicking(false);
      }
    },
    [contentId]
  );

  /** 保存後 / 解除で候補を手放す。次に同じ鍵を要求されても取り直さない */
  const clearCandidate = useCallback(() => {
    setPicked(null);
    setLoaded((prev) =>
      prev && prev.key === requestKey ? { ...prev, candidate: null, noKeyMatch: false } : prev
    );
  }, [requestKey]);

  /** 要求をやり直す（編集ページで「採録から取り込む」を押し直したとき） */
  const reload = useCallback(() => {
    setLoaded(null);
    setFailure(null);
    setPicked(null);
    setUnlinked(null);
  }, []);

  const loadedForRequest = loaded?.key === requestKey ? loaded : null;
  const failedForRequest = failure?.key === requestKey ? failure : null;

  return {
    candidate: picked ?? loadedForRequest?.candidate ?? null,
    isLoading:
      picking || (requestKey !== null && loadedForRequest === null && failedForRequest === null),
    error: pickError ?? failedForRequest?.message ?? unlinkedError,
    noKeyMatch: picked === null && (loadedForRequest?.noKeyMatch ?? false),
    pickerOpen,
    openPicker,
    closePicker,
    pick,
    unlinked,
    clearCandidate,
    reload
  };
}
