import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type CarryoverCandidate } from '../../services/api';
import { useDebouncedValue } from '../useDebouncedValue';
import { toMatchKey } from '../../utils/kanaMatch';
import { logger } from '../../utils/logger';

/** タイトルが変わってから問い合わせるまでの待ち時間 */
const DEBOUNCE_MS = 300;

/** これ未満の長さでは候補が絞れず、全件に近い結果が返ってしまう */
const MIN_QUERY_LENGTH = 2;

const EMPTY: CarryoverCandidate[] = [];

/**
 * 入力中のタイトルに似た既存作品の候補を取る。
 *
 * **判定はデバウンス後の値だけで行う**（生の `title` は見ない）。Safari は IME 変換確定時に
 * 一瞬 `value=''` の input を挟むため、生の値で空判定すると確定のたびに候補が消えて
 * 再マウントされ、カードがちらつく（`src/hooks/useSearchSuggestions.ts` と同じ罠）。
 */
export function useCarryoverCandidates(title: string): {
  candidates: CarryoverCandidate[];
  dismiss: () => void;
} {
  const debounced = useDebouncedValue(title, DEBOUNCE_MS);
  // 「どのクエリの結果か」を値と一緒に持つ。こうすると空表示は**レンダー時に導出**でき、
  // effect の中で setState して候補を消す必要が無くなる（react-hooks/set-state-in-effect）
  const [fetched, setFetched] = useState<{ query: string; candidates: CarryoverCandidate[] }>({
    query: '',
    candidates: EMPTY
  });
  const [dismissedQuery, setDismissedQuery] = useState<string | null>(null);

  // 応答の順序逆転を捨てるための世代。候補の中身はフォームへ書き込まれるので、
  // 古い応答をそのまま表示すると「別の作品の値を引き継ぐ」実害になる
  const requestIdRef = useRef(0);

  const key = toMatchKey(debounced).trim();
  const shouldSearch = key.length >= MIN_QUERY_LENGTH && dismissedQuery !== debounced;

  useEffect(() => {
    if (!shouldSearch) return;

    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void (async () => {
      try {
        const result = await api.getCarryoverCandidates(debounced, { signal: controller.signal });
        if (requestId !== requestIdRef.current) return;
        setFetched({ query: debounced, candidates: result.candidates });
      } catch (err) {
        if (controller.signal.aborted || requestId !== requestIdRef.current) return;
        logger.warn('carryover', '引き継ぎ候補の取得に失敗しました', { err: String(err) });
        setFetched({ query: debounced, candidates: EMPTY });
      }
    })();

    return () => controller.abort();
  }, [debounced, shouldSearch]);

  // 打ちかけ・閉じた直後・別のクエリの結果は出さない
  const candidates = shouldSearch && fetched.query === debounced ? fetched.candidates : EMPTY;

  // 閉じたタイトルを覚えておき、打ち直されるまでは出さない
  const dismiss = useCallback(() => setDismissedQuery(debounced), [debounced]);

  return { candidates, dismiss };
}
