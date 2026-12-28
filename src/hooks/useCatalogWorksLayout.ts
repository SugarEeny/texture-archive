/**
 * 責務: カタログ詳細の作品一覧の表示形式（カード / ギャラリー）を購読し、更新関数と組で返す
 * 利用元: CreatorDetailPage / PublisherDetailPage / SeriesDetailPage / TagDetailPage
 * 依存: catalogWorksLayoutStore
 */
import { useSyncExternalStore } from 'react';
import {
  subscribeCatalogWorksLayout,
  getCatalogWorksLayout,
  setCatalogWorksLayout,
  type CatalogWorksLayout
} from '../utils/catalogWorksLayoutStore';

export function useCatalogWorksLayout(): [CatalogWorksLayout, (next: CatalogWorksLayout) => void] {
  const layout = useSyncExternalStore(subscribeCatalogWorksLayout, getCatalogWorksLayout);
  return [layout, setCatalogWorksLayout];
}
