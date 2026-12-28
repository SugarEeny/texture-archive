/**
 * 責務: 取り込み一覧が「他人の変更で古くなったかも」を判定し、帯の文言を返す
 * 利用元: InboxStaleBanner
 * 依存: useServerEvent / clientId / eventOrigin / listStaleness
 * 注意: 件数ストアには依存しない。count（表示中の件数と、今の絞り込みでの件数を問い合わせる probe）を
 *       渡された一覧だけ、他人の合図で probe して N = probe の結果 − 最初の合図の時点の displayed を固定する。
 *       N > 0 なら「新しく N 件」、それ以外・probe 失敗・count 無しは「一覧が更新されています」。
 *       stale 中の合図は probe し直す（基準の displayed は最初のまま）。
 *       resetKey の変化（絞り込みの変更）と markFresh は世代を進め、古い probe の結果は捨てる。
 *       dispatch / setState は購読コールバックの中だけで行う（effect 本体で同期 setState しない）。
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useServerEvent } from '../useServerEvents';
import { getClientId } from '../../utils/clientId';
import { isOwnOnlyEvent } from '../../utils/serverEvents/eventOrigin';
import {
  FRESH_LIST_STALENESS,
  listStalenessReducer,
  staleMessageParts,
  type ListStaleness
} from '../../utils/inbox/listStaleness';

export interface InboxListCount {
  /** いま画面に出ている件数（list.total） */
  displayed: number;
  /** 今の絞り込みでの件数をサーバーへ問い合わせる */
  probe: () => Promise<number>;
}

export interface InboxListStaleness {
  /** 帯に出す文言。null = 出さない */
  message: string | null;
  /** message を数字だけ強調できるよう分けたもの */
  parts: { before: string; count: number | null; after: string } | null;
  /** 「更新」を押した直後に呼ぶ（帯を消す） */
  markFresh: () => void;
  /** 更新に失敗したとき、markFresh 直前の状態へ帯を戻す */
  restore: () => void;
}

interface Saved {
  state: ListStaleness;
  probed: number | null;
}

export function useInboxListStaleness(
  resetKey?: string,
  count?: InboxListCount
): InboxListStaleness {
  const [state, dispatch] = useReducer(listStalenessReducer, FRESH_LIST_STALENESS);
  const [probed, setProbed] = useState<number | null>(null);
  const saved = useRef<Saved>({ state: FRESH_LIST_STALENESS, probed: null });
  /** probe の世代。進むと途中の probe の結果は捨てる */
  const seq = useRef(0);
  const [prevKey, setPrevKey] = useState(resetKey);

  if (prevKey !== resetKey) {
    setPrevKey(resetKey);
    setProbed(null);
    dispatch({ type: 'refreshed' });
  }
  useEffect(() => {
    seq.current += 1;
  }, [resetKey]);

  useServerEvent('inbox', (payload) => {
    if (isOwnOnlyEvent(payload, getClientId())) return;
    dispatch({ type: 'others', snapshot: count?.displayed ?? null });
    if (!count) return;
    const mine = ++seq.current;
    count
      .probe()
      .then((n) => {
        if (seq.current === mine) setProbed(n);
      })
      .catch(() => {
        if (seq.current === mine) setProbed(null);
      });
  });

  const markFresh = useCallback(() => {
    saved.current = { state, probed };
    seq.current += 1;
    setProbed(null);
    dispatch({ type: 'refreshed' });
  }, [state, probed]);
  const restore = useCallback(() => {
    setProbed(saved.current.probed);
    dispatch({ type: 'restore', state: saved.current.state });
  }, []);

  if (state.kind !== 'stale') return { message: null, parts: null, markFresh, restore };
  const parts = staleMessageParts(state.baseline, probed);
  return {
    message: `${parts.before}${parts.count ?? ''}${parts.after}`,
    parts,
    markFresh,
    restore
  };
}
