import { useEffect, useState } from 'react';
import { normalizeLinkUrl } from '../../../server/helpers/urlDomain';
import { relationsApi } from '../../services/api/relationsApi';
import { logger } from '../../utils/logger';
import { useDebouncedValue } from '../useDebouncedValue';
import { candidateFromMatch, type RelationCandidate } from './relationCandidate';

const DEBOUNCE_MS = 400;
const NONE: RelationCandidate[] = [];

/** 入力中の URL を持つ登録済みの作品。補助の表示なので、失敗は空にして入力を止めない */
export function useRelationUrlMatches(url: string): RelationCandidate[] {
  const key = useDebouncedValue(normalizeLinkUrl(url), DEBOUNCE_MS);
  const [loaded, setLoaded] = useState<{ key: string; items: RelationCandidate[] }>();

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    relationsApi
      .findUrlMatches(key)
      .then((matches) => {
        if (!cancelled) setLoaded({ key, items: matches.map(candidateFromMatch) });
      })
      .catch((err: unknown) => {
        logger.warn('relations', 'URL が一致する作品を調べられませんでした', {
          error: String(err)
        });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  // 打ち直した直後に前の URL の結果を出さない
  return loaded && loaded.key === normalizeLinkUrl(url) ? loaded.items : NONE;
}
