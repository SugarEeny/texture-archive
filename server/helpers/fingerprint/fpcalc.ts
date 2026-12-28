import { execFile } from 'child_process';
import { parseFpcalcOutput, type FpcalcOutput } from './parseFpcalc';

/**
 * Chromaprint の fpcalc を叩く薄いラッパー。
 *
 * npm の chromaprint / fpcalc / acoustid パッケージはいずれも 2022 年で更新が
 * 止まっていてバイナリも同梱していない（PATH 上の fpcalc を spawn するだけの
 * ラッパーで、しかも event-stream に依存する）。依存は増やさず execFile で直接叩く。
 *
 * ffmpeg 経由（-f chromaprint）は使えない。同梱の ffmpeg-static も Homebrew 版も
 * chromaprint muxer を持たないことを実測で確認済み。
 */

/** 1 ファイルあたりの実行時間の上限。実測は -length 120 で 0.13 秒 */
const FPCALC_TIMEOUT_MS = 30_000;

/**
 * fpcalc の場所を決める。既存の FFMPEG_PATH と同じ形。
 * Docker では `apk add chromaprint` が /usr/bin/fpcalc を置く。
 */
export function resolveFpcalcPath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.FPCALC_PATH;
  return configured !== undefined && configured.length > 0 ? configured : 'fpcalc';
}

/** 実行の seam。テストではスタブを差し込んで環境に依存させない */
export type FpcalcExec = (args: string[]) => Promise<{ ok: boolean; stdout: string }>;

const defaultExec: FpcalcExec = (args) =>
  new Promise((resolve) => {
    execFile(
      resolveFpcalcPath(),
      args,
      { timeout: FPCALC_TIMEOUT_MS, encoding: 'utf8' },
      (error, stdout) => {
        // バイナリが無い / タイムアウトした場合はここに来る
        if (error) {
          resolve({ ok: false, stdout: '' });
          return;
        }
        resolve({ ok: true, stdout });
      }
    );
  });

/**
 * 音声ファイルの raw 指紋を取る。
 *
 * @param lengthSec 先頭何秒ぶんを指紋にするか。120 秒で識別性能は落ちないのに
 *   時間・容量が約 1/14 になる（実測: mp3 64k の BER は全長 0.83% / 120 秒 1.09%、
 *   別の曲は全長 49.62% / 120 秒 50.61%）。
 * @returns 取れなければ null。**fpcalc が無い環境では音声指紋だけ静かに無効化し、
 *   タイトル類似度など他の判定軸で動き続ける**
 */
export async function runFpcalc(
  filePath: string,
  lengthSec: number,
  exec: FpcalcExec = defaultExec
): Promise<FpcalcOutput | null> {
  try {
    const { ok, stdout } = await exec(['-raw', '-length', String(lengthSec), filePath]);
    if (!ok) return null;
    // fpcalc は入力を開けなくても exit 0 を返すので、出力を見て判定する
    return parseFpcalcOutput(stdout);
  } catch {
    return null;
  }
}
