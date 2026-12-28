import { execFile } from 'child_process';
import { logger } from '../logger';
import { resolveFpcalcPath } from './fpcalc';

/**
 * fpcalc（Chromaprint）が使える環境かを 1 回だけ調べてキャッシュする。
 * `videoCapabilities.ts` と同じ形。
 *
 * **無いこと自体は異常ではない。** 音声の指紋だけが静かに無効化され、
 * 画像・動画の重複検出はそのまま動く。ただし画面に何も出さないと
 * 「音声の未計算件数が押しても減らない」ようにしか見えないので、
 * 可用性を返して理由を明示できるようにする。
 *
 * **判定できなければ「無い」に倒す**（例外を投げない）。呼び出し側は
 * 未計算件数の表示と走査開始のガードで、判定不能を扱う意味が無い。
 * 結果はプロセスが生きている間キャッシュされるので、あとから fpcalc を
 * 入れた場合はサーバの再起動で拾い直す（videoCapabilities と同じ扱い）。
 */

/** 実行の seam。テストを環境に依存させない */
export type FpcalcProbe = () => Promise<boolean>;

const defaultProbe: FpcalcProbe = () =>
  new Promise((resolve) => {
    execFile(resolveFpcalcPath(), ['-version'], { timeout: 5_000 }, (error) => {
      resolve(!error);
    });
  });

let cached: Promise<boolean> | null = null;

export function isFpcalcAvailable(probe: FpcalcProbe = defaultProbe): Promise<boolean> {
  // 失敗した Promise をキャッシュに残さない（残すと以後の全呼び出しが同じ失敗を返す）。
  // 判定できなかった場合は「無い」として扱う
  cached ??= probe()
    .catch(() => false)
    .then((ok) => {
      if (!ok) {
        logger.info('fingerprint', 'fpcalc not found. Audio fingerprinting is disabled');
      }
      return ok;
    });
  return cached;
}

/** テスト用: キャッシュをリセットする */
export function __resetFpcalcAvailabilityForTest(): void {
  cached = null;
}
