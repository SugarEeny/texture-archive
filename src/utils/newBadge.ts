import type { NewBadgeSetting } from '../types/newBadgeSetting';
import { formatDateISO } from './dateUtils';
import { lastNDaysRange, todayParts } from './contentsFilter/datePresets';

/**
 * 新着の判定に使う設定。サーバーに保存するユーザー設定の型そのもの（二重定義しない）。
 * days = 今日を含む何日間か / basis = created（登録日）か release（発売日）/
 * hideOpened = 自分の進捗がある作品から外すか
 */
export type NewBadgeCriteria = NewBadgeSetting;

/** 判定に要る作品の項目 */
export interface NewBadgeTarget {
  createdAt: string;
  releaseDate: string | null;
  hasOwnProgress: boolean;
}

/**
 * 基準日の暦の日付（YYYY-MM-DD）。
 * 登録日は瞬間なので端末の TZ の暦へ直す。発売日は暦の日付なので端末の TZ で読まない
 * （西の端末で前日にずれる）。
 */
function basisDay(item: NewBadgeTarget, basis: NewBadgeCriteria['basis']): string | null {
  if (basis === 'release') return item.releaseDate ? item.releaseDate.slice(0, 10) : null;
  return formatDateISO(item.createdAt);
}

/**
 * 作品が新着かどうか。期間は作品一覧フィルターの「直近 n 日」と同じ「今日を含む n 日間」。
 * 未来の日付（予約中の発売日）は期間の外なので新着にしない。
 */
export function isNewContent(item: NewBadgeTarget, setting: NewBadgeCriteria, now: Date): boolean {
  if (!setting.enabled) return false;
  if (setting.hideOpened && item.hasOwnProgress) return false;
  const day = basisDay(item, setting.basis);
  if (!day) return false;
  const { from, to } = lastNDaysRange(todayParts(now), setting.days);
  return day >= from && day <= to;
}
