/**
 * Virtual Desktop（VR アプリ）で Mac を映している最中かの判定と、その間の並列数。
 * テストの同時実行数（vitest.config.mts）と seed の作品ファイル生成（seedFileCache.ts）が共用する。
 */
import { spawnSync } from 'node:child_process';

/**
 * 映している間の並列数。M5 Pro（18 コア）でテスト全件を 8 本で流しても映像はカクつかなかった
 * （6 本 161 秒 / 8 本 133 秒、2026-11-22）
 */
export const VR_CONCURRENCY = 8;

/**
 * 映している間に CPU を埋めると映像がカクつく（nice では効かない: 優先度が勝ってもエンコードの
 * 締め切りに遅れる）。Streamer は常駐していてクラウド（インターネット側）とは切断中も繋がって
 * いるので、「LAN 内のアドレス（= ヘッドセット）と通信しているか」で判定する。
 * 判定に失敗したら映している側に倒す（遅くなるだけで壊れない）
 */
export function isVirtualDesktopStreaming(): boolean {
  if (process.platform !== 'darwin') return false;
  const pgrep = spawnSync('pgrep', ['-x', 'Virtual Desktop Streamer'], { encoding: 'utf8' });
  const pids = pgrep.stdout?.trim().split('\n').filter(Boolean) ?? [];
  if (pgrep.status === 1 && pids.length === 0) return false; // 未起動
  if (pgrep.status !== 0) return true;
  const lsof = spawnSync(
    'lsof',
    ['-nP', '-a', '-iTCP', '-sTCP:ESTABLISHED', '-p', pids.join(','), '-Fn'],
    { encoding: 'utf8', timeout: 3000 }
  );
  if (lsof.status === 1 && !lsof.stdout) return false; // 通信なし
  if (lsof.status !== 0) return true;
  // -Fn の行は `n<自分>:<port>-><相手>:<port>`。相手側の IPv4 が私設アドレスなら LAN
  return lsof.stdout
    .split('\n')
    .map((line) => line.split('->')[1] ?? '')
    .some((remote) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(remote));
}
