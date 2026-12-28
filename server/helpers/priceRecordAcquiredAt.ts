import { z } from 'zod';

/**
 * 価格記録の取得日（購入日）の API 入力 → 列の値。純関数。
 *
 * - `YYYY-MM-DD`（時刻の分からない購入日）は**暦の日付**として UTC 0 時に置き、時刻不明の印にする
 *   （作品の releaseDate・契約日と同じ置き方。どの地域の端末で見ても同じ日付になる）
 * - オフセット付きの ISO はその瞬間で、時刻ありの印にする
 * - オフセットの無い日時は受けない。以前のフォームは `YYYY-MM-DD HH:mm` を送り、サーバの
 *   プロセスの TZ（Docker は UTC）で解釈されて日付がずれていた
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const instantSchema = z.iso.datetime({ offset: true });

export function parseAcquiredAtInput(
  v: string
): { acquiredAt: Date; acquiredTimeKnown: boolean } | null {
  if (DATE_RE.test(v)) {
    const d = new Date(`${v}T00:00:00.000Z`);
    // 2024-02-30 は Date が 3/1 へ繰り上げるので、往復で同じ日付かを見る
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null;
    return { acquiredAt: d, acquiredTimeKnown: false };
  }
  if (!instantSchema.safeParse(v).success) return null;
  return { acquiredAt: new Date(v), acquiredTimeKnown: true };
}

/**
 * 取得日・購入日を返す形。入力の形と往復させる: 時刻不明は `YYYY-MM-DD`（暦の日付）、時刻ありは ISO。
 * 時刻不明を ISO で返すと、画面が UTC 0 時を端末の TZ の時刻（09:00 など）として出してしまう
 */
export function formatAcquiredAtOutput(at: Date, timeKnown: boolean): string {
  const iso = at.toISOString();
  return timeKnown ? iso : iso.slice(0, 10);
}
