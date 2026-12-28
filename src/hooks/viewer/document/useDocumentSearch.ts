/**
 * 責務: 作品内テキスト検索の状態管理（クエリ・ヒット一覧・現在ヒット index）。
 * 利用元: useDocumentViewerOrchestrator（DocumentSearchPanel）
 * 依存: utils/document/searchText.searchDocument（純関数、NFC 両側正規化）
 * 注意: 検索実行は明示（run）で行い、入力ごとの再計算はしない（大容量対策）。
 *       activeHit は現在ヒットのオフセット範囲（ハイライト用）。
 */
import { useCallback, useMemo, useState } from 'react';
import type { DocumentModel } from '../../../utils/document/documentModel';
import { searchDocument, type SearchHit } from '../../../utils/document/searchText';

export function useDocumentSearch(model: DocumentModel | null) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const run = useCallback(() => {
    if (!model) return;
    const found = searchDocument(model, query);
    setHits(found);
    setActiveIndex(found.length > 0 ? 0 : -1);
  }, [model, query]);

  const select = useCallback((index: number) => setActiveIndex(index), []);

  const activeHit = useMemo(
    () => (activeIndex >= 0 && activeIndex < hits.length ? hits[activeIndex] : null),
    [activeIndex, hits]
  );

  return { query, setQuery, hits, activeIndex, activeHit, run, select };
}
