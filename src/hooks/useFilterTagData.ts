import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { logger } from '../utils/logger';
import type { TagSuggestion, TagCategory } from '../services/api';

/**
 * 絞り込みのタグ選択に使うタグマスタ。
 *
 * 統合ドロワーは開閉が頻繁で、開くたびに取り直すとタグ全件 GET が繰り返されるため、
 * モジュールレベルの in-flight Promise キャッシュで dedup する
 * （viewerSettingsCache と同じ流儀。reject 時はキャッシュを捨てて次回再試行させる）。
 *
 * - 無効化戦略: タグ本体を書き換えたら `invalidateFilterTagData()`（実際の呼び出しは
 *   `useTagCacheInvalidation` に集約）。次にドロワーを開いた時点で取り直される
 * - 上限: キャッシュするのは全件 GET の Promise 2 本のみでキー展開しないため、上限管理は不要
 * - テスト専用 reset: `resetFilterTagDataForTest()`
 */

let tagsPromise: Promise<TagSuggestion[]> | null = null;
let categoriesPromise: Promise<TagCategory[]> | null = null;

function loadTags(): Promise<TagSuggestion[]> {
  if (!tagsPromise) {
    tagsPromise = api.getAllTags().catch((error) => {
      tagsPromise = null;
      throw error;
    });
  }
  return tagsPromise;
}

function loadTagCategories(): Promise<TagCategory[]> {
  if (!categoriesPromise) {
    categoriesPromise = api.getTagCategories().catch((error) => {
      categoriesPromise = null;
      throw error;
    });
  }
  return categoriesPromise;
}

/**
 * 本番用: タグ本体を書き換えた後にキャッシュを捨てて次回マウント時に取り直させる。
 * テスト専用の `resetFilterTagDataForTest()` とは用途が違うため別名で公開する
 * （同名で兼ねるとテスト専用 API が本番から呼ばれているのか判別できなくなる）。
 */
export function invalidateFilterTagData(): void {
  tagsPromise = null;
  categoriesPromise = null;
}

/** テスト専用: モジュールレベルのキャッシュを初期化する */
export function resetFilterTagDataForTest(): void {
  tagsPromise = null;
  categoriesPromise = null;
}

export function useFilterTagData() {
  const [allTags, setAllTags] = useState<TagSuggestion[]>([]);
  const [tagCategories, setTagCategories] = useState<TagCategory[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadTags()
      .then((tags) => {
        if (!cancelled) setAllTags(tags);
      })
      .catch((error) => logger.error('useFilterTagData', 'タグの取得に失敗しました', error));
    loadTagCategories()
      .then((categories) => {
        if (!cancelled) setTagCategories(categories);
      })
      .catch((error) =>
        logger.error('useFilterTagData', 'タグカテゴリの取得に失敗しました', error)
      );
    return () => {
      cancelled = true;
    };
  }, []);

  return { allTags, tagCategories };
}
