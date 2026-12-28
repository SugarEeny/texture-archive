import { useEffect, useState } from 'react';
import { formatClock } from '../utils/formatTime';

/**
 * 現在時刻（HH:mm）を分境界ごとに更新して返す。
 *
 * enabled=false ではタイマーを一切張らず空文字を返す（時計を表示しない設定のとき、
 * 毎分の再レンダリングを完全に止めるため）。文章ビューアーの情報帯で使用。
 */
export function useClock(enabled: boolean): string {
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      // 同じ文字列なら React が再レンダリングを省く
      setClock(formatClock(new Date()));
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    // 有効化直後は即座に現在時刻へ追従させ、以降は分境界に合わせて更新する
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [enabled]);

  return enabled ? clock : '';
}
