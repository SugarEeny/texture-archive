/**
 * tusd 中継の分割ファイル（`uploadsProxy.ts` / `uploadsCreate.ts` / `uploadsResume.ts`）で
 * 共有する小さな部品。`UPLOAD_ID_PATTERN` は Upload ID の書式チェック（中継の応答時の
 * 記録判定と、再開系のパスパラメータ検証の両方で使う）、`parseDecimalInt` は 10進整数の
 * みを安全に受け付けるパース（作成の検証と `.info` の MetaData 読み取りの両方で使う）
 */

/** tusd の Upload ID はハイフン無しの英数字だが、余裕を持って `_` `-` も許す */
export const UPLOAD_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/** 10進数の文字列のみを安全な整数として受け付ける（符号・小数・空白を拒否） */
export function parseDecimalInt(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}
