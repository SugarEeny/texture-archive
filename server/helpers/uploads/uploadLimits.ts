import fs from 'fs';
import { logger } from '../logger';

const MOD = 'uploadLimits';

/**
 * バイト数を「GB 小数1桁」の表記にする（1024 進数を「GB」と呼ぶ簡易表記）。
 *
 * 1000 進数（SI の GB）ではなく 1024 進数を使うのは、設定の既定値 50 GiB が
 * ちょうど「50.0 GB」と表示されるようにするため（アップロード設定 UI と一致させる）。
 */
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** 大きさに合う単位で出す（1 つの単位に決めると、小さいものが 0.0 になる） */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${BYTE_UNITS[unit]}`;
}

export function formatBytesGB(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export interface CheckUploadAllowedParams {
  /** TUS の Upload-Length（バイト） */
  length: number;
  /** 1ファイルの上限（バイト）。settings.json の uploads.maxFileBytes */
  maxFileBytes: number;
  /** diskFreeBytes() の結果。null なら空き容量チェックを飛ばす（statfs が使えない環境向け） */
  freeBytes: number | null;
  /** 常に残しておく空き容量（バイト）。settings.json の uploads.diskReserveBytes */
  diskReserveBytes: number;
}

export type CheckUploadAllowedResult =
  { ok: true } | { ok: false; status: 413 | 507; message: string };

/**
 * 純関数: 1ファイルの上限とディスクの空きから、このアップロードを受け付けてよいか判定する。
 *
 * - 413: `length` が `maxFileBytes` を超える（サイズ自体が大きすぎる）
 * - 507: `freeBytes - diskReserveBytes` が `length` に満たない（`freeBytes` が null なら未チェック）
 *
 * **413 を先に判定する**: サイズ超過はディスクの状態に関係なく常に同じ結論になるため、
 * 空き容量チェック（環境依存で null にもなる）より先に固定の理由で断る方が分かりやすい。
 */
export function checkUploadAllowed(params: CheckUploadAllowedParams): CheckUploadAllowedResult {
  const { length, maxFileBytes, freeBytes, diskReserveBytes } = params;

  if (length > maxFileBytes) {
    return {
      ok: false,
      status: 413,
      message: `ファイルが大きすぎます（上限 ${formatBytesGB(maxFileBytes)}）`
    };
  }

  if (freeBytes !== null) {
    const usable = freeBytes - diskReserveBytes;
    if (usable < length) {
      return {
        ok: false,
        status: 507,
        message: `ディスクの空きが足りません（空き ${formatBytesGB(freeBytes)} / 必要 ${formatBytesGB(
          length + diskReserveBytes
        )}）`
      };
    }
  }

  return { ok: true };
}

/**
 * `dataDir` が乗っているボリュームの空き容量（バイト）。
 *
 * `fs.promises.statfs` が使えない・読めない環境（一部コンテナ / 権限不足）では
 * 例外を投げず null を返す。呼び出し側はこの場合 507 判定を飛ばし、
 * 1ファイルの上限（413）チェックだけを効かせる。
 */
export async function diskFreeBytes(dataDir: string): Promise<number | null> {
  try {
    const stat = await fs.promises.statfs(dataDir);
    return stat.bavail * stat.bsize;
  } catch (err) {
    logger.warn(MOD, 'statfs failed, skipping disk free check', { dataDir, err });
    return null;
  }
}
