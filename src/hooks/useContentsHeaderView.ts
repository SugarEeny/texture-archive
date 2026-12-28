import { useState } from 'react';
import { useMiniPlayerMode, useMiniPlayerPrefersMini } from './useMiniPlayerState';

export type ContentsHeaderViewKey = 'search' | 'location' | 'mini';

/** 切り替えで回る順（固定） */
const ORDER: readonly ContentsHeaderViewKey[] = ['search', 'location', 'mini'];

export interface ContentsHeaderView {
  /** いまヘッダーに出す表示 */
  view: ContentsHeaderViewKey;
  /** ボタンを押したときに出る表示（今の次。末尾の次は先頭）。出せる表示が 1 つなら null */
  next: ContentsHeaderViewKey | null;
  /** 次の表示へ回す */
  cycle: () => void;
  /** 前の表示へ回す（cycle の逆向き。スワイプ / ホイールの逆方向用） */
  cyclePrev: () => void;
}

/**
 * SP の作品一覧ヘッダー 1 枠を「検索欄 / パンくず / ミニプレイヤー」で切り替える状態。
 *
 * 切り替えは検索 → パンくず → ミニ → 検索 の順に回す（ボタン 1 つ）。
 * 出せる表示は 検索欄 + (allowLocation ならパンくず) + (再生中ならミニ)。既定は、再生中かつ
 * ミニ優先ならミニ、それ以外は検索欄（PiP は別窓に操作子があるので検索欄）。
 * 手動の選択は再生対象（mode）が変わったら捨て、出せなくなった表示（再生終了・PC 幅）は既定へ落とす。
 * 状態は呼び出し側ごとに独立（useHeaderMiniPlayerSwitch と同じ）。
 */
export function useContentsHeaderView({
  allowLocation
}: {
  allowLocation: boolean;
}): ContentsHeaderView {
  const mode = useMiniPlayerMode();
  const prefersMini = useMiniPlayerPrefersMini();
  const [override, setOverride] = useState<ContentsHeaderViewKey | null>(null);

  const [prevMode, setPrevMode] = useState(mode);
  if (prevMode !== mode) {
    setPrevMode(mode);
    setOverride(null);
  }

  const available = ORDER.filter(
    (k) => k === 'search' || (k === 'location' ? allowLocation : mode != null)
  );
  const fallback: ContentsHeaderViewKey = mode != null && prefersMini ? 'mini' : 'search';
  const view = override && available.includes(override) ? override : fallback;
  const nextKey = available[(available.indexOf(view) + 1) % available.length];
  const next = available.length > 1 ? nextKey : null;

  const prev =
    available.length > 1
      ? available[(available.indexOf(view) + available.length - 1) % available.length]
      : null;

  return {
    view,
    next,
    cycle: () => next && setOverride(next),
    cyclePrev: () => prev && setOverride(prev)
  };
}
