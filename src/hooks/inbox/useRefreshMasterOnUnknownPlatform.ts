import { useEffect, useRef } from 'react';
import { useMasterData } from '@/contexts/useMasterData';

/**
 * マスタ（MasterDataContext）に無いプラットフォームの採録が一覧に現れたら、マスタを読み直す。
 *
 * 拡張の投函が未登録の名前で届くと、サーバーがプラットフォームを自動作成する（仮登録）。
 * マスタはアプリ起動時に読んだきりなので、放置すると種別の呼び名などが中立のままになる。
 * 試した id は ref に覚え、読み直しても出てこない id（削除済みなど）でループさせない。
 * マスタの初回読み込みが終わるまでは何もしない（空の platforms を「無い」と誤判定しない）。
 */
export function useRefreshMasterOnUnknownPlatform(items: ReadonlyArray<{ platformId: number }>) {
  const { platforms, isLoaded, refresh } = useMasterData();
  const triedRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!isLoaded) return;
    const known = new Set(platforms.map((p) => p.id));
    let unknownFound = false;
    for (const { platformId } of items) {
      if (known.has(String(platformId)) || triedRef.current.has(platformId)) continue;
      triedRef.current.add(platformId);
      unknownFound = true;
    }
    if (unknownFound) void refresh();
  }, [items, platforms, isLoaded, refresh]);
}
