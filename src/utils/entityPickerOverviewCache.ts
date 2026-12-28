/**
 * 責務: エンティティ選択モーダル用 overview（`/creators/overview` `/publishers/overview`
 *       `/series/overview`）の
 *       モジュールレベル in-flight Promise キャッシュ（多重フェッチの dedup）
 * 利用元: useEntityPicker（作品追加ページには EntityPickerModal が同時に複数マウントされる）
 * 依存: api.getCreatorOverview / api.getPublisherOverview
 * 注意: 一覧ページの usePeopleOverview とは**意図的にキャッシュを共有しない**。
 *       あちらは「作品を追加した後に開いたら新しいサムネが出てほしい」ので毎回取り直す。
 *       ピッカーは逆に「閉じて開き直してもサムネを取り直さない」ことを設計判断として選んでいるため
 *       （useEntityPicker の useOverviewThumbnails の JSDoc 参照）、セッション中は保持で構わない。
 *       reject した Promise はキャッシュに残さない（一時的な通信断で永久にサムネ無しにしないため。
 *       破棄は保存する元 Promise と別参照の catch で行い unhandled rejection も防ぐ）。
 */
import { api } from '../services/api';
import type {
  CreatorOverviewItem,
  PublisherOverviewItem,
  SeriesOverviewItem
} from '../services/api';

export type EntityPickerKind = 'creator' | 'publisher' | 'series';

/** ピッカーが使う overview の1件。id とサムネしか見ないので3者の合併で足りる */
export type EntityOverviewItem = CreatorOverviewItem | PublisherOverviewItem | SeriesOverviewItem;

const FETCHERS: Record<EntityPickerKind, () => Promise<EntityOverviewItem[]>> = {
  creator: () => api.getCreatorOverview(),
  publisher: () => api.getPublisherOverview(),
  series: () => api.getSeriesOverview()
};

const cache = new Map<EntityPickerKind, Promise<EntityOverviewItem[]>>();

/**
 * kind ごとに1回だけ overview を取得し、結果を共有する。
 * 進行中/解決済みの取得があれば同じ Promise を返す（in-flight も dedup）。
 */
export function fetchPickerOverview(kind: EntityPickerKind): Promise<EntityOverviewItem[]> {
  const cached = cache.get(kind);
  if (cached) return cached;

  const p = FETCHERS[kind]();
  p.catch(() => {
    // 失敗した Promise をキャッシュに残さない（次に開いたときに再挑戦させる）
    if (cache.get(kind) === p) cache.delete(kind);
  });
  cache.set(kind, p);
  return p;
}

/** テスト専用: モジュールレベルキャッシュを破棄する */
export function resetEntityPickerOverviewCacheForTest(): void {
  cache.clear();
}
