export interface ByteRange {
  /** 開始バイト（包含） */
  start: number;
  /** 終了バイト（包含） */
  end: number;
}

/**
 * HTTP Range ヘッダ（単一レンジのみ対応）を解析し、ファイルサイズに対する
 * 包含的な {start, end} を返す純粋関数。満たせない/不正/複数レンジは null。
 * 呼び出し側は null のとき 200 全体応答にフォールバックする。
 */
export function parseRangeHeader(
  rangeHeader: string | null | undefined,
  fileSize: number
): ByteRange | null {
  if (!rangeHeader || fileSize <= 0) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!m) return null;

  const [, startStr, endStr] = m;
  let start: number;
  let end: number;
  if (startStr === '') {
    // サフィックス指定: 末尾 N バイト（"bytes=-500"）
    const suffix = Number(endStr);
    if (suffix <= 0) return null;
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? fileSize - 1 : Number(endStr);
  }

  end = Math.min(end, fileSize - 1);
  if (start >= fileSize || start > end) return null;
  return { start, end };
}
