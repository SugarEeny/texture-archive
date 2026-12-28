import { useEffect, useState } from 'react';
import { api } from '../services/api';

/** チップに出す「旧名 → 新名」。to は分割なら「A・B」 */
export interface RedirectLabel {
  from: string;
  to: string;
}

export interface FilterRedirectLabels {
  tags: ReadonlyMap<number, RedirectLabel>;
  platforms: ReadonlyMap<number, RedirectLabel>;
}

const EMPTY: FilterRedirectLabels = { tags: new Map(), platforms: new Map() };

interface Loaded {
  key: string;
  labels: FilterRedirectLabels;
}

/**
 * 絞り込みに残った「統合で消えた id」の統合先を引く。
 *
 * 空なら API を呼ばない。id の集合（キー文字列）が変わった時だけ引き直し、結果は
 * 取得時のキーと現在のキーが一致する間だけ使う（空に戻した時に state を消さず導出で塞ぐ）。
 * 失敗は握り潰す（チップは「削除済み(#id)」のままになるだけ）。
 */
export function useFilterRedirects(ids: {
  tagIds: number[];
  platformIds: number[];
}): FilterRedirectLabels {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${ids.tagIds.join(',')}|${ids.platformIds.join(',')}`;
  const empty = ids.tagIds.length === 0 && ids.platformIds.length === 0;

  useEffect(() => {
    if (empty) return;
    let alive = true;
    const [tagPart, platformPart] = key.split('|');
    const tagIds = tagPart ? tagPart.split(',').map(Number) : [];
    const platformIds = platformPart ? platformPart.split(',').map(Number) : [];
    void (async () => api.getFilterRedirects({ tagIds, platformIds }))()
      .then((res) => {
        if (!alive) return;
        setLoaded({
          key,
          labels: {
            tags: new Map(
              res.tags.map((t) => [
                t.fromId,
                { from: t.fromTitle, to: t.to.map((x) => x.title).join('・') }
              ])
            ),
            platforms: new Map(
              res.platforms.map((p) => [p.fromId, { from: p.fromName, to: p.to.name }])
            )
          }
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, empty]);

  return !empty && loaded?.key === key ? loaded.labels : EMPTY;
}
