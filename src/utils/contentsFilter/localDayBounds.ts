const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 端末のタイムゾーンでの日の境目を UTC の ISO にする。購入日の絞り込みで API へ添える
 * （`pdfromAt` / `pdtoAt`。時刻つきの購入は画面と同じ「端末のタイムゾーンでのその日」で比べるため）。
 * 夏時間はローカル時刻の Date 生成に任せる。`YYYY-MM-DD` でない・存在しない日付は null
 */
function localMidnightIso(day: string, addDays: number): string | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(y, mo - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== mo - 1 || check.getDate() !== d)
    return null;
  return new Date(y, mo - 1, d + addDays).toISOString();
}

/** その日の 0 時（端末のタイムゾーン） */
export function localDayStartIso(day: string): string | null {
  return localMidnightIso(day, 0);
}

/** 翌日の 0 時（端末のタイムゾーン）。終了日を含めるため「これより前」で比べる */
export function localNextDayStartIso(day: string): string | null {
  return localMidnightIso(day, 1);
}
