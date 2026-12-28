import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { logger } from '../../utils/logger';
import { useDebouncedValue } from '../useDebouncedValue';
import { candidateFromContent, type RelationCandidate } from './relationCandidate';

const SEARCH_DEBOUNCE_MS = 300;
/** 1 度に出す件数。これより先は検索で絞る */
const MAX_RESULTS = 20;

/**
 * 相手の候補の検索。専用の API は作らず作品一覧（GET /contents）を使う。
 * 一覧は本体だけを返す（buildContentsWhere が parentContentId: null を固定する）。
 * items は取得中なら null。
 */
export function useRelationContentSearch(query: string): {
  items: RelationCandidate[] | null;
  hasFailed: boolean;
} {
  const key = useDebouncedValue(query, SEARCH_DEBOUNCE_MS).trim();
  // どの検索語の結果かを対で持つ（読み込み中を effect で立てずに済む）
  const [loaded, setLoaded] = useState<{ key: string; items: RelationCandidate[] | null }>();

  useEffect(() => {
    let cancelled = false;
    api
      .getContents({ searchQuery: key || undefined, page: 1, pageSize: MAX_RESULTS })
      .then((res) => {
        // getContents は失敗の応答もそのまま返すので、形を確かめてから使う
        if (!Array.isArray(res.items)) throw new Error('unexpected response');
        if (!cancelled) setLoaded({ key, items: res.items.map(candidateFromContent) });
      })
      .catch((err: unknown) => {
        logger.error('relations', '作品候補の取得に失敗しました', err, { key });
        if (!cancelled) setLoaded({ key, items: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const current = loaded?.key === key ? loaded : undefined;
  return { items: current?.items ?? null, hasFailed: current?.items === null };
}
