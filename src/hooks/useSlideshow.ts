/**
 * 責務: 一定間隔で「今どれを見せるか」の添字を進める（フォトフレーム用のコマ送り）
 * 利用元: src/components/dashboard/widgets/ContentSingleWidget.tsx
 * 依存: なし（document.visibilityState だけ見る）
 * 注意: **背面タブではタイマーを止める**。ダッシュボードを掛けっぱなしにする使い方が前提なので、
 *       見えていない間も回し続けると端末を一晩中起こしておくことになる
 *       （useWidgetContents の自動更新と同じ考え方・同じ実装形）。
 */
import { useEffect, useState } from 'react';

export interface UseSlideshowOptions {
  /** 候補の件数。0 / 1 のときはタイマーを張らない（進める先が無い） */
  length: number;
  /** 切り替え間隔(秒) */
  intervalSec: number;
  /** false の間は止める（固定表示モード等） */
  enabled?: boolean;
}

/**
 * Fisher-Yates で新しい配列を返す（元配列は壊さない）。
 *
 * サーバー側に random ソートが無いため、候補を取ってからクライアントでシャッフルする。
 * 呼び出し側は **useMemo で候補が変わるまで結果を固定する**こと（毎描画で引き直すと
 * コマが進むたびに並びが変わり、同じ作品が続けて出る）。
 */
export function shuffleSlides<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * 現在の添字（0 <= index < length）を返す。length が 0 のときは 0。
 *
 * 内部カウンタは剰余を取らずに増やし続け、読み出し時にだけ length で畳む。
 * こうするとタイマーの中から length を読まずに済むので、**候補が入れ替わっても
 * 添字が古い件数のまま範囲外を指すことがない**（コールバックが length を閉じ込めない）。
 *
 * インターバル自体は length の増減で張り直される（`length <= 1` のガードに要るため
 * 依存に入っている）。候補が変わった回だけ待ち時間が数え直しになるが、
 * 候補が変わる＝表示も変わる場面なので実害がない。
 */
export function useSlideshow({ length, intervalSec, enabled = true }: UseSlideshowOptions): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || length <= 1 || intervalSec <= 0) return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (timer !== null) return;
      timer = setInterval(() => setTick((t) => t + 1), intervalSec * 1000);
    };
    // 背面のタブでは進めない。復帰時はそのコマから数え直す（見ていない間の分は飛ばさない）
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, length, intervalSec]);

  return length > 0 ? tick % length : 0;
}
